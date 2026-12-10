import { Request } from '@internal/plugin-platform-common';

/** Runs on approval in place of a workflow; throws to fail the request. */
export type InternalActionHandler = (request: Request) => Promise<void>;
export type InternalActions = Record<string, InternalActionHandler>;

export async function runInternalAction(
  actions: InternalActions,
  request: Request,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = request.internalAction?.name ?? '';
  const handler = Object.hasOwn(actions, name) ? actions[name] : undefined;
  if (!handler) return { ok: false, error: `Unknown internal action ${name}` };
  try {
    await handler(request);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
