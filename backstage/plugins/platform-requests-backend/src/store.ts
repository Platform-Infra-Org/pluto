import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Knex } from 'knex';
import { NotFoundError } from '@backstage/errors';
import {
  Approval,
  CleanupTarget,
  CleanupOrigin,
  ApprovalPolicy,
  ArgoSubmitSpec,
  InternalAction,
  NewRequest,
  Request,
  RequestKind,
  RequestState,
  SecretFieldSpec,
  SuspendedNode,
} from '@internal/plugin-platform-common';

const migrationsDir = resolvePackagePath(
  '@internal/backstage-plugin-platform-requests-backend',
  'migrations',
);

type RequestRow = {
  cleanup_request_group: string | null;
  cleanup_origin: string | null;
  cleanup_registry_entry: string | null;
  cleanup_payload_hash: string | null;
  cleanup_requested_at: string | null;
  cleanup_requested_by: string | null;
  cleanup_targets: string | null;
  parent_cleanup_id: number | null;
  cleanup_key: string | null;
  source_request_id: number | null;
  resource_requester: string | null;
  id: number;
  kind: string;
  resource_type: string;
  resource_name: string;
  resource_names: string | null;
  params: string;
  scaffolder_task_id: string | null;
  state: string;
  policy: string;
  requester: string;
  owner_group: string | null;
  argo_submit: string | null;
  internal_action: string | null;
  internal_result: string | null;
  result_output: string | null;
  result_ref: string | null;
  workflow_name: string | null;
  workflow_namespace: string | null;
  workflow_phase: string | null;
  suspended_nodes: string | null;
  error: string | null;
  secret_spec: string | null;
  secret_name: string | null;
  // secret_enc is deliberately absent: it is read only via getSecretEnc, never
  // selected into a Request DTO (redaction by construction).
  created_at: string | Date;
  updated_at: string | Date;
};

type ApprovalRow = {
  id: number;
  request_id: number;
  approver: string;
  decision: string;
  note: string | null;
  created_at: string | Date;
};

const toIso = (v: string | Date): string =>
  v instanceof Date ? v.toISOString() : v;

/** Requests + approvals persistence backed by the plugin database. */
export class RequestsStore {
  private constructor(private readonly db: Knex) {}

  static async create(database: DatabaseService): Promise<RequestsStore> {
    const db = await database.getClient();
    await db.migrate.latest({ directory: migrationsDir });
    return new RequestsStore(db);
  }

