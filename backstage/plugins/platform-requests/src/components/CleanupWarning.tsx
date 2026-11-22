import WarningOutlinedIcon from '@material-ui/icons/WarningOutlined';
import { Link } from '@backstage/core-components';
import { useCleanupEntities } from '../useCleanupEntities';
import { Request } from '@internal/plugin-platform-common';

export function CleanupWarning({ compact = false }: { compact?: boolean }) {
  const explanation = (
    <>
      <p>
        משאבים יתומים עלולים להישאר כאשר תהליך היצירה נכשל או נעצר באמצע. המשאב
        עשוי להיות שלם או מוגדר באופן חלקי.
      </p>
      {compact ? (
        <p>פעולת הניקוי עלולה למחוק לצמיתות את המשאבים ואת משאבי המשנה שלהם.</p>
      ) : (
        <p>
          לכל משאב ראשי שנבחר יופעל תהליך מחיקה נפרד, שיטפל גם במשאבי המשנה
          הכלולים במטען המחיקה שלו. לפני בקשת ניקוי יש לבדוק את הקשרים בין
          המשאבים. הצוות שבבעלותו המשאבים יכול לבקש מחיקה.
        </p>
      )}
      <p lang="en" dir="ltr" className="sc-cleanup-approval-notice">
        Admin approval is required.
      </p>
    </>
  );
  return (
    <aside
      className={`sc-cleanup-warning${
        compact ? ' sc-cleanup-warning-compact' : ''
      }`}
      aria-label="אזהרת ניקוי"
      lang="he"
      dir="rtl"
    >
      {compact ? (
        <details>
          <summary className="sc-cleanup-warning-toggle">
            <span className="sc-cleanup-warning-title">
              <WarningOutlinedIcon aria-hidden="true" fontSize="small" /> הסבר
              על משאבים יתומים
            </span>
          </summary>
          <div className="sc-cleanup-warning-explanation">{explanation}</div>
        </details>
      ) : (
        <>
          <div className="sc-cleanup-warning-title">
            <WarningOutlinedIcon aria-hidden="true" fontSize="small" /> זהירות:
            משאבים יתומים — יש לבדוק לפני מחיקה
          </div>
          {explanation}
        </>
      )}
    </aside>
  );
}

type Child = { type: string; id?: string; children: Child[] };
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
/** Resource IDs inside the children container identify the parent, not another child. */
function relatedChildren(
  payload: Record<string, unknown>,
  depth = 0,
  budget = { left: 50 },
): Child[] {
  if (depth >= 6 || budget.left <= 0) return [];
  const children = payload.children;
  let entries: [string, unknown][] = [];
  if (Array.isArray(children))
    entries = children.map(child => ['משאב משנה', child]);
  else if (record(children)) entries = Object.entries(children);
  const result: Child[] = [];
  for (const [type, value] of entries) {
    if (type === 'resource_id') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (!record(child) || budget.left <= 0) continue;
      budget.left -= 1;
      const id =
        child.resource_id ??
        (record(child.children) ? child.children.resource_id : undefined);
      result.push({
        type: type.replace(/[_-]/g, ' '),
        id: typeof id === 'string' ? id : undefined,
        children: relatedChildren(child, depth + 1, budget),
      });
    }
  }
  return result;
}
type Matches = ReturnType<typeof useCleanupEntities>;
function EntityId({ id, matches }: { id: string; matches: Matches }) {
  const match = matches.get(id);
  return (
    <bdi dir="ltr">
      {match ? (
        <Link
          to={match.path}
          className="sc-link"
          title={`Open catalog entity: ${match.title}`}
        >
          {id}
        </Link>
      ) : (
        id
      )}
    </bdi>
  );
}
function Children({ nodes, matches }: { nodes: Child[]; matches: Matches }) {
  return (
    <ul>
      {nodes.map((node, index) => (
        <li key={`${node.type}-${node.id ?? index}`}>
          <bdi dir="ltr" className="sc-cleanup-related-label">
            {node.type}
          </bdi>
          {node.id && (
            <>
              {' '}
              · <EntityId id={node.id} matches={matches} />
            </>
          )}
          {!!node.children.length && (
            <Children nodes={node.children} matches={matches} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function CleanupRelationships({
  request,
}: {
  request: Pick<Request, 'cleanupTargets' | 'cleanupOrigin'>;
}) {
  const roots = (request.cleanupTargets ?? []).map(target => ({
    target,
    children: target.requestJson ? relatedChildren(target.requestJson) : [],
  }));
  const childIds = (nodes: Child[]): string[] =>
    nodes.flatMap(node => [
      ...(node.id ? [node.id] : []),
      ...childIds(node.children),
    ]);
  const matches = useCleanupEntities(
    roots.flatMap(({ target, children }) => [
      target.resourceName,
      ...childIds(children),
    ]),
  );
  if (!request.cleanupTargets?.length) return null;
  return (
    <section
      className="sc-cleanup-relations"
      aria-label="משאבים קשורים לניקוי"
      lang="he"
      dir="rtl"
    >
      <h3>
        <WarningOutlinedIcon aria-hidden="true" fontSize="small" /> משאבים
        והקשרים ביניהם
      </h3>
      <p>
        אישור אחד מאפשר הפעלה של {request.cleanupTargets.length} בקשות מחיקה
        למשאבים ראשיים. משאבי המשנה מטופלים בתהליך המחיקה של המשאב הראשי, ולא
        יקבלו בקשות מחיקה נפרדות.
      </p>
      {request.cleanupOrigin && (
        <p>
          תהליך העבודה המקורי:{' '}
          <strong>
            <bdi dir="ltr">{request.cleanupOrigin.workflowName}</bdi>
          </strong>
        </p>
      )}
      <ul className="sc-cleanup-roots">
        {roots.map(({ target, children }) => {
          return (
            <li key={target.resourceName}>
              <strong>
                <EntityId id={target.resourceName} matches={matches} />
              </strong>{' '}
              <span className="sc-cleanup-related-label">
                (<bdi dir="ltr">{target.resourceType}</bdi>) · משאב ראשי למחיקה
              </span>
              {!!children.length && (
                <Children nodes={children} matches={matches} />
              )}
              {!children.length && (
                <p className="sc-muted">
                  {target.requestJson
                    ? 'לא מופיעים משאבי משנה במטען המחיקה של משאב זה.'
                    : 'יש לבדוק את נתוני המשאב המקושרים כדי לראות את משאבי המשנה.'}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p>
        מזהים עם קישור פותחים את הישות הקיימת בקטלוג ואת קשריה. הופעה בקטלוג
        אינה מעידה שתהליך היצירה הושלם בהצלחה. התרשים הוא סיכום. ניתן לפתוח את{' '}
        <bdi dir="ltr">Review captured payload</bdi> בהמשך כדי לבדוק את מטען
        המחיקה המלא, כולל משאבי משנה עמוקים יותר.
      </p>
    </section>
  );
}
