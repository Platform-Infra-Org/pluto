/** Local, authorized request metadata and card presentation. No remote provider calls. */
import type { Language } from './fields/types';

const safeText = (s: unknown, n = 90): string =>
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose
  typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, n) : '';
/** Request states are records: shown by their own names in every language. */
const STATES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
  'SUCCEEDED',
  'FAILED',
  'REJECTED',
  'EXPIRED',
];
export const say = (language: Language, en: string, he: string) =>
  language === 'he' ? he : en;
const categories = [
  'TIMEOUT',
  'PERMISSION',
  'CONNECTIVITY',
  'CAPACITY',
  'VALIDATION',
  'NOT_FOUND',
  'UNKNOWN',
];
const rec = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
export type RequestMeta = {
  createdAt?: string;
  updatedAt?: string;
  ownerGroup?: string;
  workflowPhase?: string;
  hasWorkflow?: boolean;
  internalAction?: boolean;
  approvalScope?: string;
  approval?: {
    mode: string;
    granted: number;
    required: number;
    remaining: number;
    rejected: boolean;
  };
  gates?: {
    count: number;
    steps: {
      index?: number;
      name?: string;
      group?: string;
      scope: string;
      requiredInputs?: number;
    }[];
  };
};
export type RequestRow = {
  id: number;
  state: string;
  resource: string;
} & RequestMeta;
export type RequestPage = {
  matched?: number;
  countExact?: boolean;
  counts?: Record<string, number>;
  scope?: 'mine' | 'actionable' | 'visible' | 'admin';
  offset?: number;
  nextOffset?: number | null;
  dateFilter?: string;
};
const count = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined;
export function requestMetadata(r: Record<string, unknown>): RequestMeta {
  const a = rec(r.approval);
  const g = rec(r.gates);
  const granted = count(a.granted);
  const required = count(a.required);
  const remaining = count(a.remaining);
  const gateCount = count(g.count);
  const group = (v: unknown) =>
    typeof v === 'string' &&
    /^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(v) &&
    v.length <= 190
      ? v
      : undefined;
  const date = (v: unknown) =>
    typeof v === 'string' &&
    v.length <= 35 &&
    /^\d{4}-\d{2}-\d{2}T/.test(v) &&
    Number.isFinite(Date.parse(v))
      ? v
      : undefined;
  return {
    createdAt: date(r.createdAt),
    updatedAt: date(r.updatedAt),
    ownerGroup: group(r.ownerGroup),
    workflowPhase:
      typeof r.workflowPhase === 'string' &&
      /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(r.workflowPhase)
        ? r.workflowPhase
        : undefined,
    hasWorkflow: typeof r.hasWorkflow === 'boolean' ? r.hasWorkflow : undefined,
    internalAction:
      typeof r.internalAction === 'boolean' ? r.internalAction : undefined,
    approvalScope: [
      'admin_only',
      'parent_cleanup',
      'owner_group_or_admin',
    ].includes(String(r.approvalScope))
      ? String(r.approvalScope)
      : undefined,
    approval:
      granted !== undefined &&
      required !== undefined &&
      required > 0 &&
      remaining !== undefined &&
      remaining === Math.max(0, required - granted) &&
      ['SINGLE', 'N_OF_M'].includes(String(a.mode))
        ? {
            mode: String(a.mode),
            granted,
            required,
            remaining,
            rejected: a.rejected === true,
          }
        : undefined,
    gates:
      gateCount !== undefined
        ? {
            count: gateCount,
            steps: arr(g.steps)
              .slice(0, 20)
              .map(rec)
              .filter(x =>
                ['step_group', 'owner_group', 'admin_only'].includes(
                  String(x.scope),
                ),
              )
              .map(x => ({
                index: count(x.index),
                name: safeText(x.name, 100) || undefined,
                group: group(x.group),
                scope: String(x.scope),
                requiredInputs: count(x.requiredInputs),
              })),
          }
        : undefined,
  };
}
/** Whose requests a list read covers. */
export function requestScope(tool: string, scope: unknown) {
  if (tool === 'list_actionable_requests') return 'actionable';
  if (tool !== 'list_visible_requests') return 'mine';
  return scope === 'admin' ? 'admin' : 'visible';
}
const day = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
/** The time filter a request list used, in words. */
function dateFilterText(f: Record<string, unknown>, language: Language) {
  if (count(f.olderThanHours))
    return say(
      language,
      `Request age: at least ${f.olderThanHours} hours`,
      `גיל בקשה: לפחות ${f.olderThanHours} שעות`,
    );
  if (count(f.lastDays))
    return say(
      language,
      `Last ${f.lastDays} days (UTC)`,
      `אחרונים: ${f.lastDays} ימים (UTC)`,
    );
  if (day(f.from) || day(f.to))
    return `${day(f.from) ?? '…'} — ${day(f.to) ?? '…'} (UTC)`;
  return undefined;
}
export function requestPage(
  payload: Record<string, unknown>,
  /** For `dateFilter`; the model's own summary reads it in English. */
  language: Language = 'en',
): RequestPage {
  const raw = rec(payload.counts);
  const counts: Record<string, number> = {};
  for (const state of STATES) {
    const n = count(raw[state]);
    if (n !== undefined) counts[state] = n;
  }
  const matched = count(payload.matched);
  const f = rec(payload.filter);
  return {
    matched,
    countExact: payload.countExact === true,
    counts:
      Object.keys(counts).length === 8 &&
      Object.values(counts).reduce((a, b) => a + b, 0) === matched
        ? counts
        : undefined,
    scope:
      (['actionable', 'visible', 'admin'] as const).find(
        s => s === payload.scope,
      ) ?? 'mine',
    offset: count(payload.offset),
    nextOffset: payload.nextOffset === null ? null : count(payload.nextOffset),
    dateFilter: dateFilterText(f, language),
  };
}
export type AdminOverview = {
  kind: 'admin-overview';
  source: 'Pluto';
  matched?: number;
  countExact: boolean;
  counts: Record<string, number>;
  maintenance: boolean;
  cleanup: {
    enabled: boolean;
    counts: Record<string, number>;
    countExact: boolean;
    lastSync?: string;
    syncError: boolean;
  };
};
export type OperatorReport = {
  kind: 'operator-report';
  title: string;
  source: 'Pluto' | 'Catalog';
  metrics: { label: string; value: string }[];
  rows: { label: string; details: string[] }[];
  note: string;
  href: '/quota' | '/catalog' | '/admin' | '/requests';
  more: boolean;
};
export type PlatformCard =
  | OperatorReport
  | AdminOverview
  | {
      kind: 'diagnosis';
      requestId: number;
      state: string;
      resource: string;
      category: string;
      status: string;
      nextSteps: string[];
      confidence: 'high' | 'medium' | 'low';
      evidence: { source: string; kind: string; value: string }[];
      limits: string[];
      sources: { pluto: string; argo: string; scaffolder: string };
    }
  | ({
      kind: 'request';
      requestId: number;
      state: string;
      resource: string;
      category?: string;
      source: 'Pluto';
    } & RequestMeta)
  | ({
      kind: 'request-list';
      items: RequestRow[];
      source: 'Pluto';
    } & RequestPage)
  | {
      kind: 'resource-list';
      items: {
        ref: string;
        type: string;
        owner?: string;
        linkedRequests?: { id: number; createdAt?: string }[];
        linkageAvailable?: boolean;
      }[];
      source: 'Catalog';
    };