  async create(
    input: NewRequest & {
      requester: string;
      ownerGroup?: string;
      cleanupRequestGroup?: string;
      cleanupOrigin?: CleanupOrigin;
      cleanupRegistryEntry?: string;
      cleanupPayloadHash?: string;
      cleanupTargets?: CleanupTarget[];
      parentCleanupId?: number;
      resourceOwnerRefs?: string[];
      sourceRequestId?: number;
      resourceRequester?: string;
      /** Envelope-encrypted provided secret values (never plaintext). */
      secretEnc?: string;
    },
  ): Promise<Request> {
    const now = new Date().toISOString();
    const inserted = this.db('platform_requests').insert({
      cleanup_key: input.cleanupKey ?? null,
      cleanup_request_group: input.cleanupRequestGroup ?? null,
      cleanup_origin: input.cleanupOrigin
        ? JSON.stringify(input.cleanupOrigin)
        : null,
      cleanup_registry_entry: input.cleanupRegistryEntry ?? null,
      cleanup_payload_hash: input.cleanupPayloadHash ?? null,
      cleanup_targets: input.cleanupTargets
        ? JSON.stringify(input.cleanupTargets)
        : null,
      parent_cleanup_id: input.parentCleanupId ?? null,
      source_request_id: input.sourceRequestId ?? null,
      resource_requester: input.resourceRequester ?? null,
      kind: input.kind,
      resource_type: input.resourceType,
      resource_name: input.resourceName!,
      resource_names: input.resourceNames
        ? JSON.stringify(input.resourceNames)
        : null,
      params: JSON.stringify(input.params ?? {}),
      scaffolder_task_id: input.scaffolderTaskId ?? null,
      state: 'PENDING_APPROVAL',
      policy: JSON.stringify(input.policy ?? { mode: 'SINGLE' }),
      requester: input.requester,
      owner_group: input.ownerGroup ?? null,
      argo_submit: input.argoSubmit ? JSON.stringify(input.argoSubmit) : null,
      internal_action: input.internalAction
        ? JSON.stringify(input.internalAction)
        : null,
      result_output: input.resultOutput ?? null,
      secret_spec: input.secretSpec ? JSON.stringify(input.secretSpec) : null,
      secret_enc: input.secretEnc ?? null,
      created_at: now,
      updated_at: now,
    });
    // The unique key makes concurrent registry scans idempotent too.
    const [row] = await (input.cleanupKey
      ? inserted.onConflict('cleanup_key').ignore()
      : inserted
    ).returning('id');
    if (!row && input.cleanupKey) {
      const existing = await this.db<RequestRow>('platform_requests')
        .where({ cleanup_key: input.cleanupKey })
        .first();
      // Enrich an untouched pending import once; never rewrite approved provenance or payload.
      if (input.sourceRequestId && input.resourceRequester) {
        await this.db('platform_requests')
          .where({ id: existing!.id, state: 'PENDING_APPROVAL' })
          .whereNull('source_request_id')
          .whereNotExists(
            this.db('platform_approvals')
              .select('id')
              .whereRaw('request_id = platform_requests.id'),
          )
          .update({
            source_request_id: input.sourceRequestId,
            resource_requester: input.resourceRequester,
          });
      }
      return (await this.get(existing!.id))!;
    }

    const id = typeof row === 'object' ? (row as { id: number }).id : row;
    if (input.cleanupTargets?.length) {
      await this.db('platform_request_cleanup_roots')
        .insert(
          input.cleanupTargets.map(target => ({
            request_id: id,
            resource_name: target.resourceName,
          })),
        )
        .onConflict(['request_id', 'resource_name'])
        .ignore();
    }
    if (input.cleanupKey && input.resourceOwnerRefs?.length) {
      await this.db('platform_request_cleanup_owners')
        .insert(
          [...new Set(input.resourceOwnerRefs)].map(ref => ({
            request_id: id,
            owner_ref: ref,
            user_actor: ref.startsWith('user:') ? ref.split('/').pop() : null,
          })),
        )
        .onConflict(['request_id', 'owner_ref'])
        .ignore();
    }
    return (await this.get(id))!;
  }

  async get(id: number): Promise<Request | undefined> {
    const row = await this.db<RequestRow>('platform_requests')
      .where({ id })
      .first();
    if (!row) return undefined;
    const approvals = await this.db<ApprovalRow>('platform_approvals')
      .where({ request_id: id })
      .orderBy('id', 'asc');
    const owners = row.cleanup_key
      ? await this.db('platform_request_cleanup_owners')
          .where({ request_id: id })
          .select('owner_ref')
      : [];
    const childRows = row.cleanup_targets
      ? await this.db<RequestRow>('platform_requests')
          .where('parent_cleanup_id', id)
          .orderBy('id')
      : [];
    const assembled = assemble(row, approvals);
    let projectOwners = owners.map(owner => owner.owner_ref as string);
    if (assembled.cleanupTargets) {
      projectOwners = [
        ...new Set(
          assembled.cleanupTargets.flatMap(target => target.resourceOwnerRefs),
        ),
      ];
    } else if (row.parent_cleanup_id) {
      const parent = await this.db<RequestRow>('platform_requests')
        .where({ id: row.parent_cleanup_id })
        .first('cleanup_targets');
      const targets: CleanupTarget[] = parent?.cleanup_targets
        ? JSON.parse(parent.cleanup_targets)
        : [];
      projectOwners =
        targets.find(target => target.resourceName === row.resource_name)
          ?.resourceOwnerRefs ?? [];
    } else if (row.cleanup_key?.startsWith('cleanup-child:')) {
      projectOwners = []; // A removed parent can no longer verify a historical child owner snapshot.
    }
    return {
      ...assembled,
      resourceOwnerRefs: projectOwners,
      ...(row.cleanup_targets
        ? {
            cleanupChildren: await Promise.all(
              childRows.map(child => this.get(child.id) as Promise<Request>),
            ),
          }
        : {}),
    };
  }

