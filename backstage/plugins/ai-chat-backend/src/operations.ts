import type { ActionIO } from './action-intelligence';

type ReadIO = Pick<ActionIO, 'get' | 'isAdmin'>;
type Obj = Record<string, unknown>;
const rec = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const safe = (v: unknown, n = 160) =>
  typeof v === 'string'
    ? // eslint-disable-next-line no-control-regex -- control characters are matched on purpose
      v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n)
    : undefined;
const date = (v: unknown) =>
  typeof v === 'string' && !isNaN(Date.parse(v))
    ? new Date(v).toISOString()
    : undefined;
const int = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
const states = new Set([
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
  'SUCCEEDED',
  'FAILED',
  'REJECTED',
  'EXPIRED',
]);
const taskValid = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-zA-Z0-9-]{8,100}$/.test(v);
async function rows(io: ReadIO) {
  const raw = await io.get('platform-requests', '/requests');
  if (!Array.isArray(raw) || raw.length > 20000)
    throw Error('requests_unavailable');
  return raw.map(rec).filter(r => int(r.id) && states.has(String(r.state)));
}
function entry(r: Obj) {
  const state = String(r.state);
  const hasWorkflow = typeof r.workflowName === 'string' && !!r.workflowName;
  let recovery: string | undefined;
  if (state === 'FAILED')
    recovery = hasWorkflow ? 'inspect_workflow' : 'inspect_submission';
  else if (state === 'AWAITING_INPUT') recovery = 'inspect_gate';
  return {
    id: Number(r.id),
    state,
    createdAt: date(r.createdAt),
    updatedAt: date(r.updatedAt),
    hasWorkflow,
    recovery,
  };
}
export async function overview(io: ReadIO, now = Date.now()) {
  const [data, admin, maintenance] = await Promise.all([
    rows(io),
    io.isAdmin().catch(() => false),
    io
      .get('platform-requests', '/maintenance')
      .then(v => (typeof rec(v).enabled === 'boolean' ? rec(v).enabled : null))
      .catch(() => null),
  ]);
  const counts: Record<string, number> = {};
  let aged = 0;
  for (const r of data) {
    const state = String(r.state);
    counts[state] = (counts[state] ?? 0) + 1;
    if (
      state === 'PENDING_APPROVAL' &&
      date(r.createdAt) &&
      now - Date.parse(String(r.createdAt)) >= 7 * 86400000
    )
      aged++;
  }
  const recent = data
    .slice()
    .sort((a, b) =>
      String(b.updatedAt ?? b.createdAt ?? '').localeCompare(
        String(a.updatedAt ?? a.createdAt ?? ''),
      ),
    )
    .slice(0, 8)
    .map(entry);
  const approvals = data
    .flatMap(r =>
      arr(r.approvals)
        .map(rec)
        .filter(a =>
          [
            'APPROVE',
            'REJECT',
            'APPROVED',
            'REJECTED',
            'approve',
            'reject',
            'approved',
            'rejected',
          ].includes(String(a.decision)),
        )
        .map(a => ({
          id: Number(r.id),
          decision: String(a.decision),
          at: date(a.createdAt ?? a.decidedAt ?? a.at ?? a.timestamp),
          actor: safe(a.approver ?? a.approverRef ?? a.userRef),
        })),
    )
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
    .slice(0, 12);
  return {
    checkedAt: new Date(now).toISOString(),
    scope: admin ? 'admin' : 'visible',
    total: data.length,
    counts,
    agedPending: aged,
    maintenance,
    recent,
    approvals,
  };
}
export async function track(io: ReadIO, input: unknown) {
  const body = rec(input);
  const ids = body.ids ?? [];
  const taskId = body.taskId;
  if (
    Object.keys(body).some(k => !['ids', 'taskId'].includes(k)) ||
    !Array.isArray(ids) ||
    ids.length > 10 ||
    !ids.every(int) ||
    (taskId !== undefined && !taskValid(taskId)) ||
    (!ids.length && !taskId)
  )
    throw Error('invalid_tracking');
  const data = await rows(io);
  const selected = data.filter(
    r =>
      ids.includes(Number(r.id)) ||
      (taskId !== undefined && r.scaffolderTaskId === taskId),
  );
  return {
    checkedAt: new Date().toISOString(),
    items: selected.slice(0, 20).map(entry),
    taskMatched:
      taskId !== undefined && selected.some(r => r.scaffolderTaskId === taskId),
    truncated: selected.length > 20,
  };
}
export async function simulate(io: ReadIO, input: unknown) {
  const b = rec(input);
  if (
    Object.keys(b).some(
      k => !['project', 'location', 'metric', 'value'].includes(k),
    ) ||
    typeof b.project !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{0,89}$/i.test(b.project) ||
    b.project.includes('..') ||
    typeof b.location !== 'string' ||
    b.location.length > 400 ||
    !b.location.trim() ||
    !['cpuCores', 'memoryGib', 'storageGib'].includes(String(b.metric)) ||
    typeof b.value !== 'number' ||
    !Number.isSafeInteger(b.value) ||
    b.value < 0 ||
    b.value > 2147483647
  )
    throw Error('invalid_simulation');
  const raw = rec(
    await io.get('config', `/quotas?project=${encodeURIComponent(b.project)}`),
  );
  if (raw.project !== b.project || !Array.isArray(raw.quotas))
    throw Error('quota_unavailable');
  const matches = raw.quotas
    .map(rec)
    .filter(r => r.location === b.location || r.label === b.location);
  if (matches.length !== 1) throw Error('select_location');
  const r = matches[0];
  const key = String(b.metric);
  const before = rec(r.limits)[key];
  const u = rec(r.used)[key];
  if (typeof before !== 'number' || !Number.isFinite(before))
    throw Error('quota_unavailable');
  const used = typeof u === 'number' && Number.isFinite(u) && u >= 0 ? u : null;
  return {
    before,
    after: b.value,
    used,
    headroom: used === null ? null : b.value - used,
    utilization:
      used === null || b.value === 0
        ? null
        : Math.round((used / b.value) * 1000) / 10,
    stale: r.usageStale !== false,
    belowRecordedUsage: used !== null && b.value < used,
  };
}
export async function decisionHistory(
  io: ReadIO,
  scope: 'visible' | 'admin',
  requestId?: number,
) {
  if (
    (scope !== 'visible' && scope !== 'admin') ||
    (requestId !== undefined && !int(requestId))
  )
    throw Error('invalid_history');
  if (scope === 'admin' && !(await io.isAdmin())) throw Error('admin_required');
  const data = await rows(io);
  const selected =
    requestId === undefined ? data : data.filter(r => r.id === requestId);
  if (requestId !== undefined && !selected.length)
    throw Error('request_not_visible');
  const decisions = selected
    .flatMap(r =>
      arr(r.approvals)
        .map(rec)
        .filter(a =>
          [
            'APPROVE',
            'REJECT',
            'APPROVED',
            'REJECTED',
            'approve',
            'reject',
            'approved',
            'rejected',
          ].includes(String(a.decision)),
        )
        .map(a => ({
          id: Number(r.id),
          decision: String(a.decision).toUpperCase().startsWith('APPROV')
            ? 'approved'
            : 'rejected',
          at: date(a.createdAt ?? a.decidedAt ?? a.at ?? a.timestamp),
          actor: safe(a.approver ?? a.approverRef ?? a.userRef),
        })),
    )
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  return { scope, total: decisions.length, items: decisions.slice(0, 12) };
}