const stateSafe = (v: unknown): string =>
  STATES.includes(String(v)) ? String(v) : 'UNKNOWN';
const categorySafe = (v: unknown): string =>
  categories.includes(String(v)) ? String(v) : 'UNKNOWN';
const requestResource = (value: Record<string, unknown>) =>
  [safeText(value.resourceType, 50), safeText(value.resourceName, 70)]
    .filter(Boolean)
    .join('/') || '—';
const suggestedSteps: Record<string, [en: string, he: string][]> = {
  TIMEOUT: [
    ['Check the process time limit.', 'בדוק את מגבלת הזמן של התהליך.'],
    [
      'Ask the platform team whether another attempt is allowed.',
      'בקש מצוות הפלטפורמה לבדוק אם מותר לבצע ניסיון נוסף.',
    ],
  ],
  PERMISSION: [
    [
      'Check which identity needs the permissions.',
      'בדוק לאיזו זהות נדרשות הרשאות.',
    ],
    [
      'Ask the resource owner for permissions through the approved route.',
      'פנה לבעל המשאב לקבלת הרשאות בדרך המאושרת.',
    ],
  ],
  CONNECTIVITY: [
    [
      'Check the availability and certificates of the infrastructure service.',
      'בדוק זמינות ותעודות של שירות התשתית.',
    ],
    [
      'Ask the platform team to check connectivity.',
      'בקש בדיקת תקשורת מצוות הפלטפורמה.',
    ],
  ],
  CAPACITY: [
    [
      'Check quota limits and available resources.',
      'בדוק מגבלות Quota ומשאבים זמינים.',
    ],
    [
      'Check with the environment owner whether the quota should be raised.',
      'בדוק מול בעל הסביבה האם צריך להגדיל מכסה.',
    ],
  ],
  VALIDATION: [
    [
      'Check the template fields and required conditions.',
      'בדוק את שדות ה־Template והתנאים הנדרשים.',
    ],
    [
      'Fix the data in the regular form before trying again.',
      'תקן נתונים דרך הטופס הרגיל לפני ניסיון חוזר.',
    ],
  ],
  NOT_FOUND: [
    [
      'Check that the referenced resource exists.',
      'בדוק אם המשאב שאליו מפנים קיים.',
    ],
    [
      'Verify the namespace and name with the service owner.',
      'אמת Namespace ושם עם בעל השירות.',
    ],
  ],
  UNKNOWN: [
    ['Open the request details in Pluto.', 'פתח את פרטי הבקשה ב־Pluto.'],
    [
      'Ask the platform team to look further into the authorized error data.',
      'בקש מצוות הפלטפורמה בדיקה נוספת של נתוני השגיאה המורשים.',
    ],
  ],
};
const fmt = (language: Language, v: unknown) =>
  typeof v === 'number' && Number.isFinite(v)
    ? String(Math.round(v * 1000) / 1000)
    : say(language, 'unknown', 'לא ידוע');