  async list(filter?: {
    state?: RequestState;
    /** Exact requester (the caller's own requests). */
    requester?: string;
    /**
     * The caller's teams' requests: ownerGroup ∈ these groups, or one of the
     * request's suspend steps named one of them as its approver group.
     */
    ownerGroups?: string[];
    /** requester = X OR the `ownerGroups` match above (own + team scope). */
    visibleTo?: { requester: string; ownerGroups: string[] };
  }): Promise<Request[]> {
    // A gate team is in scope the same way the owning team is: it has to find
    // the request to answer its step, and to look back at what it answered.
    const teamScope = (b: Knex.QueryBuilder, groups: string[]) =>
      b
        .whereIn('owner_group', groups)
        .orWhereIn('cleanup_request_group', groups)
        .orWhereIn(
          'id',
          this.db('platform_request_cleanup_owners')
            .select('request_id')
            .whereIn('owner_ref', groups),
        )
        .orWhereIn(
          'id',
          this.db('platform_request_gate_groups')
            .select('request_id')
            .whereIn('group_ref', groups),
        );
    let q = this.db<RequestRow>('platform_requests');
    if (filter?.state) q = q.where('state', filter.state);
    if (filter?.requester)
      q = q.where(b =>
        b
          .where('requester', filter.requester!)
          .orWhere('resource_requester', filter.requester!)
          .orWhereIn(
            'id',
            this.db('platform_request_cleanup_owners')
              .select('request_id')
              .where('user_actor', filter.requester!),
          ),
      );
    if (filter?.ownerGroups) {
      const groups = filter.ownerGroups;
      q = q.where(b => teamScope(b, groups));
    }
    if (filter?.visibleTo) {
      const { requester, ownerGroups } = filter.visibleTo;
      q = q.where(b =>
        b
          .where('requester', requester)
          .orWhere('resource_requester', requester)
          .orWhereIn(
            'id',
            this.db('platform_request_cleanup_owners')
              .select('request_id')
              .where('user_actor', requester),
          )
          .orWhere(t => teamScope(t, ownerGroups)),
      );
    }
    const rows = await q.orderBy('id', 'asc');
    // ponytail: N+1 to join approvals; fine at this scale, batch if it grows.
    return Promise.all(rows.map(r => this.get(r.id) as Promise<Request>));
  }

  async creationByWorkflow(
    name: string,
    namespace: string,
  ): Promise<Request | undefined> {
    const rows = await this.db<RequestRow>('platform_requests').where({
      kind: 'CREATE',
      workflow_name: name,
      workflow_namespace: namespace,
    });
    return rows.length === 1 ? this.get(rows[0].id) : undefined;
  }

  async cleanupRequest(key: string): Promise<Request | undefined> {
    const row = await this.db('platform_requests')
      .where('cleanup_key', key)
      .first();
    return row ? this.get(row.id) : undefined;
  }

  async activeDeletion(name: string): Promise<Request | undefined> {
    const row = await this.db('platform_requests')
      .where({ kind: 'DELETE' })
      .where(b =>
        b
          .where('resource_name', name)
          .orWhereIn(
            'id',
            this.db('platform_request_cleanup_roots')
              .select('request_id')
              .where('resource_name', name),
          ),
      )
      .whereIn('state', [
        'PENDING_APPROVAL',
        'APPROVED',
        'IN_PROGRESS',
        'AWAITING_INPUT',
      ])
      .first();
    return row ? this.get(row.id) : undefined;
  }

