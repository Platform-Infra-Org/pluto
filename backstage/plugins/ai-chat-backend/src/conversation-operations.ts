import type { ActionIO } from './action-intelligence';
import type { Language } from './fields/types';
import { type OperatorReport, say } from './request-intelligence';
import { decisionHistory, simulate } from './operations';
export type OperationalReadIO = Pick<ActionIO, 'get' | 'isAdmin'>;
type Obj = Record<string, unknown>;
const args = (properties: Obj, required: string[]) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
export const historyTool = 'read_approval_history',
  simulationTool = 'simulate_quota_change';
export const conversationalOperations = [
  {
    type: 'function',
    function: {
      name: historyTool,
      description:
        'Read stored approval and rejection decisions of requests authorized for this user. For a specific request use a verified R alias or USER_REQUEST_n, never a literal ID. Scope admin only when the user explicitly requests an admin/global view or continues an admin discussion. Shows up to 12 latest recorded decisions, not an AI activity audit. Visible is the entire user-authorized collection, not necessarily requests personally submitted by this user. For a personal history read list_my_requests first and then select a specific request.',
      parameters: args(
        {
          scope: { type: 'string', enum: ['visible', 'admin'] },
          requestRef: { type: 'string' },
        },
        [],
      ),
    },
  },
  {
    type: 'function',
    function: {
      name: simulationTool,
      description:
        'Read-only estimate of hypothetical quota change. First use get_quota_summary to discover a project and its locations; use project alias or exact project name, exact location from the user or fresh locationIndex. Value is the NEW limit in cores / GiB. Never changes quota. If a percent decrease is requested, derive the proposed value from the fresh limit or ask for an exact value.',
      parameters: args(
        {
          project: { type: 'string' },
          location: { type: 'string' },
          locationIndex: { type: 'integer', minimum: 1, maximum: 25 },
          metric: {
            type: 'string',
            enum: ['cpuCores', 'memoryGib', 'storageGib'],
          },
          value: { type: 'integer', minimum: 0, maximum: 2147483647 },
        },
        ['project', 'metric', 'value'],
      ),
    },
  },
];
export async function historyReport(
  io: OperationalReadIO,
  scope: 'visible' | 'admin',
  id: number | undefined,
  language: Language,
): Promise<{ summary: Obj; card: OperatorReport }> {
  const data = await decisionHistory(io, scope, id);
  const card: OperatorReport = {
    kind: 'operator-report',
    source: 'Pluto',
    title:
      id === undefined
        ? say(
            language,
            'Approval and rejection decisions',
            'החלטות אישור ודחייה',
          )
        : say(language, 'Decisions on request #', 'החלטות בבקשה #') + id,
    metrics: [
      {
        label: say(language, 'Stored decisions', 'החלטות שמורות'),
        value: String(data.total),
      },
    ],
    rows: data.items.map(x => ({
      label:
        '#' +
        x.id +
        ' · ' +
        (x.decision === 'approved'
          ? say(language, 'approved', 'אישור')
          : say(language, 'rejected', 'דחייה')),
      details: [
        ...(x.actor ? [x.actor] : []),
        ...(x.at ? [x.at.replace('T', ' ').slice(0, 16) + ' UTC'] : []),
      ],
    })),
    note: say(
      language,
      'Decisions stored in Pluto, limited to what you may see.',
      'החלטות שנשמרו ב־Pluto בהתאם להרשאות המשתמש.',
    ),
    href: '/requests',
    more: data.total > data.items.length,
  };
  // Actor names, numeric IDs and timestamps stay in the local card.
  return {
    summary: {
      kind: 'approval_history',
      scope,
      total: data.total,
      shown: data.items.length,
      approvedShown: data.items.filter(x => x.decision === 'approved').length,
      rejectedShown: data.items.filter(x => x.decision === 'rejected').length,
      presentation: 'local card',
    },
    card,
  };
}
export async function simulationReport(
  io: OperationalReadIO,
  input: Obj,
  language: Language,
): Promise<{ summary: Obj; card: OperatorReport }> {
  const data = await simulate(io, input);
  const unit = input.metric === 'cpuCores' ? 'cores' : 'GiB',
    format = (n: number | null) =>
      n === null ? say(language, 'unknown', 'לא ידוע') : String(n) + ' ' + unit;
  const metric =
    input.metric === 'cpuCores'
      ? 'CPU'
      : input.metric === 'memoryGib'
      ? 'Memory'
      : 'Storage';
  const card: OperatorReport = {
    kind: 'operator-report',
    source: 'Pluto',
    title: say(language, 'Quota simulation · ', 'סימולציית מכסה · ') + metric,
    metrics: [
      {
        label: say(language, 'Current quota', 'מכסה קיימת'),
        value: format(data.before),
      },
      {
        label: say(language, 'Proposed quota', 'מכסה מוצעת'),
        value: format(data.after),
      },
      {
        label: say(language, 'Estimated headroom', 'יתרה משוערת'),
        value: format(data.headroom),
      },
    ],
    rows: [
      {
        label: String(input.project) + ' · ' + String(input.location),
        details: [
          say(language, 'Recorded usage: ', 'ניצול שמור: ') + format(data.used),
          say(
            language,
            'Utilization after the change: ',
            'ניצול יחסי לאחר שינוי: ',
          ) +
            (data.utilization === null
              ? say(language, 'unknown', 'לא ידוע')
              : data.utilization + '%'),
          ...(data.belowRecordedUsage
            ? [
                say(
                  language,
                  'The proposed quota is below recorded usage.',
                  'המכסה המוצעת נמוכה מהניצול השמור.',
                ),
              ]
            : []),
          ...(data.stale
            ? [
                say(
                  language,
                  'Usage data is old or has no freshness information.',
                  'נתוני ניצול ישנים או ללא מידע רעננות.',
                ),
              ]
            : []),
        ],
      },
    ],
    note: say(
      language,
      'An estimate from stored quota data. Nothing was changed.',
      'הערכה על סמך נתוני המכסה השמורים. לא בוצע שינוי.',
    ),
    href: '/quota',
    more: false,
  };
  return {
    summary: {
      kind: 'quota_simulation',
      scope: 'visible',
      metric: input.metric,
      ...data,
      changed: false,
      presentation: 'local card',
    },
    card,
  };
}