const named = (v: unknown) => safeText(v, 180) || '—';
const displayRef = (v: unknown) =>
  named(v).replace(/^(group|user):default\//, '');
/** "Visible teams", "Visible members of X" or "Visible users". */
const directoryTitle = (d: Record<string, unknown>, language: Language) => {
  if (d.entityKind === 'group')
    return say(language, 'Visible teams', 'צוותים גלויים');
  if (d.groupRef)
    return (
      say(language, 'Visible members of ', 'חברים גלויים ב־') +
      displayRef(d.groupRef)
    );
  return say(language, 'Visible users', 'משתמשים גלויים');
};
function quotaDetails(
  row: Record<string, unknown>,
  language: Language,
): string[] {
  const modes: Record<string, string> = {
    missing: say(language, 'No usage measurement', 'אין מדידת ניצול'),
    stale: say(language, 'Old usage measurement', 'מדידת ניצול ישנה'),
    unknown: say(language, 'Freshness unknown', 'עדכניות לא ידועה'),
    not_flagged_stale: say(
      language,
      'Measurement not flagged as old',
      'המדידה לא סומנה כישנה',
    ),
  };
  const out = [modes[String(row.freshness)] ?? modes.unknown];
  const date = requestMetadata({ createdAt: row.syncedAt }).createdAt;
  if (date)
    out.push(
      say(language, 'Synced: ', 'סנכרון: ') +
        date.replace('T', ' ').replace('Z', ' UTC'),
    );
  if (row.orphanLocation === true)
    out.push(
      say(
        language,
        'The location is no longer configured',
        'המיקום אינו מוגדר עוד',
      ),
    );
  for (const [k, label, unit] of [
    ['cpuCores', 'CPU', 'cores'],
    ['memoryGib', 'Memory', 'GiB'],
    ['storageGib', 'Storage', 'GiB'],
  ]) {
    const m = rec(rec(row.dimensions)[k]);
    const status = (
      {
        over: say(language, 'over quota', 'חריגה מהמכסה'),
        full: say(language, 'quota full', 'מכסה מלאה'),
        near: say(language, 'near quota', 'קרוב למכסה'),
        zero: say(language, 'zero quota', 'מכסה אפס'),
      } as Record<string, string>
    )[String(m.status)];
    out.push(
      `${label}: ${fmt(language, m.used)} / ${fmt(language, m.limit)} ${unit}${
        typeof m.percent === 'number' ? ` · ${fmt(language, m.percent)}%` : ''
      }${status ? ` · ${status}` : ''}${
        typeof m.remaining === 'number'
          ? say(language, ' · calculated remaining ', ' · יתרה מחושבת ') +
            fmt(language, m.remaining)
          : ''
      }`,
    );
  }
  return out;
}
function operatorCard(
  name: string,
  d: Record<string, unknown>,
  language: Language,
): OperatorReport | undefined {
  const metric = (label: string, value: unknown) => ({
    label,
    value: fmt(language, value),
  });
  const exact = d.countExact === true;
  const more = typeof d.nextOffset === 'number';
  const base = {
    kind: 'operator-report' as const,
    source: 'Pluto' as const,
    more,
  };
  if (name === 'list_quota_projects' && d.kind === 'projects')
    return {
      ...base,
      title: say(
        language,
        'Projects with quota access',
        'פרויקטים עם גישה למכסות',
      ),
      metrics: [
        metric(
          exact
            ? say(language, 'Projects', 'פרויקטים')
            : say(language, 'Projects (partial)', 'פרויקטים (נתון חלקי)'),
          d.matched,
        ),
      ],
      rows: arr(d.items)
        .slice(0, 25)
        .map(rec)
        .map(r => ({ label: named(r.project), details: [] })),
      note: say(
        language,
        'According to your permission in the quota screen.',
        'לפי הרשאת המשתמש בממשק המכסות.',
      ),
      href: '/quota',
    };
  if (name === 'get_quota_summary' && d.kind === 'quota') {
    const sum = rec(d.summary);
    return {
      ...base,
      title:
        d.scope === 'admin'
          ? say(
              language,
              'Platform quotas – stored records',
              'מכסות הפלטפורמה – רשומות שמורות',
            )
          : say(language, 'Quotas: ', 'מכסות ') + named(d.project),
      metrics: [
        metric(
          exact
            ? say(language, 'Records', 'רשומות')
            : say(language, 'Records (partial)', 'רשומות (חלקי)'),
          d.matched,
        ),
        metric(
          say(language, 'Near or over quota', 'קרובות למכסה או מעבר לה'),
          sum.nearOrFull,
        ),
        metric(say(language, 'Missing usage', 'חסר ניצול'), sum.missing),
      ],
      rows: arr(d.items)
        .slice(0, 25)
        .map(rec)
        .map(r => ({
          label: `${named(r.project)} · ${named(r.label)}`,
          details: quotaDetails(r, language),
        })),
      note:
        d.scope === 'admin'
          ? say(
              language,
              'Stored records only; the global view does not know how fresh usage is. Not physical capacity.',
              'רשומות שמורות בלבד; עדכניות הניצול אינה ידועה במסך הגלובלי. לא קיבולת פיזית.',
            )
          : say(
              language,
              'Usage is the last stored measurement, not live data. Near quota: 80% and above. A missing value is not zero.',
              'הניצול לפי המדידה האחרונה שנשמרה; אינו נתון חי. קרוב למכסה: 80% ומעלה. ערך חסר אינו אפס.',
            ),
      href: '/quota',
    };
  }
  if (name === 'list_catalog_identities' && d.kind === 'directory')
    return {
      ...base,
      source: 'Catalog',
      title: directoryTitle(d, language),
      metrics: [
        metric(
          exact
            ? say(language, 'Found', 'נמצאו')
            : say(language, 'Found (partial)', 'נמצאו (חלקי)'),
          d.matched,
        ),
      ],
      rows: arr(d.items)
        .slice(0, 25)
        .map(rec)
        .map(r => ({
          label: named(r.title),
          details: r.title !== r.name ? [named(r.name)] : [],
        })),
      note: say(
        language,
        'Only entities you can see; membership follows the catalog memberOf relation.',
        'רק ישויות הנראות למשתמש; חברות לפי קשר memberOf בקטלוג.',
      ),
      href: '/catalog',
    };
  if (name === 'get_my_access' && d.kind === 'access')
    return {
      ...base,
      title: say(language, 'My access', 'הגישה שלי'),
      metrics: [
        {
          label: say(language, 'Access to admin data', 'גישה לנתוני אדמין'),
          value:
            {
              yes: say(language, 'Verified', 'מאומתת'),
              no: say(language, 'Denied', 'נדחתה'),
            }[String(d.admin)] ?? say(language, 'Unknown', 'לא ידוע'),
        },
      ],
      rows: [
        {
          label: say(language, 'User', 'משתמש'),
          details: [displayRef(d.userRef)],
        },
        {
          label:
            d.groupsExact === true
              ? say(language, 'Owner groups', 'קבוצות בעלות')
              : say(language, 'Owner groups (partial)', 'קבוצות בעלות (חלקי)'),
          details: arr(d.groups).slice(0, 100).map(displayRef),
        },
      ],
      note: say(
        language,
        'Based on your identity and Pluto’s access check; not a full list of permissions.',
        'הנתונים מבוססים על הזהות ונקודת הבדיקה של Pluto; אינם רשימת הרשאות מלאה.',
      ),
      href: '/catalog',
    };
  if (name === 'get_team_overview' && d.kind === 'team') {
    const label = (value: unknown) =>
      value
        ? fmt(language, rec(value).matched) +
          (rec(value).countExact === true
            ? ''
            : say(language, ' (partial)', ' (חלקי)'))
        : say(language, 'Unavailable', 'לא זמין');
    const r = rec(d.requests);
    const q = rec(d.quota);
    const rows = [
      {
        label: say(language, 'Team requests', 'בקשות צוות'),
        details: d.requests
          ? STATES.map(k => `${k}: ${fmt(language, rec(r.counts)[k])}`)
          : [say(language, 'Unavailable', 'לא זמין')],
      },
      ...(d.quota === undefined
        ? []
        : [
            {
              label: say(language, 'Quotas', 'מכסות'),
              details: d.quota
                ? [
                    say(language, 'Records: ', 'רשומות: ') +
                      fmt(language, q.matched),
                    say(
                      language,
                      'Near or over quota: ',
                      'קרובות למכסה או מעבר לה: ',
                    ) + fmt(language, rec(q.summary).nearOrFull),
                    say(language, 'Missing measurements: ', 'מדידות חסרות: ') +
                      fmt(language, rec(q.summary).missing),
                  ]
                : [say(language, 'Unavailable', 'לא זמין')],
            },
          ]),
    ];
    return {
      ...base,
      title:
        say(language, 'Team overview: ', 'סקירת צוות ') +
        displayRef(rec(d.group).ref),
      metrics: [
        {
          label: say(language, 'Visible members', 'חברים גלויים'),
          value: label(d.members),
        },
        {
          label: say(language, 'Visible resources', 'משאבים גלויים'),
          value: label(d.resources),
        },
        {
          label:
            d.scope === 'admin' && d.requests
              ? say(language, 'Requests (admin)', 'בקשות (אדמין)')
              : say(language, 'Visible requests', 'בקשות גלויות'),
          value: label(d.requests),
        },
      ],
      rows,
      note:
        say(
          language,
          'Each source is checked separately; missing data is not zero.',
          'כל מקור נבדק בנפרד; היעדר נתון אינו אפס.',
        ) +
        (d.quota === undefined
          ? ''
          : say(
              language,
              ' Quotas are not a live measurement. Ask for quota details separately.',
              ' מכסות אינן מדידה חיה. אפשר לבקש פירוט מכסות בנפרד.',
            )),
      href: '/catalog',
    };
  }
  return undefined;
}
function present(
  name: string,
  payload: Record<string, unknown>,
  language: Language,
): PlatformCard | undefined {
  const operator = operatorCard(name, payload, language);
  if (operator) return operator;
  if (name === 'get_admin_overview') {
    if (payload.scope !== 'admin' || typeof payload.maintenance !== 'boolean')
      return undefined;
    const r = rec(payload.requests);
    const c = rec(payload.cleanup);
    if (typeof c.enabled !== 'boolean') return undefined;
    const checked = (value: unknown, keys: string[]) =>
      Object.fromEntries(
        keys.flatMap(k => {
          const n = count(rec(value)[k]);
          return n === undefined ? [] : [[k, n]];
        }),
      );
    const counts = checked(r.counts, STATES);
    const cleanupCounts = checked(c.counts, ['pending', 'tracked', 'blocked']);
    const matched = count(r.matched);
    return {
      kind: 'admin-overview',
      source: 'Pluto',
      matched,
      countExact:
        r.countExact === true &&
        Object.keys(counts).length === 8 &&
        Object.values(counts).reduce((a, b) => a + b, 0) === matched,
      counts,
      maintenance: payload.maintenance,
      cleanup: {
        enabled: c.enabled,
        counts: cleanupCounts,
        countExact:
          c.countExact === true && Object.keys(cleanupCounts).length === 3,
        lastSync: requestMetadata({ createdAt: c.lastSync }).createdAt,
        syncError: c.syncError === true,
      },
    };
  }
  if (name === 'diagnose_failed_request') {
    const r = rec(payload.request);
    const d = rec(payload.diagnosis);
    const src = rec(payload.sources);
    if (!Number.isSafeInteger(r.id)) return undefined;
    return {
      kind: 'diagnosis',
      requestId: Number(r.id),
      state: stateSafe(r.state),
      resource: requestResource(r),
      category: categorySafe(d.category),
      status: safeText(d.status, 30),
      nextSteps:
        d.status === 'NOT_FAILED'
          ? []
          : suggestedSteps[categorySafe(d.category)].map(([en, he]) =>
              say(language, en, he),
            ),
      confidence: ['high', 'medium', 'low'].includes(String(d.confidence))
        ? (d.confidence as 'high' | 'medium' | 'low')
        : 'low',
      evidence: arr(payload.evidence)
        .slice(0, 8)
        .map(rec)
        .map(v => ({
          source: safeText(v.source, 35),
          kind: safeText(v.kind, 40),
          value: safeText(v.value, 80),
        })),
      limits: arr(payload.limitations)
        .slice(0, 5)
        .map(v => safeText(v, 180)),
      sources: {
        pluto: safeText(src.pluto, 24),
        argo: safeText(src.argo, 24),
        scaffolder: safeText(src.scaffolder, 24),
      },
    };
  }
  if (
    name === 'get_my_request_status' ||
    name === 'get_visible_request_status'
  ) {
    const r = rec(payload.request);
    if (!Number.isSafeInteger(r.id)) return undefined;
    return {
      kind: 'request',
      requestId: Number(r.id),
      state: stateSafe(r.state),
      resource: requestResource(r),
      category: categorySafe(r.failureCategory),
      source: 'Pluto',
      ...requestMetadata(r),
    };
  }
  if (
    name === 'list_my_requests' ||
    name === 'list_actionable_requests' ||
    name === 'list_visible_requests'
  )
    return {
      kind: 'request-list',
      items: arr(payload.requests)
        .slice(0, 25)
        .map(rec)
        .filter(r => Number.isSafeInteger(r.id))
        .map(r => ({
          id: Number(r.id),
          state: stateSafe(r.state),
          resource: requestResource(r),
          ...requestMetadata(r),
        })),
      source: 'Pluto',
      ...requestPage(payload, language),
      scope: requestScope(name, payload.scope),
    };
  if (name === 'get_resource_summary') {
    const r = rec(payload.resource);
    const ref = safeText(r.ref, 190);
    return /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref)
      ? {
          kind: 'resource-list',
          items: [
            {
              ref,
              type: safeText(r.type, 80),
              owner: safeText(r.owner, 140) || undefined,
              linkageAvailable: payload.linkageAvailable === true,
              linkedRequests: arr(payload.linkedRequests)
                .map(rec)
                .filter(
                  x =>
                    Number.isSafeInteger(x.id) &&
                    Number(x.id) > 0 &&
                    x.state === 'SUCCEEDED',
                )
                .slice(0, 10)
                .map(x => ({
                  id: Number(x.id),
                  createdAt: requestMetadata(x).createdAt,
                })),
            },
          ],
          source: 'Catalog',
        }
      : undefined;
  }
  if (name === 'list_visible_resources' || name === 'list_my_resources')
    return {
      kind: 'resource-list',
      items: arr(payload.resources)
        .slice(0, 25)
        .map(rec)
        .map(r => ({
          ref: safeText(r.ref, 190),
          type: safeText(r.type, 80),
          owner: safeText(r.owner, 140) || undefined,
        }))
        .filter(r => /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(r.ref)),
      source: 'Catalog',
    };
  return undefined;
}
export { present as presentSelfServiceView };
