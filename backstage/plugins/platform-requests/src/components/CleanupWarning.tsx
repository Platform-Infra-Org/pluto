import WarningOutlinedIcon from '@material-ui/icons/WarningOutlined';
import { Link } from '@backstage/core-components';
import { useCleanupEntities } from '../useCleanupEntities';
import { Request } from '@internal/plugin-platform-common';
import { TermWithInfo, usePlutoLanguage } from '@internal/plugin-platform-ui';

export function CleanupWarning({
  compact = false,
  manual = false,
}: {
  compact?: boolean;
  manual?: boolean;
}) {
  const { isHebrew, t } = usePlutoLanguage();
  const explanation = (
    <>
      {isHebrew ? (
        <p>
          משאבים יתומים עלולים להישאר כאשר תהליך היצירה נכשל או נעצר באמצע.
          המשאב עשוי להיות שלם או מוגדר באופן חלקי.
        </p>
      ) : (
        <p>
          Orphaned resources can remain when a provisioning workflow fails or
          stops partway through. A resource may be complete or only partially
          configured.
        </p>
      )}
      {compact ? (
        <p>
          {isHebrew
            ? 'פעולת הניקוי מוחקת לצמיתות את המשאבים שנבחרו ואת משאבי המשנה שלהם.'
            : 'Cleanup permanently deletes selected resources and their child resources.'}
        </p>
      ) : (
        <p>
          {isHebrew ? (
            <>
              לכל משאב ראשי שנבחר יופעל תהליך מחיקה נפרד, שיטפל גם במשאבי המשנה
              הכלולים בנתוני המחיקה שלו. לפני בקשת ניקוי יש לבדוק את הקשרים בין
              המשאבים.{' '}
              {manual
                ? 'רק מנהל מערכת יכול לבחור תבנית ולבקש מחיקה.'
                : 'הצוות שבבעלותו המשאבים יכול לבקש מחיקה.'}
            </>
          ) : (
            <>
              A separate DELETE workflow runs for each selected root resource
              and handles its child resources from the captured payload. Review
              resource relationships before requesting cleanup.{' '}
              {manual
                ? 'Only a platform admin can select a workflow and request deletion.'
                : 'The owning team can request deletion.'}
            </>
          )}
        </p>
      )}
      <p
        lang={isHebrew ? 'he' : 'en'}
        dir={isHebrew ? 'rtl' : 'ltr'}
        className="sc-cleanup-approval-notice"
      >
        {isHebrew
          ? 'נדרש אישור של מנהלי הפלטפורמה.'
          : 'Platform admin approval is required.'}
      </p>
    </>
  );
  return (
    <aside
      className={`sc-cleanup-warning${
        compact ? ' sc-cleanup-warning-compact' : ''
      }`}
      aria-label={isHebrew ? 'אזהרת ניקוי' : 'Cleanup warning'}
      lang={isHebrew ? 'he' : 'en'}
      dir={isHebrew ? 'rtl' : 'ltr'}
    >
      {compact ? (
        <details>
          <summary className="sc-cleanup-warning-toggle">
            <span className="sc-cleanup-warning-title">
              <WarningOutlinedIcon aria-hidden="true" fontSize="small" />{' '}
              {isHebrew
                ? 'הסבר על משאבים יתומים'
                : 'Why orphaned resources matter'}
            </span>
          </summary>
          <div className="sc-cleanup-warning-explanation">{explanation}</div>
        </details>
      ) : (
        <>
          <div className="sc-cleanup-warning-title">
            <WarningOutlinedIcon aria-hidden="true" fontSize="small" />{' '}
            <TermWithInfo term="Orphaned resources" /> · {t('Review before deletion')}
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
    entries = children.map(child => ['Child resource', child]);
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
  const { t } = usePlutoLanguage();
  const match = matches.get(id);
  return (
    <bdi dir="ltr" translate="no">
      {match ? (
        <Link
          to={match.path}
          className="sc-link"
          title={`${t('Open catalog entity')}: ${match.title}`}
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
          <span className="sc-cleanup-related-label">
            {node.type === 'Child resource'
              ? <TermWithInfo term="Child resource" />
              : <bdi dir="ltr" translate="no">{node.type}</bdi>}
          </span>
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
  const { isHebrew } = usePlutoLanguage();
  const roots = (request.cleanupTargets ?? []).map(target => {
    const data = target.manualState?.value ?? target.requestJson;
    return { target, children: record(data) ? relatedChildren(data) : [] };
  });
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
      aria-label={
        isHebrew ? 'משאבים קשורים לניקוי' : 'Resources related to cleanup'
      }
      lang={isHebrew ? 'he' : 'en'}
      dir={isHebrew ? 'rtl' : 'ltr'}
    >
      <h3>
        <WarningOutlinedIcon aria-hidden="true" fontSize="small" />{' '}
        {isHebrew
          ? 'משאבים והקשרים ביניהם'
          : 'Resources and their relationships'}
      </h3>
      <p>
        {isHebrew ? (
          <>
            {request.cleanupTargets.length === 1
              ? 'אישור אחד מפעיל בקשת מחיקה אחת למשאב ראשי.'
              : `אישור אחד מפעיל ${request.cleanupTargets.length} בקשות מחיקה למשאבים ראשיים.`}{' '}
            משאבי המשנה מטופלים בתהליך המחיקה של המשאב הראשי, ולא יקבלו בקשות
            מחיקה נפרדות.
          </>
        ) : (
          <>
            One approval starts {request.cleanupTargets.length} DELETE{' '}
            {request.cleanupTargets.length === 1 ? 'request' : 'requests'} for
            root{' '}
            {request.cleanupTargets.length === 1 ? 'resource' : 'resources'}.
            Child resources are handled by their root workflow and do not
            receive separate DELETE requests.
          </>
        )}
      </p>
      {request.cleanupOrigin && (
        <p>
          {isHebrew ? 'תהליך העבודה המקורי:' : 'Original workflow:'}{' '}
          <strong>
            <bdi dir="ltr">{request.cleanupOrigin.workflowName}</bdi>
          </strong>
        </p>
      )}
      <ul className="sc-cleanup-roots">
        {roots.map(({ target, children }) => {
          let childHint: string;
          if (target.requestJson || target.manualState) {
            childHint = isHebrew
              ? 'לא מופיעים משאבי משנה בנתוני המחיקה של משאב זה.'
              : 'No child resources are listed in this resource’s captured DELETE payload.';
          } else {
            childHint = isHebrew
              ? 'יש לבדוק את נתוני המשאב המקושרים כדי לראות את משאבי המשנה.'
              : 'Review the linked resource data to see its child resources.';
          }
          return (
            <li key={target.resourceName}>
              <strong>
                <EntityId id={target.resourceName} matches={matches} />
              </strong>{' '}
              <span className="sc-cleanup-related-label">
                (<bdi dir="ltr">{target.resourceType}</bdi>) ·{' '}
                <TermWithInfo term="Root resource" />
              </span>
              {!!children.length && (
                <Children nodes={children} matches={matches} />
              )}
              {!children.length && <p className="sc-muted">{childHint}</p>}
            </li>
          );
        })}
      </ul>
      <p>
        {isHebrew ? (
          <>
            מזהים עם קישור פותחים את הישות הקיימת בקטלוג ואת קשריה. הופעה בקטלוג
            אינה מעידה שתהליך היצירה הושלם בהצלחה. התרשים הוא סיכום. ניתן לפתוח
            את <strong>בדיקת נתוני המחיקה שנשמרו</strong> בהמשך כדי לבדוק את
            נתוני המחיקה המלאים, כולל משאבי משנה עמוקים יותר.
          </>
        ) : (
          <>
            Linked IDs open the existing catalog entity and its relationships. A
            catalog entry does not mean provisioning completed successfully.
            This diagram is a summary; open{' '}
            <bdi dir="ltr">Review captured payload</bdi> below to inspect the
            full DELETE payload, including deeper child resources.
          </>
        )}
      </p>
    </section>
  );
}
