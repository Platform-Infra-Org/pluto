import { validCleanupTemplate } from './cleanupEnvelope';
import { Request, isTerminal } from '@internal/plugin-platform-common';
import { RequestsStore } from './store';
import { ResolvedResource } from './provisioning';
import type { ReconcileOutcome } from './plugin';

/** One approval dispatches one linked DELETE per root, each using its own Template. */
export function createCleanupBatchController(deps: {
  store: RequestsStore;
  resolveResource: (name: string) => Promise<ResolvedResource>;
  submitWorkflow: (
    request: Request,
    state?: Record<string, unknown>,
    manualState?: { value: unknown },
  ) => Promise<void>;
  reconcileChild: (request: Request) => Promise<ReconcileOutcome>;
}) {
  const { store } = deps;
  const start = async (parent: Request) => {
    const targets = parent.cleanupTargets;
    if (!parent.cleanupRequestedAt)
      throw new Error('Cleanup DELETE must be requested before dispatch');
    if (!targets?.length)
      throw new Error('Cleanup request has no deletion targets');
    if (!['APPROVED', 'IN_PROGRESS'].includes(parent.state))
      throw new Error('Cleanup must be approved before dispatch');
    if (
      targets.some(
        target =>
          target.manualState &&
          !validCleanupTemplate(target.argoSubmit.workflowTemplate),
      )
    )
      throw new Error('Missing manual DELETE workflow');
    // Read every linked payload before launching anything. Each child submit also
    // rechecks its entity, using exactly the normal DELETE submission path.
    const resolved = await Promise.all(
      targets.map(target =>
        target.manualState || target.requestJson !== undefined
          ? Promise.resolve<ResolvedResource>({
              data: target.requestJson ?? {},
            })
          : deps.resolveResource(target.resourceName),
      ),
    );
    for (const [i, resource] of resolved.entries()) {
      if (resource.error)
        throw new Error(
          `Cannot resolve ${targets[i].resourceName}: ${resource.error}`,
        );
      const type = resource.entity?.spec as { type?: unknown } | undefined;
      if (type && type.type !== targets[i].resourceType)
        throw new Error(`Resource type changed for ${targets[i].resourceName}`);
    }
    for (const target of targets) {
      const child = await store.create({
        kind: 'DELETE',
        cleanupKey: `cleanup-child:${parent.id}:${target.resourceName}`,
        parentCleanupId: parent.id,
        resourceName: target.resourceName,
        resourceType: target.resourceType,
        requester:
          target.manualState || target.useStateAsResourceData
            ? parent.cleanupRequestedBy ?? parent.requester
            : parent.requester,
        resourceRequester: parent.resourceRequester ?? target.resourceRequester,
        sourceRequestId: target.sourceRequestId,
        ownerGroup: target.ownerGroup,
        resourceOwnerRefs: target.resourceOwnerRefs,
        argoSubmit: target.argoSubmit,
        resultOutput: target.resultOutput,
        params: target.useStateAsResourceData ? {} : target.requestJson ?? {},
        cleanupRequestGroup: parent.cleanupRequestGroup,
        cleanupOrigin: parent.cleanupOrigin,
        cleanupPayloadHash:
          target.manualState || target.requestJson !== undefined
            ? parent.cleanupPayloadHash
            : undefined,
        cleanupRegistryEntry: parent.cleanupRegistryEntry,
      });
      if (!(await store.authorizeCleanupChild(child.id, parent))) continue;
      try {
        const approved = (await store.get(child.id))!;
        if (target.manualState) {
          await deps.submitWorkflow(approved, undefined, target.manualState);
        } else if (target.useStateAsResourceData) {
          if (!target.requestJson) throw new Error('Missing cleanup state');
          await deps.submitWorkflow(approved, target.requestJson);
        } else {
          await deps.submitWorkflow(approved);
        }
        await store.setState(child.id, 'IN_PROGRESS');
      } catch (e) {
        await store.setWorkflow(child.id, {
          error: e instanceof Error ? e.message : String(e),
        });
        await store.setState(child.id, 'FAILED');
      }
    }
  };
  const reconcile = async (parent: Request): Promise<ReconcileOutcome> => {
    const children = (await store.get(parent.id))?.cleanupChildren ?? [];
    for (const child of children) {
      if (
        ['IN_PROGRESS', 'AWAITING_INPUT'].includes(child.state) ||
        (parent.state === 'FAILED' &&
          child.state === 'FAILED' &&
          child.workflowName)
      ) {
        await deps.reconcileChild(child);
      }
    }
    const current = (await store.get(parent.id))?.cleanupChildren ?? [];
    if (current.length !== parent.cleanupTargets?.length) {
      // Preflight failure creates no children; re-checking must not revive it.
      // Partial dispatch after a process interruption needs operator inspection.
      if (current.some(child => !isTerminal(child.state)))
        return {
          state: parent.state,
          changed: false,
          reason:
            parent.state === 'FAILED' ? 'still-failed' : 'moved-to-in-progress',
        };
      await store.setState(parent.id, 'FAILED');
      if (!parent.error)
        await store.setWorkflow(parent.id, {
          error:
            'Cleanup dispatch is incomplete; inspect the linked DELETE requests before retrying',
        });
      return {
        state: 'FAILED',
        changed: parent.state !== 'FAILED',
        reason: 'still-failed',
      };
    }
    const complete =
      current.length === parent.cleanupTargets?.length &&
      current.every(child => isTerminal(child.state));
    const failed = current.filter(child => child.state !== 'SUCCEEDED');
    let state: 'SUCCEEDED' | 'FAILED' | 'AWAITING_INPUT' | 'IN_PROGRESS' =
      current.some(child => child.state === 'AWAITING_INPUT')
        ? 'AWAITING_INPUT'
        : 'IN_PROGRESS';
    if (complete) state = failed.length ? 'FAILED' : 'SUCCEEDED';
    if (state === 'FAILED')
      await store.setWorkflow(parent.id, {
        error: `Cleanup incomplete: ${failed
          .map(child => `${child.resourceName} (#${child.id}: ${child.state})`)
          .join(', ')}`,
      });
    await store.setState(parent.id, state);
    return {
      state,
      changed: state !== parent.state,
      reason: (
        {
          SUCCEEDED: 'moved-to-succeeded',
          FAILED: 'still-failed',
          AWAITING_INPUT: 'moved-to-awaiting-input',
          IN_PROGRESS: 'moved-to-in-progress',
        } as const
      )[state],
    };
  };
  return { start, reconcile };
}
