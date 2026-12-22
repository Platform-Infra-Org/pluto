/** UI-only schema; server creates values from strictly sanitized MCP output. */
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
    }
  | {
      kind: 'template-list';
      items: { ref: string; title: string; description: string }[];
      source: 'Catalog';
      matched?: number;
      more?: boolean;
    };

const states: Record<string, string> = {
  PENDING_APPROVAL: 'ממתינה לאישור',
  APPROVED: 'אושרה',
  IN_PROGRESS: 'בתהליך',
  AWAITING_INPUT: 'ממתינה לקלט',
  SUCCEEDED: 'הצליחה',
  FAILED: 'נכשלה',
  REJECTED: 'נדחתה',
  EXPIRED: 'פג תוקף',
  UNKNOWN: 'לא ידוע',
};
const categories: Record<string, string> = {
  TIMEOUT: 'חריגה מזמן',
  PERMISSION: 'הרשאות',
  CONNECTIVITY: 'תקשורת',
  CAPACITY: 'מגבלת משאבים',
  VALIDATION: 'אימות נתונים',
  NOT_FOUND: 'משאב חסר',
  UNKNOWN: 'לא סווג',
};
const evidenceLabels: Record<string, string> = {
  request_state: 'מצב בקשה',
  tracked_workflow_phase: 'שלב מתועד',
  sanitized_error_category: 'קטגוריית שגיאה',
  workflow_phase: 'שלב Workflow',
  workflow_state: 'מצב Workflow',
};
function State({ value }: { value: string }) {
  const tone =
    value === 'FAILED' || value === 'REJECTED'
      ? 'is-failed'
      : value === 'SUCCEEDED'
      ? 'is-done'
      : value === 'PENDING_APPROVAL'
      ? 'is-pending'
      : '';
  return (
    <span className={`platform-ai-evidence-status ${tone}`}>
      {states[value] || states.UNKNOWN}
    </span>
  );
}
function CatalogRef({ value }: { value: string }) {
  const matched = /^resource:([a-z0-9._-]+)\/([a-z0-9._-]+)$/i.exec(value);
  if (!matched)
    return (
      <span dir="ltr" className="platform-ai-ltr">
        {value}
      </span>
    );
  return (
    <a
      href={`/catalog/${encodeURIComponent(
        matched[1],
      )}/resource/${encodeURIComponent(matched[2])}`}
      dir="ltr"
      className="platform-ai-ltr"
    >
      {value}
    </a>
  );
}
function Source({ value }: { value: 'Pluto' | 'Catalog' }) {
  return <span className="platform-ai-evidence-source">{value}</span>;
}
/** Read-only, React-escaped presentation based on the backend-verified payload. */
export function PlatformEvidenceCard({ view }: { view: PlatformCard }) {
  if (view.kind === 'diagnosis')
    return (
      <section
        dir="rtl"
        className="platform-ai-evidence"
        aria-label={`אבחון בקשה ${view.requestId}`}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              !
            </span>
            <strong>
              אבחון בקשה <bdi>#{view.requestId}</bdi>
            </strong>
          </div>
          <State value={view.state} />
        </header>
        <p className="platform-ai-evidence-resource" dir="auto">
          {view.resource}
        </p>
        <div className="platform-ai-evidence-result">
          <span>קטגוריית הכשל</span>
          <strong>
            {view.status === 'NOT_FAILED'
              ? 'אין כשל פעיל'
              : categories[view.category] || categories.UNKNOWN}
          </strong>
        </div>
        <p className="platform-ai-evidence-caution">
          {view.category === 'UNKNOWN'
            ? 'לא נמצאה סיבת שורש מוכחת בנתונים הזמינים.'
            : 'סיווג על בסיס נתוני Pluto, לא אבחנה מוכחת של סיבת השורש.'}
        </p>
        {view.nextSteps.length > 0 && (
          <div className="platform-ai-evidence-steps">
            <strong>המשך בדיקה מומלץ</strong>
            <ul>
              {view.nextSteps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <details className="platform-ai-evidence-details">
          <summary>ראיות ומקורות ({view.evidence.length})</summary>
          <ul>
            {view.evidence.map((x, i) => (
              <li key={i}>
                <span>{evidenceLabels[x.kind] || x.kind}</span>
                <strong dir="auto">{x.value}</strong>
                <small>{x.source}</small>
              </li>
            ))}
          </ul>
          <p className="platform-ai-evidence-caution">
            Scaffolder:{' '}
            {view.sources.scaffolder === 'not_checked'
              ? 'לא נבדק'
              : view.sources.scaffolder}{' '}
            · Argo:{' '}
            {view.sources.argo === 'not_checked'
              ? 'לא נבדק'
              : view.sources.argo === 'tracked_via_pluto'
              ? 'מעקב דרך Pluto'
              : view.sources.argo}
          </p>
        </details>
        <footer className="platform-ai-evidence-footer">
          <Source value="Pluto" />
          <span>
            ודאות:{' '}
            {view.confidence === 'low'
              ? 'נמוכה'
              : view.confidence === 'medium'
              ? 'בינונית'
              : 'גבוהה'}
          </span>
        </footer>
      </section>
    );
  if (view.kind === 'request')
    return (
      <section
        dir="rtl"
        className="platform-ai-evidence"
        aria-label={`מצב בקשה ${view.requestId}`}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              #
            </span>
            <strong>
              בקשה <bdi>#{view.requestId}</bdi>
            </strong>
          </div>
          <State value={view.state} />
        </header>
        <p className="platform-ai-evidence-resource" dir="auto">
          {view.resource}
        </p>
        <footer className="platform-ai-evidence-footer">
          <Source value="Pluto" />
        </footer>
      </section>
    );
  if (view.kind === 'request-list') {
    const failed = view.items.filter(x => x.state === 'FAILED').length;
    const pending = view.items.filter(
      x => x.state === 'PENDING_APPROVAL',
    ).length;
    return (
      <section
        dir="rtl"
        className="platform-ai-evidence"
        aria-label="רשימת בקשות"
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              ▤
            </span>
            <strong>הבקשות שלך</strong>
          </div>
          <Source value="Pluto" />
        </header>
        <div className="platform-ai-evidence-metrics">
          <div>
            <strong>{view.items.length}</strong>
            <span>מוצגות</span>
          </div>
          <div>
            <strong>{failed}</strong>
            <span>נכשלו</span>
          </div>
          <div>
            <strong>{pending}</strong>
            <span>ממתינות לאישור</span>
          </div>
        </div>
        <ul className="platform-ai-evidence-items">
          {view.items.map(item => (
            <li key={item.id}>
              <div className="platform-ai-evidence-item-title">
                <bdi className="platform-ai-evidence-request-id">
                  #{item.id}
                </bdi>
                <small dir="auto">{item.resource}</small>
              </div>
              <State value={item.state} />
            </li>
          ))}
        </ul>
        <footer className="platform-ai-evidence-footer">
          <span>המידע לפי הרשאותיך ב־Backstage</span>
        </footer>
      </section>
    );
  }
  if (view.kind === 'template-list')
    return (
      <section
        dir="rtl"
        className="platform-ai-evidence"
        aria-label="תבניות זמינות"
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              ▦
            </span>
            <strong>Templates זמינים ({view.items.length})</strong>
          </div>
          <Source value="Catalog" />
        </header>
        <ul className="platform-ai-evidence-items">
          {view.items.map(item => (
            <li key={item.ref}>
              <div className="platform-ai-evidence-item-title">
                <strong dir="auto">{item.title}</strong>
                <small dir="ltr" className="platform-ai-ltr">
                  {item.ref}
                </small>
                {item.description && (
                  <small dir="auto">{item.description}</small>
                )}
              </div>
            </li>
          ))}
        </ul>
        <footer className="platform-ai-evidence-footer">
          <span>
            תבניות גלויות לפי מדיניות החיפוש. הצגה אינה הרשאת יצירה.
            {view.more
              ? ` מוצגות ${view.items.length} תבניות מתוך ${
                  view.matched ?? view.items.length
                } לפחות.`
              : ''}
          </span>
        </footer>
      </section>
    );
  return (
    <section
      dir="rtl"
      className="platform-ai-evidence"
      aria-label="משאבים גלויים"
    >
      <header className="platform-ai-evidence-top">
        <div className="platform-ai-evidence-heading">
          <span className="platform-ai-evidence-icon" aria-hidden="true">
            ▦
          </span>
          <strong>משאבים ({view.items.length})</strong>
        </div>
        <Source value="Catalog" />
      </header>
      <ul className="platform-ai-evidence-items">
        {view.items.map(item => (
          <li key={item.ref}>
            <CatalogRef value={item.ref} />
            <small className="platform-ai-evidence-resource-type">
              {item.type}
            </small>
          </li>
        ))}
      </ul>
      <footer className="platform-ai-evidence-footer">
        <span>משאבים שגלויים לך ב־Catalog</span>
      </footer>
    </section>
  );
}
