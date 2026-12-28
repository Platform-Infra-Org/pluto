/** v2.9.0. No model write access. Every effect requires an opaque, short-lived,
 * user/session-bound challenge and fresh authorization through Pluto. */
import { randomUUID, createHash } from 'node:crypto';
import type { Knex } from 'knex';
import type { Language } from './fields/types';

type Obj = Record<string, unknown>;
export type ActionKind =
  | 'approve'
  | 'reject'
  | 'retry'
  | 'approve_gate'
  | 'complete_gate_inputs'
  | 'set_cpu'
  | 'set_memory'
  | 'set_storage'
  | 'maintenance_on'
  | 'maintenance_off'
  | 'bulk_approve'
  | 'bulk_reject'
  | 'bulk_retry';
export type ActionInput = {
  action: ActionKind;
  requestIds?: number[];
  note?: string;
  gateIndex?: number;
  gateName?: string;
  project?: string;
  location?: string;
  value?: number;
};
export type ActionField = {
  name: string;
  required: boolean;
  options?: string[];
};
export type ActionPreview = {
  kind: 'action-preview';
  challengeId: string;
  expiresAt: string;
  title: string;
  details: string[];
  fields: ActionField[];
  requestIds: number[];
  warning?: string;
};
export type ActionResult = {
  kind: 'action-result';
  title: string;
  outcomes: {
    label: string;
    status: 'completed' | 'rejected' | 'unknown' | 'unchanged';
    detail: string;
  }[];
};
export type ActionIO = {
  principal: string;
  /** For the card and result text. */
  language?: Language;
  sessionId: string;
  groups: string[];
  isAdmin: () => Promise<boolean>;
  mayApprove: () => Promise<boolean>;
  get: (
    service: 'platform-requests' | 'config',
    path: string,
  ) => Promise<unknown>;
  write: (
    service: 'platform-requests' | 'config',
    path: string,
    method: 'POST' | 'PUT',
    body: Obj,
  ) => Promise<unknown>;
};
const rec = (x: unknown): Obj =>
  x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {};
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const safe = (x: unknown, n = 180) =>
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose
  typeof x === 'string' ? x.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, n) : '';
const fingerprint = (x: unknown) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex');
const integer = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 2147483647;
const names: Record<ActionKind, [en: string, he: string]> = {
  approve: ['Approve request', 'אישור בקשה'],
  reject: ['Reject request', 'דחיית בקשה'],
  retry: ['Retry request', 'Retry לבקשה'],
  approve_gate: ['Approve workflow step', 'אישור שלב Workflow'],
  complete_gate_inputs: [
    'Fill in and release workflow step',
    'מילוי ושחרור שלב Workflow',
  ],
  set_cpu: ['Change CPU quota', 'שינוי מכסת CPU'],
  set_memory: ['Change memory quota', 'שינוי מכסת זיכרון'],
  set_storage: ['Change storage quota', 'שינוי מכסת אחסון'],
  maintenance_on: ['Turn maintenance on', 'הפעלת תחזוקה'],
  maintenance_off: ['Turn maintenance off', 'כיבוי תחזוקה'],
  bulk_approve: ['Bulk approve requests', 'אישור בקשות מרוכז'],
  bulk_reject: ['Bulk reject requests', 'דחיית בקשות מרוכזת'],
  bulk_retry: ['Bulk retry', 'Retry מרוכז'],
};
/** `[en, he]` in the caller's language; English when it has none. */
const say = (io: { language?: Language }, en: string, he: string) =>
  io.language === 'he' ? he : en;
export const ACTION_KINDS = Object.keys(names) as ActionKind[];
// Everything else, retry included, is admin only.
const allUsers = new Set<ActionKind>(['complete_gate_inputs']);
const quotaKeys = ['cpuCores', 'memoryGib', 'storageGib'] as const;
const quotaAction = (k: ActionKind) =>
  ({ set_cpu: 'cpuCores', set_memory: 'memoryGib', set_storage: 'storageGib' }[
    k as string
  ] as (typeof quotaKeys)[number] | undefined);
const requestAction = (k: ActionKind) =>
  [
    'approve',
    'reject',
    'retry',
    'approve_gate',
    'complete_gate_inputs',
    'bulk_approve',
    'bulk_reject',
    'bulk_retry',
  ].includes(k);