  /** Upgrade metadata only when an old snapshot has never been submitted or approved. */
  async adoptCleanupRequestGroup(
    id: number,
    group: string,
    hash: string,
  ): Promise<boolean> {
    return !!(await this.db('platform_requests')
      .where({ id, state: 'PENDING_APPROVAL' })
      .whereNull('cleanup_request_group')
      .whereNull('cleanup_requested_at')
      .whereNotExists(
        this.db('platform_approvals')
          .select('id')
          .whereRaw('request_id = platform_requests.id'),
      )
      .update({ cleanup_request_group: group, cleanup_payload_hash: hash }));
  }

  /** Refresh project ownership only; target IDs and DELETE configuration stay unchanged. */
  async refreshCleanupProjects(
    id: number,
    owners: Record<string, string[]>,
  ): Promise<void> {
    await this.db.transaction(async trx => {
      const row = await trx<RequestRow>('platform_requests')
        .where({ id, state: 'PENDING_APPROVAL' })
        .forUpdate()
        .first();
      if (!row?.cleanup_targets) return;
      const targets: CleanupTarget[] = JSON.parse(row.cleanup_targets);
      for (const target of targets)
        target.resourceOwnerRefs = owners[target.resourceName] ?? [];
      await trx('platform_requests')
        .where({ id, state: 'PENDING_APPROVAL' })
        .update({ cleanup_targets: JSON.stringify(targets) });
      await trx('platform_request_cleanup_owners')
        .where('request_id', id)
        .del();
      const refs = [
        ...new Set(targets.flatMap(target => target.resourceOwnerRefs)),
      ];
      if (refs.length)
        await trx('platform_request_cleanup_owners').insert(
          refs.map(ref => ({
            request_id: id,
            owner_ref: ref,
            user_actor: null,
          })),
        );
    });
  }

  /** Backfill legacy single-root ownership from the catalog, not its Template. */
  async setCleanupOwners(id: number, refs: string[]): Promise<void> {
    await this.db.transaction(async trx => {
      await trx('platform_request_cleanup_owners')
        .where('request_id', id)
        .del();
      if (refs.length)
        await trx('platform_request_cleanup_owners').insert(
          [...new Set(refs)].map(ref => ({
            request_id: id,
            owner_ref: ref,
            user_actor: ref.startsWith('user:') ? ref.split('/').pop() : null,
          })),
        );
    });
  }

  /** Submitting cleanup records intent, never approves or starts a workflow. */
  async requestCleanup(
    id: number,
    actor: string,
    workflowTemplate?: string,
  ): Promise<boolean> {
    return this.db.transaction(async trx => {
      const query = trx<RequestRow>('platform_requests')
        .where({ id, state: 'PENDING_APPROVAL' })
        .whereNotNull('cleanup_key')
        .whereNull('parent_cleanup_id')
        .whereNull('cleanup_requested_at');
      const row = await query.clone().forUpdate().first();
      if (!row) return false;
      const targets: CleanupTarget[] = JSON.parse(row.cleanup_targets ?? '[]');
      const manual = targets.find(target => target.manualState);
      if (!!manual !== !!workflowTemplate) return false;
      if (manual) manual.argoSubmit.workflowTemplate = workflowTemplate;
      const now = new Date().toISOString();
      return !!(await query.update({
        ...(manual ? { cleanup_targets: JSON.stringify(targets) } : {}),
        cleanup_requested_at: now,
        cleanup_requested_by: actor,
        updated_at: now,
      }));
    });
  }

  /** Atomically inherit approval once; repeated batch dispatch cannot submit twice. */
  async authorizeCleanupChild(id: number, parent: Request): Promise<boolean> {
    return this.db.transaction(async trx => {
      const changed = await trx('platform_requests')
        .where({ id, parent_cleanup_id: parent.id, state: 'PENDING_APPROVAL' })
        .update({ state: 'APPROVED', updated_at: new Date().toISOString() });
      if (!changed) return false;
      if (parent.approvals.length)
        await trx('platform_approvals').insert(
          parent.approvals.map(approval => ({
            request_id: id,
            approver: approval.approver,
            decision: approval.decision,
            note: `Inherited from cleanup #${parent.id}${
              approval.note ? `: ${approval.note}` : ''
            }`,
            created_at: approval.at,
          })),
        );
      return true;
    });
  }

