/**
 * Private self-service route: user-specific data never goes to the configured
 * public LLM. Intent recognition is intentionally narrow and deterministic;
 * unrecognized messages continue to the existing AI drafting flow.
 * All data comes from a user-authenticated, read-only MCP tool call.
 */
import type { McpClient } from './agent';

type Routed = { name: string; args: Record<string, unknown> };
const safeText = (s: unknown, n = 90): string =>
  typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, n) : '';
const labels: Record<string, string> = {
  PENDING_APPROVAL: 'ממתינה לאישור',
  APPROVED: 'אושרה',
  IN_PROGRESS: 'האוטומציה רצה',
  AWAITING_INPUT: 'ממתינה לקלט נוסף',
  SUCCEEDED: 'הסתיימה בהצלחה',
  FAILED: 'נכשלה',
  REJECTED: 'נדחתה',
  EXPIRED: 'פג תוקף',
};
export const reasons: Record<string, string> = {
  TIMEOUT: 'חריגה מזמן ההמתנה',
  PERMISSION: 'הרשאות',
  CONNECTIVITY: 'תקשורת',
  CAPACITY: 'עומס או מגבלת משאבים',
  VALIDATION: 'נתוני קלט לא תקינים',
  NOT_FOUND: 'רכיב שלא נמצא',
  UNKNOWN: 'סיבה שאינה מסווגת',
};
const rec = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
export function routeSelfServiceIntent(message: string): Routed | null {
  const text = message.trim().toLowerCase();
  if (text.length > 2000) return null;
  const requestId = text.match(
    /(?:בקשה|request)\s*(?:מספר|#|id|number)?\s*[:#-]?\s*(\d{1,10})/i,
  );
  // Diagnosis must precede the generic status route.
  if (
    requestId &&
    /(?:למה|מדוע|סיב[הת]|אבח[נו]|תחק[וו]|תקלה|בעיה|diagnos|root cause|why|reason|cause)/i.test(
      text,
    )
  ) {
    const num = Number(requestId[1]);
    return num > 0 && num < 2147483648
      ? { name: 'diagnose_failed_request', args: { requestId: num } }
      : null;
  }
  if (
    requestId &&
    /(?:מצב|סטטוס|status|הסתיי|הצלח|נכשל|אוטומצ|workflow|למה|פרט)/i.test(text)
  ) {
    const num = Number(requestId[1]);
    return num > 0 && num < 2147483648
      ? { name: 'get_my_request_status', args: { requestId: num } }
      : null;
  }
  if (
    /(?:מה|איזה|אילו|הצג|תראה|show|list)/i.test(text) &&
    /(?:בקשות|requests|לאשר|אישור)/i.test(text) &&
    /(?:לאשר|ממתינ.*אישור|ממתינ.*לקלט|approval|actionable)/i.test(text)
  ) {
    return { name: 'list_actionable_requests', args: { maxResults: 15 } };
  }
  const resourceRef = text.match(/resource:([a-z0-9._-]+)\/([a-z0-9._-]+)/i);
  if (
    resourceRef &&
    /(?:פרטים|מידע|status|summary|details|describe|הסבר|תן|מה)/i.test(text)
  ) {
    return {
      name: 'get_resource_summary',
      args: { resourceRef: `resource:${resourceRef[1]}/${resourceRef[2]}` },
    };
  }
  if (/(?:ריסורס|resource|משאב)/i.test(text)) {
    if (/(?:יצרתי|יצרנו|יצר|שלי|my|created)/i.test(text))
      return { name: 'list_my_resources', args: { maxResults: 20 } };
    if (/(?:אילו|איזה|מה|הצג|תראה|קיימ|show|list)/i.test(text))
      return {
        name: 'list_visible_resources',
        args: { query: '', maxResults: 20 },
      };
  }
  if (
    /(?:בקשה|בקשות|requests|אוטומצ|workflows)/i.test(text) &&
    /(?:שלי|my|מצב|סטטוס|status|הסתיימ|נכשל|איזה|אילו|מה|הצליחה)/i.test(text)
  ) {
    return {
      name: 'list_my_requests',
      args: {
        maxResults: 20,
        ...(/(?:נכשל|failed|failures)/i.test(text) ? { state: 'FAILED' } : {}),
      },
    };
  }
  return null;
}
export function formatSelfServiceReply(
  name: string,
  payload: Record<string, unknown>,
): string {
  const requests = arr(payload.requests).slice(0, 20).map(rec);
  const resources = arr(payload.resources).slice(0, 20).map(rec);
  const request = rec(payload.request);
  const extra =
    payload.truncated === true
      ? '\nהתוצאות הוגבלו. ניתן לצפות בפירוט ב־Pluto.'
      : '';
  if (name === 'diagnose_failed_request') {
    const diagnostic = rec(payload.diagnosis),
      item = rec(payload.request);
    if (!Number.isSafeInteger(item.id))
      return 'לא נמצא אבחון מורשה לבקשה הזאת.';
    if (diagnostic.status === 'NOT_FAILED')
      return `בקשה #${item.id} אינה במצב כישלון כרגע. הסטטוס ב־Pluto: **${
        labels[String(item.state)] || 'לא ידוע'
      }**.`;
    const reason = reasons[String(diagnostic.category)] || reasons.UNKNOWN;
    const sure =
      diagnostic.confidence === 'low'
        ? 'לא אותרה סיבה מאומתת.'
        : 'זו אינדיקציה מהמידע ב־Pluto, לא סיבת שורש שאומתה.';
    return `אבחון בקשה #${item.id}: **${
      labels[String(item.state)] || 'נכשלה'
    }**.\nקטגוריית כשל: **${reason}**.\n${sure}\nמקור: Pluto (מידע ברמת הבקשה); לא נבדקו לוגים ישירים של Argo או Scaffolder.`;
  }
  if (name === 'get_resource_summary') {
    const resource = rec(payload.resource);
    return `משאב ב־Catalog: ${safeText(resource.ref, 180)}\nסוג: ${safeText(
      resource.type,
      80,
    )}\nבעלות: ${safeText(resource.owner, 140)}.`;
  }
  if (name === 'get_my_request_status') {
    if (!Number.isSafeInteger(request.id))
      return 'אין מידע זמין על הבקשה הזאת.';
    const status = labels[String(request.state)] || 'מצב לא ידוע';
    const wf = safeText(request.workflowPhase);
    const failure = reasons[String(request.failureCategory)] || '';
    return `בקשה #${request.id}: **${status}**${
      wf ? `\nמצב Workflow: ${wf}` : ''
    }${
      failure ? `\nסוג הכשל: ${failure}` : ''
    }.\nהמידע מעודכן לפי נתוני Pluto, לא מקריאה ישירה ל־Argo.`;
  }
  if (name === 'list_my_requests' || name === 'list_actionable_requests') {
    if (!requests.length)
      return name === 'list_actionable_requests'
        ? 'אין כרגע בקשות שממתינות לפעולה שלך.'
        : 'לא נמצאו בקשות שלך.';
    return (
      `${
        name === 'list_my_requests'
          ? 'הבקשות האחרונות שלך:'
          : 'בקשות שממתינות לפעולה שלך:'
      }\n` +
      requests
        .map(
          r =>
            `• #${r.id}: ${safeText(r.resourceType, 50)}/${safeText(
              r.resourceName,
              70,
            )} — **${labels[String(r.state)] || 'לא ידוע'}**`,
        )
        .join('\n') +
      extra
    );
  }
  if (name === 'list_my_resources' || name === 'list_visible_resources') {
    if (!resources.length)
      return name === 'list_my_resources'
        ? 'לא נמצאו משאבים קיימים שמקושרים לבקשות CREATE מוצלחות שלך.'
        : 'לא נמצאו משאבים גלויים לך ב־Catalog.';
    const header =
      name === 'list_my_resources'
        ? 'משאבים שקושרו לבקשות יצירה מוצלחות שלך וקיימים ב־Catalog:'
        : 'משאבים שגלויים לך ב־Catalog:';
    return (
      header +
      '\n' +
      resources
        .map(
          r =>
            `• ${safeText(r.ref, 170)}${
              r.type ? ` (${safeText(r.type, 50)})` : ''
            }`,
        )
        .join('\n') +
      (name === 'list_my_resources'
        ? '\nהתאמה לפי שם וסוג אינה הוכחה שהמשאב המקורי לא נוצר מחדש.'
        : '\nמשאב גלוי אינו בהכרח משאב שיצרת.') +
      extra
    );
  }
  return 'המידע התקבל מ־Pluto.';
}
export type PlatformCard =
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
  | {
      kind: 'request';
      requestId: number;
      state: string;
      resource: string;
      category?: string;
      source: 'Pluto';
    }
  | {
      kind: 'request-list';
      items: { id: number; state: string; resource: string }[];
      source: 'Pluto';
    }
  | {
      kind: 'resource-list';
      items: { ref: string; type: string }[];
      source: 'Catalog';
    };
const stateSafe = (v: unknown): string =>
  labels[String(v)] ? String(v) : 'UNKNOWN';
const categorySafe = (v: unknown): string =>
  reasons[String(v)] ? String(v) : 'UNKNOWN';
const requestResource = (value: Record<string, unknown>) =>
  [safeText(value.resourceType, 50), safeText(value.resourceName, 70)]
    .filter(Boolean)
    .join('/') || '—';
const suggestedSteps: Record<string, string[]> = {
  TIMEOUT: [
    'בדוק את מגבלת הזמן של התהליך.',
    'בקש מצוות הפלטפורמה לבדוק אם מותר לבצע ניסיון נוסף.',
  ],
  PERMISSION: [
    'בדוק לאיזו זהות נדרשות הרשאות.',
    'פנה לבעל המשאב לקבלת הרשאות בדרך המאושרת.',
  ],
  CONNECTIVITY: [
    'בדוק זמינות ותעודות של שירות התשתית.',
    'בקש בדיקת תקשורת מצוות הפלטפורמה.',
  ],
  CAPACITY: [
    'בדוק מגבלות Quota ומשאבים זמינים.',
    'בדוק מול בעל הסביבה האם צריך להגדיל מכסה.',
  ],
  VALIDATION: [
    'בדוק את שדות ה־Template והתנאים הנדרשים.',
    'תקן נתונים דרך הטופס הרגיל לפני ניסיון חוזר.',
  ],
  NOT_FOUND: [
    'בדוק אם המשאב שאליו מפנים קיים.',
    'אמת Namespace ושם עם בעל השירות.',
  ],
  UNKNOWN: [
    'פתח את פרטי הבקשה ב־Pluto.',
    'בקש מצוות הפלטפורמה בדיקה נוספת של נתוני השגיאה המורשים.',
  ],
};
function present(
  name: string,
  payload: Record<string, unknown>,
): PlatformCard | undefined {
  if (name === 'diagnose_failed_request') {
    const r = rec(payload.request),
      d = rec(payload.diagnosis),
      src = rec(payload.sources);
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
          : suggestedSteps[categorySafe(d.category)] || suggestedSteps.UNKNOWN,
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
  if (name === 'get_my_request_status') {
    const r = rec(payload.request);
    if (!Number.isSafeInteger(r.id)) return undefined;
    return {
      kind: 'request',
      requestId: Number(r.id),
      state: stateSafe(r.state),
      resource: requestResource(r),
      category: categorySafe(r.failureCategory),
      source: 'Pluto',
    };
  }
  if (name === 'list_my_requests' || name === 'list_actionable_requests')
    return {
      kind: 'request-list',
      items: arr(payload.requests)
        .slice(0, 20)
        .map(rec)
        .filter(r => Number.isSafeInteger(r.id))
        .map(r => ({
          id: Number(r.id),
          state: stateSafe(r.state),
          resource: requestResource(r),
        })),
      source: 'Pluto',
    };
  if (name === 'get_resource_summary') {
    const r = rec(payload.resource),
      ref = safeText(r.ref, 190);
    return /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref)
      ? {
          kind: 'resource-list',
          items: [{ ref, type: safeText(r.type, 80) }],
          source: 'Catalog',
        }
      : undefined;
  }
  if (name === 'list_visible_resources' || name === 'list_my_resources')
    return {
      kind: 'resource-list',
      items: arr(payload.resources)
        .slice(0, 20)
        .map(rec)
        .map(r => ({ ref: safeText(r.ref, 190), type: safeText(r.type, 80) }))
        .filter(r => /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(r.ref)),
      source: 'Catalog',
    };
  return undefined;
}
export async function runSelfServiceQuestion(
  mcp: McpClient,
  message: string,
): Promise<{ reply: string; tool: string; view?: PlatformCard } | null> {
  const routed = routeSelfServiceIntent(message);
  if (!routed) return null;
  const response = await mcp.callTool(routed.name, routed.args);
  return {
    reply: formatSelfServiceReply(routed.name, response),
    tool: routed.name,
    view: present(routed.name, response),
  };
}

// v1.6: read-only presenter reuse for dynamically selected MCP tools.
export { present as presentSelfServiceView };