/** A note giving a secret's value ("password: x", "token for prod = x") or a token itself. */
const secretInNote = (v: string) =>
  /(?:password|passwd|secret|token|credential|api.?key|private.?key|authorization)[^\n=:]{0,30}[=:]\s*\S/i.test(
    v,
  ) || /bearer\s+\S{8,}|\bsk-[\w-]{8,}|-----BEGIN [^-]*PRIVATE KEY/i.test(v);
const sensitive = (v: string) =>
  /password|passwd|secret|token|credential|api.?key|private.?key|certificate|authorization/i.test(
    v,
  );
export class ActionError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
function fail(code: string): never {
  throw new ActionError(code);
}
export class UpstreamError extends Error {
  constructor(public readonly status: number | undefined) {
    super('Upstream request failed');
  }
}
type Operation = {
  key: string;
  label: string;
  service: 'platform-requests' | 'config';
  path: string;
  method: 'POST' | 'PUT';
  body: Obj;
  signature: string;
  requestId?: number;
  changed?: boolean;
};
type Prepared = {
  input: ActionInput;
  operations: Operation[];
  fields: ActionField[];
  details: string[];
  warning?: string;
};
type Ticket = {
  owner: string;
  session: string;
  expires: number;
  prepared: Prepared;
  preview: ActionPreview;
};
function validated(input: ActionInput): ActionInput {
  if (!ACTION_KINDS.includes(input.action)) fail('unknown_action');
  if (
    input.note !== undefined &&
    (typeof input.note !== 'string' ||
      input.note.length > 500 ||
      secretInNote(input.note))
  )
    fail('invalid_note');
  if (requestAction(input.action)) {
    const ids = input.requestIds;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 10 ||
      ids.some(v => !integer(v) || v === 0) ||
      new Set(ids).size !== ids.length
    )
      fail('invalid_request_selection');
    if (!input.action.startsWith('bulk_') && ids.length !== 1)
      fail('single_request_required');
  } else if (input.requestIds !== undefined) fail('invalid_request_selection');
  if (
    input.gateIndex !== undefined &&
    (!integer(input.gateIndex) || input.gateIndex < 1 || input.gateIndex > 100)
  )
    fail('invalid_gate');
  if (
    input.gateName !== undefined &&
    (typeof input.gateName !== 'string' || input.gateName.length > 180)
  )
    fail('invalid_gate');
  if (quotaAction(input.action)) {
    if (
      typeof input.project !== 'string' ||
      !/^[a-z0-9][a-z0-9._-]{0,89}$/i.test(input.project) ||
      input.project.includes('..') ||
      !integer(input.value)
    )
      fail('invalid_quota');
    if (
      input.location !== undefined &&
      (typeof input.location !== 'string' ||
        !input.location ||
        input.location.length > 400)
    )
      fail('invalid_location');
  }
  return structuredClone(input);
}
async function adminFor(io: ActionIO, k: ActionKind) {
  const admin = await io.isAdmin();
  if (!allUsers.has(k) && !admin) fail('admin_required');
  // Pluto's own POST still decides; the assistant never acts as another user.
  if (
    [
      'approve',
      'reject',
      'bulk_approve',
      'bulk_reject',
      'approve_gate',
      'complete_gate_inputs',
    ].includes(k) &&
    !(await io.mayApprove())
  )
    fail('pluto_approval_permission_required');
  return admin;
}
function gateFields(node: Obj): ActionField[] {
  if (!Array.isArray(node.suppliedOutputs)) fail('gate_schema_unavailable');
  if (node.suppliedOutputs.length > 30) fail('gate_schema_too_large');
  const fields = node.suppliedOutputs.map(raw => {
    const f = rec(raw);
    const name = f.name;
    if (
      typeof name !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(name) ||
      ['constructor', 'prototype', '__proto__'].includes(name) ||
      sensitive(name) ||
      sensitive(safe(f.description, 500)) ||
      typeof f.required !== 'boolean'
    )
      fail('gate_fields_require_official_ui');
    let options: string[] | undefined;
    if (f.enum !== undefined) {
      if (
        !Array.isArray(f.enum) ||
        f.enum.length > 60 ||
        f.enum.some(v => typeof v !== 'string' || v.length > 300)
      )
        fail('gate_schema_unavailable');
      options = f.enum as string[];
    }
    return { name, required: f.required, options };
  });
  if (new Set(fields.map(f => f.name)).size !== fields.length)
    fail('gate_schema_unavailable');
  return fields;
}
function mayAnswer(admin: boolean, groups: string[], r: Obj, node: Obj) {
  if (admin) return true;
  if (r.cleanupKey) return false;
  const group =
    node.approverGroup === undefined ? r.ownerGroup : node.approverGroup;
  return (
    typeof group === 'string' && !!group.trim() && groups.includes(group.trim())
  );
}
const op = (
  service: Operation['service'],
  path: string,
  method: Operation['method'],
  body: Obj,
  key: string,
  label: string,
  signature: unknown,
  requestId?: number,
  changed = true,
): Operation => ({
  service,
  path,
  method,
  body,
  key,
  label,
  signature: fingerprint(signature),
  requestId,
  changed,
});
async function build(io: ActionIO, input: ActionInput): Promise<Prepared> {
  const k = input.action;
  const admin = await adminFor(io, k);
  const operations: Operation[] = [];
  const details: string[] = [];
  let fields: ActionField[] = [];
  let warning: string | undefined;
  if (requestAction(k)) {
    // Never use Pluto's general direct-ID GET for discovering/authorizing a request.
    const raw = await io.get('platform-requests', '/requests');
    if (!Array.isArray(raw) || raw.length > 20000) fail('requests_unavailable');
    const rows = raw.map(rec);
    const ids = input.requestIds!;
    for (const id of ids) {
      const matches = rows.filter(r => r.id === id);
      if (matches.length !== 1) fail('request_not_visible');
      const r = matches[0];
      const label = `#${id}${
        safe(r.resourceName) ? ` · ${safe(r.resourceName)}` : ''
      }`;
      details.push(`${label} · ${safe(r.state, 40)}`);
      const prefix = `/requests/${id}`;
      const common = {
        id,
        state: r.state,
        updatedAt: r.updatedAt,
        workflowName: r.workflowName,
        ownerGroup: r.ownerGroup,
        approval: r.approvals,
        policy: r.policy,
      };
      if (
        k === 'approve' ||
        k === 'bulk_approve' ||
        k === 'reject' ||
        k === 'bulk_reject'
      ) {
        if (r.state !== 'PENDING_APPROVAL' || r.parentCleanupId)
          fail('request_not_pending_approval');
        const decision = k.endsWith('approve') ? 'approve' : 'reject';
        if (decision === 'reject' && !input.note?.trim())
          fail('rejection_reason_required');
        operations.push(
          op(
            'platform-requests',
            `${prefix}/${decision}`,
            'POST',
            input.note ? { note: input.note } : {},
            `request:${id}`,
            label,
            common,
            id,
          ),
        );
      } else if (k === 'retry' || k === 'bulk_retry') {
        if (
          r.state !== 'FAILED' ||
          typeof r.workflowName !== 'string' ||
          !r.workflowName
        )
          fail('no_failed_workflow');
        const graph = rec(
          await io.get('platform-requests', `${prefix}/workflow`),
        );
        // Argo removes old workflows: then there is nothing left to retry.
        if (graph.requestIdLabel === undefined)
          fail('workflow_no_longer_in_argo_submit_a_new_request');
        if (
          graph.requestIdLabel !== String(id) ||
          !['Failed', 'Error'].includes(String(graph.phase))
        )
          fail('failed_workflow_not_verified');
        operations.push(
          op(
            'platform-requests',
            `${prefix}/workflow/retry`,
            'POST',
            {},
            `request:${id}`,
            label,
            {
              ...common,
              phase: graph.phase,
              requestIdLabel: graph.requestIdLabel,
            },
            id,
          ),
        );
      } else {
        if (
          r.state !== 'AWAITING_INPUT' ||
          typeof r.workflowName !== 'string' ||
          !r.workflowName
        )
          fail('request_not_waiting_for_input');
        const gates = arr(r.suspendedNodes).map(rec);
        let chosen = gates;
        if (input.gateName !== undefined)
          chosen = gates.filter(g => g.name === input.gateName);
        else if (input.gateIndex !== undefined)
          chosen = [gates[input.gateIndex - 1]].filter(Boolean);
        if (chosen.length !== 1) fail('select_one_workflow_gate');
        const node = chosen[0];
        if (
          typeof node.id !== 'string' ||
          !node.id ||
          node.id.length > 240 ||
          !mayAnswer(admin, io.groups, r, node)
        )
          fail('workflow_gate_not_authorized');
        fields = gateFields(node);
        // A non-admin cannot turn an admin-only plain gate approval into an
        // "input" action by supplying invented or optional parameters.
        if (k === 'complete_gate_inputs' && !fields.some(f => f.required))
          fail('no_required_inputs_use_admin_gate_approval');
        if (k === 'approve_gate' && fields.some(f => f.required))
          fail('gate_requires_inputs');
        details.push(
          say(io, 'Step: ', 'שלב: ') + safe(node.name),
          say(io, 'Approver group: ', 'קבוצת אישור: ') +
            safe(
              // The same rule as mayAnswer: null (not unset) means admins only.
              (node.approverGroup === undefined
                ? r.ownerGroup
                : node.approverGroup) || say(io, 'admins only', 'אדמין בלבד'),
            ),
        );
        warning = say(
          io,
          'Sending the values releases the workflow step; Pluto checks the live step, your permission and the fields when it runs.',
          'שליחת הערכים משחררת את השלב ב־Workflow; Pluto מאמת את השלב החי, ההרשאה והשדות בעת הביצוע.',
        );
        operations.push(
          op(
            'platform-requests',
            `${prefix}/resume`,
            'POST',
            { nodeId: node.id, ...(input.note ? { note: input.note } : {}) },
            `request:${id}`,
            label,
            {
              ...common,
              // The status poll moves updatedAt every 5s while a step waits;
              // the step itself (node, fields, state) is what must not change.
              updatedAt: undefined,
              nodeId: node.id,
              approverGroup: node.approverGroup,
              fields,
            },
            id,
          ),
        );
      }
    }
    if (input.note) details.push(say(io, 'Note: ', 'הערה: ') + input.note);
  } else if (quotaAction(k)) {
    const project = input.project!;
    const raw = rec(
      await io.get('config', `/quotas?project=${encodeURIComponent(project)}`),
    );
    if (raw.project !== project || !Array.isArray(raw.quotas))
      fail('quota_unavailable');
    const matches = raw.quotas
      .map(rec)
      .filter(
        r =>
          input.location === undefined ||
          r.location === input.location ||
          r.label === input.location,
      );
    if (matches.length !== 1) fail('select_one_quota_location');
    const row = matches[0];
    const location = row.location;
    const limits = rec(row.limits);
    const used = rec(row.used);
    const key = quotaAction(k)!;
    if (
      typeof location !== 'string' ||
      !location ||
      location.length > 400 ||
      quotaKeys.some(q => !integer(limits[q]))
    )
      fail('quota_unavailable');
    if (
      typeof used[key] === 'number' &&
      Number.isFinite(used[key]) &&
      input.value! < Math.ceil(Number(used[key]))
    )
      fail('quota_below_recorded_usage');
    const after = Object.fromEntries(
      quotaKeys.map(q => [q, q === key ? input.value : limits[q]]),
    );
    details.push(
      say(io, 'Project: ', 'פרויקט: ') + project,
      say(io, 'Location: ', 'מיקום: ') + safe(row.label ?? location, 300),
      ...quotaKeys.map(q => `${q}: ${String(limits[q])} → ${String(after[q])}`),
    );
    if (
      used[key] === null ||
      used[key] === undefined ||
      row.usageStale === true
    )
      warning = say(
        io,
        'Usage data is missing or old. Pluto checks the quota when it updates.',
        'מדידת ניצול חסרה או ישנה. Pluto יבדוק את המכסה בעת העדכון.',
      );
    else
      warning = say(
        io,
        `Recorded usage: ${String(used[key])} (not a live measurement).`,
        `ניצול שמור: ${String(used[key])} (לא מדידה חיה).`,
      );
    operations.push(
      op(
        'config',
        '/quotas',
        'PUT',
        { project, location, ...after },
        `quota:${JSON.stringify([project, location])}`,
        `${project} · ${safe(row.label ?? location)}`,
        { project, location, limits, used, usageStale: row.usageStale },
        undefined,
        limits[key] !== input.value,
      ),
    );
  } else {
    const state = rec(await io.get('platform-requests', '/maintenance'));
    if (typeof state.enabled !== 'boolean') fail('maintenance_unavailable');
    const enabled = k === 'maintenance_on';
    details.push(
      say(io, 'Current state: ', 'מצב נוכחי: ') +
        (state.enabled ? say(io, 'on', 'פעיל') : say(io, 'off', 'כבוי')),
      say(io, 'New state: ', 'מצב חדש: ') +
        (enabled ? say(io, 'on', 'פעיל') : say(io, 'off', 'כבוי')),
    );
    if (enabled)
      warning = say(
        io,
        'Turning maintenance on stops users from filing new requests, per Pluto policy.',
        'הפעלת תחזוקה עוצרת הגשת בקשות חדשות של משתמשים לפי מדיניות Pluto.',
      );
    operations.push(
      op(
        'platform-requests',
        '/maintenance',
        'PUT',
        { enabled },
        'maintenance',
        say(io, 'Maintenance', 'תחזוקה'),
        { enabled: state.enabled },
        undefined,
        state.enabled !== enabled,
      ),
    );
  }
  return { input, operations, details, fields, warning };
}
function validateValues(fields: ActionField[], given: unknown): Obj {
  const values = given === undefined ? {} : given;
  if (!values || typeof values !== 'object' || Array.isArray(values))
    fail('invalid_gate_values');
  const r = rec(values);
  const out: Obj = Object.create(null);
  if (Object.keys(r).some(k => !fields.some(f => f.name === k)))
    fail('unknown_gate_field');
  for (const f of fields) {
    const v = r[f.name];
    if (v === undefined || (typeof v === 'string' && !v.trim())) {
      if (f.required) fail('missing_gate_field');
      continue;
    }
    if (
      typeof v !== 'string' ||
      v.length > 500 ||
      // eslint-disable-next-line no-control-regex -- control characters are matched on purpose
      /[\x00\x01-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v) ||
      (f.options && !f.options.includes(v))
    )
      fail('invalid_gate_field');
    out[f.name] = v;
  }
  return out;
}
const resultDetail = (
  io: ActionIO,
  operation: Operation,
  x: unknown,
): { status: 'completed' | 'unchanged' | 'unknown'; detail: string } => {
  const r = rec(x);
  if (operation.path.endsWith('/resume')) {
    if (r.resumed === true)
      return {
        status: 'completed',
        detail: say(io, 'Step released', 'השלב שוחרר'),
      };
    if (r.resumed === false)
      return {
        status: 'unchanged',
        detail: say(io, 'The step is no longer waiting', 'השלב כבר אינו ממתין'),
      };
    return {
      status: 'unknown',
      detail: say(
        io,
        'The release result was not verified',
        'תוצאת השחרור לא אומתה',
      ),
    };
  }
  if (operation.path === '/maintenance')
    return r.enabled === operation.body.enabled
      ? {
          status: 'completed',
          detail: say(io, 'Maintenance mode updated', 'מצב התחזוקה עודכן'),
        }
      : {
          status: 'unknown',
          detail: say(
            io,
            'The answer did not match the requested state',
            'התשובה לא תאמה למצב המבוקש',
          ),
        };
  if (operation.path === '/quotas') {
    const limits = rec(r.limits);
    return r.project === operation.body.project &&
      r.location === operation.body.location &&
      quotaKeys.every(k => limits[k] === operation.body[k])
      ? {
          status: 'completed',
          detail: say(io, 'Quota updated', 'המכסה עודכנה'),
        }
      : {
          status: 'unknown',
          detail: say(
            io,
            'Check the quota on its own screen',
            'יש לבדוק את המכסה במסך המקור',
          ),
        };
  }
  if (operation.path.endsWith('/retry')) {
    const req = rec(r.request);
    return req.id === operation.requestId && typeof r.phase === 'string'
      ? {
          status: 'completed',
          detail:
            say(
              io,
              'Retry accepted; recorded state: ',
              'Retry התקבל; מצב מתועד: ',
            ) + safe(req.state, 40),
        }
      : {
          status: 'unknown',
          detail: say(io, 'Check the request state', 'יש לבדוק את מצב הבקשה'),
        };
  }
  return r.id === operation.requestId && typeof r.state === 'string'
    ? {
        status: 'completed',
        detail:
          say(
            io,
            'Decision recorded; request state: ',
            'ההחלטה נקלטה; מצב בקשה: ',
          ) + safe(r.state, 40),
      }
    : {
        status: 'unknown',
        detail: say(io, 'Check the request state', 'יש לבדוק את מצב הבקשה'),
      };
};
export type StoredTicket = Ticket & { id: string };