  /** Candidate history for reverse lookup; payloads and names are verified by the resolver. */
  async creationRequests(resourceType: string): Promise<Request[]> {
    const rows = await this.db<RequestRow>('platform_requests').where({
      kind: 'CREATE',
      state: 'SUCCEEDED',
      resource_type: resourceType,
    });
    return rows.map(row => assemble(row, []));
  }

  /**
   * Record an approve/reject atomically. The request row is locked (FOR
   * UPDATE) and `decide` runs on the state and approvals read under that
   * lock, so two decisions at once (two replicas, a double click, the UI and
   * the AI chat) are applied one after the other: the second sees the first
   * and, if the request is no longer pending, `decide` refuses it. Without
   * this both read PENDING_APPROVAL and both submitted a workflow, and two
   * N_OF_M approvals arriving together each counted only themselves.
   */
  async recordDecision<
    T extends { nextState: RequestState; approval: Approval },
  >(
    id: number,
    decide: (current: Pick<Request, 'state' | 'approvals'>) => T,
  ): Promise<T> {
    return this.db.transaction(async tx => {
      const row = await tx<RequestRow>('platform_requests')
        .where({ id })
        .forUpdate()
        .first();
      if (!row) throw new NotFoundError(`No request ${id}`);
      const approvals = await tx<ApprovalRow>('platform_approvals')
        .where({ request_id: id })
        .orderBy('id', 'asc');
      const current = assemble(row, approvals);
      const out = decide({
        state: current.state,
        approvals: current.approvals,
      });
      await tx('platform_approvals').insert({
        request_id: id,
        approver: out.approval.approver,
        decision: out.approval.decision,
        note: out.approval.note ?? null,
        created_at: out.approval.at,
      });
      await tx('platform_requests')
        .where({ id })
        .update({ state: out.nextState, updated_at: new Date().toISOString() });
      return out;
    });
  }

  async addApproval(id: number, approval: Approval): Promise<void> {
    await this.db('platform_approvals').insert({
      request_id: id,
      approver: approval.approver,
      decision: approval.decision,
      note: approval.note ?? null,
      created_at: approval.at,
    });
  }

  /** Record the created-resource ref read from the workflow's output. */
  async setResult(id: number, resultRef: string): Promise<void> {
    await this.db('platform_requests')
      .where({ id })
      .update({ result_ref: resultRef, updated_at: new Date().toISOString() });
  }

  /** What an internal action reported doing (e.g. the limits it replaced). */
  async setInternalResult(
    id: number,
    result: Record<string, unknown>,
  ): Promise<void> {
    await this.db('platform_requests')
      .where({ id })
      .update({
        internal_result: JSON.stringify(result),
        updated_at: new Date().toISOString(),
      });
  }

  async setState(id: number, state: RequestState): Promise<void> {
    await this.setStateFrom(id, undefined, state);
  }

  /**
   * Move to `state` only if the request is still in `from` (any state when
   * undefined). Returns whether it moved, so a caller that notifies does so
   * once even when two replicas reconcile the same request at the same time.
   */
  async setStateFrom(
    id: number,
    from: RequestState | undefined,
    state: RequestState,
  ): Promise<boolean> {
    const update: Record<string, unknown> = {
      state,
      updated_at: new Date().toISOString(),
    };
    // A succeeded request has no failure reason. Enforced here rather than at
    // the call sites because every path that can reach SUCCEEDED — the poller,
    // the re-check route, and whatever is added next — goes through this one
    // method. null (not '') so `assemble`'s `row.error ?? undefined` actually
    // drops the field, rather than leaving a falsy-but-present empty string.
    if (state === 'SUCCEEDED') update.error = null;
    const moved = await this.db('platform_requests')
      .where(from ? { id, state: from } : { id })
      .update(update);
    return moved > 0;
  }