/**
 * Where pending action tickets live. The ticket is made on whichever replica
 * ran the chat turn, and confirmed on whichever one gets the click, so in the
 * app this is the database (createDbTicketStore); memory is for tests.
 */
export interface TicketStore {
  get(id: string): Promise<StoredTicket | undefined>;
  put(t: StoredTicket): Promise<void>;
  /** Delete a ticket: true only for the one caller that actually deleted it. */
  take(id: string): Promise<boolean>;
  clearSession(owner: string, session: string): Promise<void>;
  clearAll(): Promise<void>;
  prune(now: number): Promise<void>;
  /** Pending tickets of one user. */
  count(owner: string): Promise<number>;
}

export class MemoryTicketStore implements TicketStore {
  private readonly tickets = new Map<string, StoredTicket>();
  async get(id: string) {
    return this.tickets.get(id);
  }
  async put(t: StoredTicket) {
    this.tickets.set(t.id, t);
  }
  async take(id: string) {
    return this.tickets.delete(id);
  }
  async clearSession(owner: string, session: string) {
    for (const [id, t] of this.tickets)
      if (t.owner === owner && t.session === session) this.tickets.delete(id);
  }
  async clearAll() {
    this.tickets.clear();
  }
  async prune(now: number) {
    for (const [id, t] of this.tickets)
      if (t.expires <= now) this.tickets.delete(id);
  }
  async count(owner: string) {
    return [...this.tickets.values()].filter(t => t.owner === owner).length;
  }
}

const TICKETS = 'ai_chat_action_tickets';

export async function createDbTicketStore(db: Knex): Promise<TicketStore> {
  if (!(await db.schema.hasTable(TICKETS))) {
    try {
      await db.schema.createTable(TICKETS, t => {
        t.string('id', 36).primary();
        t.string('owner', 255).notNullable();
        t.string('session', 80).notNullable();
        t.bigInteger('expires').notNullable().index();
        t.text('data').notNullable();
        t.index(['owner', 'session']);
      });
    } catch (error) {
      if (!(await db.schema.hasTable(TICKETS))) throw error;
    }
  }
  return {
    async get(id) {
      const row = await db(TICKETS).where({ id }).first();
      return row
        ? { ...JSON.parse(row.data), id, expires: Number(row.expires) }
        : undefined;
    },
    async put(t) {
      const { id, owner, session, expires, ...rest } = t;
      await db(TICKETS).insert({
        id,
        owner,
        session,
        expires,
        data: JSON.stringify({ owner, session, ...rest }),
      });
    },
    async take(id) {
      return (await db(TICKETS).where({ id }).delete()) === 1;
    },
    async clearSession(owner, session) {
      await db(TICKETS).where({ owner, session }).delete();
    },
    async clearAll() {
      await db(TICKETS).delete();
    },
    async prune(now) {
      await db(TICKETS).where('expires', '<=', now).delete();
    },
    async count(owner) {
      const row = await db(TICKETS).where({ owner }).count({ n: '*' }).first();
      return Number(row?.n ?? 0);
    },
  };
}