  async setWorkflow(
    id: number,
    patch: {
      name?: string;
      namespace?: string;
      phase?: string;
      error?: string;
      /** Replaces the cached list wholesale; [] clears it. */
      suspendedNodes?: SuspendedNode[];
    },
  ): Promise<void> {
    const update: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.name !== undefined) update.workflow_name = patch.name;
    if (patch.namespace !== undefined)
      update.workflow_namespace = patch.namespace;
    if (patch.phase !== undefined) update.workflow_phase = patch.phase;
    if (patch.error !== undefined) update.error = patch.error;
    if (patch.suspendedNodes !== undefined) {
      update.suspended_nodes = JSON.stringify(patch.suspendedNodes);
    }
    await this.db('platform_requests').where({ id }).update(update);

    // Record named gate groups for list visibility. Trimmed the way
    // `mayResumeNode` trims, so the list and the gate agree on who the team
    // is. Unannotated steps belong to the owner (already in scope) and an
    // empty annotation is admin-only, so neither adds a row.
    const named = [
      ...new Set(
        (patch.suspendedNodes ?? [])
          .map(n => n.approverGroup?.trim())
          .filter((g): g is string => !!g),
      ),
    ];
    if (named.length > 0) {
      await this.db('platform_request_gate_groups')
        .insert(named.map(group_ref => ({ request_id: id, group_ref })))
        .onConflict(['request_id', 'group_ref'])
        .ignore();
    }
  }

  /** The request's encrypted provided-secret blob, if any (approval-only read). */
  async getSecretEnc(id: number): Promise<string | undefined> {
    const row = await this.db<RequestRow>('platform_requests')
      .where({ id })
      .first('secret_enc as secret_enc');
    return (row as { secret_enc?: string | null })?.secret_enc ?? undefined;
  }

  /** Clear the encrypted blob (after it's written to the Secret, or on reject). */
  async clearSecretEnc(id: number): Promise<void> {
    await this.db('platform_requests')
      .where({ id })
      .update({ secret_enc: null, updated_at: new Date().toISOString() });
  }

  /** Record the per-request Secret's name (set at approval). */
  /**
   * PENDING_APPROVAL rows last touched before `before` become EXPIRED.
   *
   * The held secret is cleared in the same statement. A request nobody decided
   * must not keep its ciphertext: approve and reject both clear it, and expiry
   * is the third way a request ends.
   */
  async expireStale(before: string): Promise<number> {
    const now = new Date().toISOString();
    return this.db('platform_requests')
      .where('state', 'PENDING_APPROVAL')
      .andWhere('updated_at', '<', before)
      .update({ state: 'EXPIRED', secret_enc: null, updated_at: now });
  }

  /**
   * Delete up to `limit` rows in `state` last touched before `before`, with
   * their approvals. Callers must never pass a non-terminal state; planRetention
   * is what guarantees that, and it is unit-tested.
   */
  async deleteTerminalBefore(
    state: RequestState,
    before: string,
    limit: number,
  ): Promise<number> {
    const rows = await this.db<{ id: number }>('platform_requests')
      .select('id')
      .where('state', state)
      .andWhere('updated_at', '<', before)
      .orderBy('id', 'asc')
      .limit(limit);
    const ids = rows.map(r => r.id);
    if (ids.length === 0) return 0;

    // Children first: their FKs point at the request.
    await this.db('platform_approvals').whereIn('request_id', ids).del();
    await this.db('platform_request_gate_groups')
      .whereIn('request_id', ids)
      .del();
    return this.db('platform_requests').whereIn('id', ids).del();
  }

  /**
   * Delete one request and its approvals. Returns rows deleted (0 = gone
   * already).
   *
   * The caller decides whether the state permits it — `isDeletable` in the
   * router, `planRetention` for the sweep. Same ordering as
   * `deleteTerminalBefore`: approvals first, because the FK points at the
   * request.
   */
  async deleteById(id: number): Promise<number> {
    await this.db('platform_approvals').where({ request_id: id }).del();
    await this.db('platform_request_gate_groups')
      .where({ request_id: id })
      .del();
    return this.db('platform_requests').where({ id }).del();
  }

  /** Test-only: backdate a row so retention can be exercised without waiting. */
  async testOnlySetUpdatedAt(id: number, at: string): Promise<void> {
    await this.db('platform_requests').where({ id }).update({ updated_at: at });
  }

  /** Test-only: how many approvals a request still has. */
  async testOnlyCountApprovals(id: number): Promise<number> {
    const [{ c }] = await this.db('platform_approvals')
      .where({ request_id: id })
      .count({ c: '*' });
    return Number(c);
  }

  async setSecretName(id: number, name: string): Promise<void> {
    await this.db('platform_requests')
      .where({ id })
      .update({ secret_name: name, updated_at: new Date().toISOString() });
  }

  /**
   * A platform-wide setting, or undefined when never set.
   *
   * Values are text because the table is generic; each caller owns its own
   * parsing. `maintenance` stores 'true'/'false' and treats anything else,
   * including absence, as off — a malformed row must fail open rather than
   * locking the platform in maintenance with no way to read the switch.
   */
  async getSetting(key: string): Promise<string | undefined> {
    const row = await this.db('platform_settings').where({ key }).first();
    return row?.value;
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.db('platform_settings')
      .insert({ key, value })
      .onConflict('key')
      .merge();
  }
}