export class ActionManager {
  // ponytail: per-replica. A ticket runs once across replicas (TicketStore.take),
  // and Pluto's approve/reject locks the request row, so two different tickets
  // for one target on two replicas cannot both decide it. This Set only saves
  // the second, doomed call on the same replica.
  private readonly locks = new Set<string>();
  constructor(
    private readonly now = () => Date.now(),
    private readonly tickets: TicketStore = new MemoryTicketStore(),
    private readonly quotaEnabled: boolean,
  ) {}
  private allow(kind: ActionKind) {
    if (quotaAction(kind) && !this.quotaEnabled) fail('quota_disabled');
  }
  async clear(principal: string, session: string) {
    await this.tickets.clearSession(principal, session);
  }
  async clearAll() {
    await this.tickets.clearAll();
  }
  async prepare(io: ActionIO, raw: ActionInput): Promise<ActionPreview> {
    await this.tickets.prune(this.now());
    const input = validated(raw);
    this.allow(input.action);
    const p = await build(io, input);
    await this.clear(io.principal, io.sessionId);
    // Per user, so one person cannot use up a shared cap and block everyone
    // else's confirmations. prepare() clears the session's own ticket first,
    // so this only bites someone preparing across many conversations.
    if ((await this.tickets.count(io.principal)) >= 20)
      fail('too_many_pending_actions');
    const challengeId = randomUUID();
    const expires = this.now() + 5 * 60_000;
    const preview: ActionPreview = {
      kind: 'action-preview',
      challengeId,
      expiresAt: new Date(expires).toISOString(),
      title: say(io, ...names[input.action]),
      details: p.details,
      fields: p.fields,
      requestIds: input.requestIds ?? [],
      warning: p.warning,
    };
    await this.tickets.put({
      id: challengeId,
      owner: io.principal,
      session: io.sessionId,
      expires,
      prepared: p,
      preview,
    });
    return preview;
  }
  async cancel(io: Pick<ActionIO, 'principal' | 'sessionId'>, id: string) {
    const t = await this.tickets.get(id);
    if (!t || t.owner !== io.principal || t.session !== io.sessionId)
      fail('action_unavailable');
    await this.tickets.take(id);
  }
  async confirm(
    io: ActionIO,
    id: string,
    values: unknown,
  ): Promise<ActionResult> {
    await this.tickets.prune(this.now());
    const t = await this.tickets.get(id);
    if (!t || t.owner !== io.principal || t.session !== io.sessionId)
      fail('action_unavailable');
    // A stored ticket can outlive the restart that switched quotas off.
    this.allow(t.prepared.input.action);
    // Validation does not consume on correctable input error. Once valid,
    // consume before any write; only the caller whose delete removed the row
    // goes on, so two clicks (or two replicas) never both run it, and network
    // errors never automatically replay.
    const params = validateValues(t.prepared.fields, values);
    const locked = t.prepared.operations.map(x => x.key);
    // Busy is checked before the ticket is used up, so the card still works.
    if (locked.some(k => this.locks.has(k))) fail('action_busy');
    // Locked in the same tick as the check: a second card waiting on its own
    // take() must already see these keys.
    locked.forEach(k => this.locks.add(k));
    try {
      if (!(await this.tickets.take(id))) fail('action_unavailable');
    } catch (e) {
      locked.forEach(k => this.locks.delete(k));
      throw e;
    }
    try {
      let fresh: Prepared;
      try {
        fresh = await build(io, t.prepared.input);
      } catch (e) {
        // Nothing was written yet: the card stays usable for another try.
        await this.tickets.put(t);
        throw e;
      }
      if (
        fresh.operations.length !== t.prepared.operations.length ||
        fresh.operations.some(
          (o, i) =>
            o.signature !== t.prepared.operations[i].signature ||
            o.key !== t.prepared.operations[i].key,
        ) ||
        fingerprint(fresh.fields) !== fingerprint(t.prepared.fields)
      )
        fail('action_changed_reprepare');
      const outcomes: ActionResult['outcomes'] = [];
      for (let i = 0; i < fresh.operations.length; i++) {
        const o = fresh.operations[i];
        if (o.changed === false) {
          outcomes.push({
            label: o.label,
            status: 'unchanged',
            detail: say(
              io,
              'Already in the requested state',
              'כבר במצב המבוקש',
            ),
          });
          continue;
        }
        // Re-read each target immediately before its write, including bulk
        // operations. If any read or authorization changed, skip that target.
        try {
          const one = await build(io, {
            ...fresh.input,
            ...(o.requestId ? { requestIds: [o.requestId] } : {}),
          });
          const check = one.operations[0];
          if (!check || check.signature !== o.signature || check.key !== o.key)
            fail('action_changed_reprepare');
        } catch {
          outcomes.push({
            label: o.label,
            status: 'rejected',
            detail: say(
              io,
              'Permission or data changed; nothing was done',
              'ההרשאה או הנתונים השתנו; לא בוצעה פעולה',
            ),
          });
          continue;
        }
        try {
          const response = await io.write(o.service, o.path, o.method, {
            ...o.body,
            ...(fresh.fields.length ? { parameters: params } : {}),
          });
          outcomes.push({ label: o.label, ...resultDetail(io, o, response) });
        } catch (e) {
          const known =
            e instanceof UpstreamError &&
            e.status !== undefined &&
            e.status >= 400 &&
            e.status < 500;
          outcomes.push({
            label: o.label,
            status: known ? 'rejected' : 'unknown',
            detail: known
              ? `${say(
                  io,
                  'Pluto refused the action',
                  'Pluto דחה את הפעולה',
                )} (HTTP ${(e as UpstreamError).status})`
              : say(
                  io,
                  'Uncertain result; check in Pluto before trying again',
                  'תוצאה לא ודאית; בדוק במסך Pluto לפני ניסיון נוסף',
                ),
          });
          // Uncertain external effect: stop remaining bulk items rather than
          // keep issuing writes when service health is unknown.
          if (!known) {
            for (const rest of fresh.operations.slice(i + 1))
              outcomes.push({
                label: rest.label,
                status: 'rejected',
                detail: say(
                  io,
                  'Not run after an uncertain result',
                  'לא בוצע לאחר תוצאה לא ודאית',
                ),
              });
            break;
          }
        }
      }
      return {
        kind: 'action-result',
        title: say(io, ...names[t.prepared.input.action]),
        outcomes,
      };
    } finally {
      locked.forEach(k => this.locks.delete(k));
    }
  }
}
export function safeActionError(e: unknown): string {
  return e instanceof ActionError ? e.code : 'action_unavailable';
}
/** Fixed service route via Backstage discovery and the authenticated user bearer.
 * No LLM-supplied URL. No redirects. No automatic retries. */