function assemble(row: RequestRow, approvals: ApprovalRow[]): Request {
  return {
    cleanupRequestGroup: row.cleanup_request_group ?? undefined,
    cleanupOrigin: row.cleanup_origin
      ? JSON.parse(row.cleanup_origin)
      : undefined,
    cleanupRegistryEntry: row.cleanup_registry_entry ?? undefined,
    cleanupPayloadHash: row.cleanup_payload_hash ?? undefined,
    cleanupRequestedAt: row.cleanup_requested_at ?? undefined,
    cleanupRequestedBy: row.cleanup_requested_by ?? undefined,
    cleanupTargets: row.cleanup_targets
      ? JSON.parse(row.cleanup_targets)
      : undefined,
    parentCleanupId: row.parent_cleanup_id ?? undefined,
    cleanupKey: row.cleanup_key ?? undefined,
    sourceRequestId: row.source_request_id ?? undefined,
    resourceRequester: row.resource_requester ?? undefined,
    id: row.id,
    kind: row.kind as RequestKind,
    resourceType: row.resource_type,
    resourceName: row.resource_name,
    resourceNames: row.resource_names
      ? (JSON.parse(row.resource_names) as string[])
      : undefined,
    params: JSON.parse(row.params),
    scaffolderTaskId: row.scaffolder_task_id ?? undefined,
    state: row.state as RequestState,
    policy: JSON.parse(row.policy) as ApprovalPolicy,
    requester: row.requester,
    ownerGroup: row.owner_group ?? undefined,
    approvals: approvals.map(a => ({
      approver: a.approver,
      decision: a.decision as Approval['decision'],
      note: a.note ?? undefined,
      at: toIso(a.created_at),
    })),
    argoSubmit: row.argo_submit
      ? (JSON.parse(row.argo_submit) as ArgoSubmitSpec)
      : undefined,
    internalAction: row.internal_action
      ? (JSON.parse(row.internal_action) as InternalAction)
      : undefined,
    internalResult: row.internal_result
      ? (JSON.parse(row.internal_result) as Record<string, unknown>)
      : undefined,
    resultOutput: row.result_output ?? undefined,
    resultRef: row.result_ref ?? undefined,
    workflowName: row.workflow_name ?? undefined,
    workflowNamespace: row.workflow_namespace ?? undefined,
    workflowPhase: row.workflow_phase ?? undefined,
    suspendedNodes: row.suspended_nodes
      ? (JSON.parse(row.suspended_nodes) as SuspendedNode[])
      : undefined,
    error: row.error ?? undefined,
    secretSpec: row.secret_spec
      ? (JSON.parse(row.secret_spec) as SecretFieldSpec[])
      : undefined,
    secretName: row.secret_name ?? undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}