export function createPlutoActionTransport(
  base: (s: 'platform-requests' | 'config') => Promise<string>,
  token: string,
  fetchImpl: typeof fetch = fetch,
) {
  async function request(
    service: 'platform-requests' | 'config',
    path: string,
    method: 'GET' | 'POST' | 'PUT',
    body?: Obj,
  ): Promise<unknown> {
    if (
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.includes('..') ||
      !/^\/(requests(?:\/\d+\/(?:workflow(?:\/retry)?|approve|reject|resume))?|cleanup\/status|maintenance|quotas(?:\?project=[a-zA-Z0-9._%\-]+)?)$/.test(
        path,
      )
    )
      fail('invalid_action_route');
    if (
      service === 'config'
        ? !path.startsWith('/quotas')
        : path.startsWith('/quotas')
    )
      fail('invalid_action_route');
    if (
      (method === 'PUT' && !['/maintenance', '/quotas'].includes(path)) ||
      (method === 'POST' &&
        !/^\/requests\/\d+\/(?:approve|reject|resume|workflow\/retry)$/.test(
          path,
        )) ||
      (method === 'GET' &&
        /^\/requests\/\d+\/(?:approve|reject|resume|workflow\/retry)$/.test(
          path,
        ))
    )
      fail('invalid_action_route');
    if (typeof token !== 'string' || !token || /\s/.test(token))
      fail('invalid_user_token');
    const endpoint = (await base(service)).replace(/\/$/, '') + path;
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(method === 'GET' ? 12000 : 25000),
      });
    } catch {
      throw new UpstreamError(undefined);
    }
    if (!response.ok) throw new UpstreamError(response.status);
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    if (response.body) {
      const reader = response.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 2_000_000) {
            await reader.cancel();
            throw new UpstreamError(undefined);
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new UpstreamError(undefined);
    }
  }
  return {
    get: (s: 'platform-requests' | 'config', p: string) => request(s, p, 'GET'),
    write: (
      s: 'platform-requests' | 'config',
      p: string,
      m: 'POST' | 'PUT',
      b: Obj,
    ) => request(s, p, m, b),
  };
}
