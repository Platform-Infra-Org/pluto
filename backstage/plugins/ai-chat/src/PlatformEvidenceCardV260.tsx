import { StateBadge, isRequestState } from './StateBadge';
import { localTimes, useAiLanguage } from './language';
import { configApiRef, useApi } from '@backstage/core-plugin-api';
import { Button, isQuotaEnabled } from '@internal/plugin-platform-ui';
import { RequestTracker, steps, type OperationRequest } from './OperationsV300';
import { RequestCheckpoints } from '@internal/plugin-platform-ui';
import type { RequestState } from '@internal/plugin-platform-common';
import { Fragment, useRef, useState } from 'react';
import { cleanTemplateRefs, templateCardTitle } from './templateDisplay';

/** UI-only schema; server creates values from strictly sanitized MCP output. */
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
export type ActionPreview = {
  kind: 'action-preview';
  challengeId: string;
  expiresAt: string;
  title: string;
  details: string[];
  fields: { name: string; required: boolean; options?: string[] }[];
  requestIds: number[];
  warning?: string;
};
type ActionResult = {
  kind: 'action-result';
  title: string;
  outcomes: {
    label: string;
    status: 'completed' | 'rejected' | 'unknown' | 'unchanged';
    detail: string;
  }[];
};
type ActionHandler = (
  challengeId: string,
  values: Record<string, string>,
  cancel?: boolean,
) => Promise<unknown>;
export type PlatformCard =
  | ActionPreview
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
    }
  | {
      kind: 'template-list';
      items: {
        ref: string;
        title: string;
        description: string;
        owner?: string;
      }[];
      source: 'Catalog';
      matched?: number;
      more?: boolean;
    };

/** As the request pages name a team; only another namespace is shown. */
const teamName = (ref: string) => ref.replace(/^group:(default\/)?/, '');

const categories: Record<string, [string, string]> = {
  TIMEOUT: ['Timeout', 'חריגה מזמן'],
  PERMISSION: ['Permissions', 'הרשאות'],
  CONNECTIVITY: ['Connectivity', 'תקשורת'],
  CAPACITY: ['Capacity', 'מגבלת משאבים'],
  VALIDATION: ['Validation', 'אימות נתונים'],
  NOT_FOUND: ['Resource missing', 'משאב חסר'],
  UNKNOWN: ['Unclassified', 'לא סווג'],
};
const evidenceLabels: Record<string, [string, string]> = {
  request_state: ['Request status', 'מצב בקשה'],
  tracked_workflow_phase: ['Recorded phase', 'שלב מתועד'],
  sanitized_error_category: ['Error category', 'קטגוריית שגיאה'],
  workflow_phase: ['Workflow phase', 'שלב תהליך עבודה'],
  workflow_state: ['Workflow status', 'מצב תהליך עבודה'],
};
function State({ value }: { value: string }) {
  // Request states use Pluto's state badge; workflow phases keep the pill.
  if (isRequestState(value)) return <StateBadge state={value} />;
  const tone =
    (
      {
        FAILED: 'is-failed',
        REJECTED: 'is-failed',
        SUCCEEDED: 'is-done',
        PENDING_APPROVAL: 'is-pending',
      } as Record<string, string>
    )[value] ?? '';
  return (
    <span className={`platform-ai-evidence-status ${tone}`}>
      <bdi dir="ltr">{value || 'UNKNOWN'}</bdi>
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
function DateValue({ value }: { value?: string }) {
  const { copy, isHebrew } = useAiLanguage();
  if (!value || !Number.isFinite(Date.parse(value)))
    return <span>{copy('Unknown', 'לא ידוע')}</span>;
  return <bdi dir="auto">{localTimes(value, isHebrew)}</bdi>;
}
/** A line the server wrote; its times are the reader's. */
function Line({ text }: { text: string }) {
  const { isHebrew } = useAiLanguage();
  return <>{localTimes(text, isHebrew)}</>;
}
function RequestDetails({ view }: { view: RequestMeta }) {
  const { copy } = useAiLanguage();
  const approvers = () => {
    if (view.approvalScope === 'admin_only')
      return (
        <p>
          {copy(
            'Initial approval: platform admins',
            'אישור התחלתי: מנהלי הפלטפורמה',
          )}
        </p>
      );
    if (view.approvalScope === 'parent_cleanup')
      return (
        <p>
          {copy(
            'Approval inherited from cleanup request',
            'אישור בירושה מבקשת Cleanup',
          )}
        </p>
      );
    if (view.ownerGroup)
      return (
        <p>
          {`${copy('Approving team:', 'צוות אישור:')} `}
          <bdi>{teamName(view.ownerGroup)}</bdi>
          {` ${copy('or admin', 'או מנהל')}`}
        </p>
      );
    return <p>{copy('Approving team unavailable', 'צוות מאשר: לא הוחזר')}</p>;
  };
  return (
    <div className="platform-ai-card-meta">
      <p>
        {`${copy('Created:', 'נוצר:')} `}
        <DateValue value={view.createdAt} />
      </p>
      <p>
        {`${copy('Updated:', 'עודכן:')} `}
        <DateValue value={view.updatedAt} />
      </p>
      {approvers()}
      {view.approval && (
        <p>
          {`${copy('Approvals:', 'אישורים:')} `}
          <bdi>
            {view.approval.granted}/{view.approval.required}
          </bdi>{' '}
          <bdi>{view.approval.mode}</bdi>
          {view.approval.rejected
            ? copy('· Rejected', '· קיימת דחייה')
            : view.approval.remaining > 0 &&
              copy(
                ` · ${view.approval.remaining} remaining`,
                ` · חסרים ${view.approval.remaining}`,
              )}
        </p>
      )}
      {view.workflowPhase ? (
        <p>
          {`${copy('Recorded workflow status:', 'מצב Workflow מתועד:')} `}
          <bdi>{view.workflowPhase}</bdi>
        </p>
      ) : (
        view.hasWorkflow === false && (
          <p>
            {view.internalAction
              ? copy(
                  'Internal operation without workflow',
                  'פעולה פנימית ללא Workflow',
                )
              : copy('No recorded workflow', 'אין Workflow מתועד')}
          </p>
        )
      )}
      {view.gates && view.gates.count > 0 && (
        <div>
          {`${copy('Waiting steps:', 'שלבים ממתינים:')} `}
          {view.gates.count}
          <ul>
            {view.gates.steps.map((g, i) => (
              <li key={i}>
                <bdi>
                  {g.index ?? i + 1}. {g.name ?? copy('Step', 'שלב')}
                </bdi>{' '}
                ·{' '}
                <bdi>
                  {g.group ??
                    (g.scope === 'admin_only'
                      ? copy('Admin only', 'מנהל בלבד')
                      : copy('Unknown', 'לא ידוע'))}
                </bdi>
                {g.requiredInputs !== undefined
                  ? copy(
                      ` · ${g.requiredInputs} required fields`,
                      ` · ${g.requiredInputs} שדות חובה`,
                    )
                  : ''}
              </li>
            ))}
          </ul>
          <small>
            {copy(
              'Step information from Pluto. Authorization is checked when acting.',
              'נתוני השלב לפי המעקב של Pluto; הרשאה סופית נבדקת בעת פעולה.',
            )}
          </small>
        </div>
      )}
    </div>
  );
}
function Source({ value }: { value: 'Pluto' | 'Catalog' }) {
  return <span className="platform-ai-evidence-source">{value}</span>;
}
/** Read-only, React-escaped presentation based on the backend-verified payload. */
function RequestLink({ id }: { id: number }) {
  return Number.isSafeInteger(id) && id > 0 ? (
    <a
      href={`/requests/${id}`}
      dir="ltr"
      className="platform-ai-evidence-request-id"
    >
      #{id}
    </a>
  ) : null;
}
const actionErrors: Record<string, [string, string]> = {
  action_unavailable: [
    'Confirmation expired or is unavailable. Prepare a new action.',
    'האישור אינו זמין או פג תוקף. יש להכין פעולה חדשה.',
  ],
  action_changed_reprepare: [
    'Data changed. Prepare the action again.',
    'הנתונים השתנו. יש להכין את הפעולה מחדש.',
  ],
  admin_required: [
    'Platform admin permission required.',
    'נדרשת הרשאת מנהל פלטפורמה.',
  ],
  pluto_retry_admin_only: [
    'Retry requires platform admin permission.',
    'Retry דורש הרשאת מנהל פלטפורמה.',
  ],
  pluto_approval_permission_required: [
    'Pluto permission required for this action.',
    'נדרשת הרשאת Pluto לפעולה.',
  ],
  quota_disabled: [
    'Quotas are turned off. Nothing was changed.',
    'המכסות כבויות. לא בוצע שום שינוי.',
  ],
  action_busy: ['Another action is in progress.', 'פעולה נוספת מתבצעת.'],
  missing_gate_field: [
    'Complete all required fields.',
    'יש להשלים את כל שדות החובה.',
  ],
  invalid_gate_field: ['Invalid field value.', 'ערך שאינו מתאים לשדה.'],
};
/** The card's footer link. With quotas off there is no quota page to open. */
function SourceLink({ href }: { href: string }) {
  const { copy } = useAiLanguage();
  const quota = isQuotaEnabled(useApi(configApiRef));
  if (href === '/quota' && !quota) return null;
  return (
    <footer className="platform-ai-evidence-footer">
      <a href={href}>{copy('Open source page', 'למסך המקור')}</a>
    </footer>
  );
}
function ActionConfirmation({
  view,
  onAction,
  operationRequest,
}: {
  view: ActionPreview;
  onAction?: ActionHandler;
  operationRequest?: OperationRequest;
}) {
  const { copy } = useAiLanguage();
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  const lock = useRef(false);
  const missing = view.fields.some(f => f.required && !values[f.name]?.trim());
  async function send(cancel = false) {
    if (
      !onAction ||
      pending ||
      closed ||
      result ||
      lock.current ||
      (!cancel && missing)
    )
      return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      const data = await onAction(
        view.challengeId,
        cancel ? {} : values,
        cancel,
      );
      if (cancel) {
        if (
          !(
            data &&
            typeof data === 'object' &&
            'cancelled' in data &&
            data.cancelled === true
          )
        )
          throw Error('action_unavailable');
        setClosed(true);
        return;
      }
      if (
        !data ||
        typeof data !== 'object' ||
        !('kind' in data) ||
        data.kind !== 'action-result' ||
        !('outcomes' in data) ||
        !Array.isArray(data.outcomes)
      )
        throw Error('action_unavailable');
      setResult(data as ActionResult);
      setClosed(true);
      // Re-read authoritative state on completed, uncertain or already-applied writes.
      if (
        data.outcomes.some(
          (outcome: { status?: string } | null) =>
            outcome &&
            ['completed', 'unknown', 'unchanged'].includes(
              outcome.status ?? '',
            ),
        )
      ) {
        window.dispatchEvent(new Event('pluto:platform-data-changed'));
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(
        actionErrors[code]
          ? copy(...actionErrors[code])
          : copy(
              'Outcome uncertain. Check Pluto before retrying.',
              'התוצאה אינה ודאית. יש לבדוק במסך Pluto לפני ניסיון נוסף.',
            ),
      );
      if (!['missing_gate_field', 'invalid_gate_field'].includes(code))
        setClosed(true);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const status = {
    completed: copy('Accepted by Pluto', 'התקבל ב־Pluto'),
    rejected: copy('Not performed / rejected', 'לא בוצע / נדחה'),
    unknown: copy('Uncertain outcome', 'תוצאה לא ודאית'),
    unchanged: copy('Unchanged', 'ללא שינוי'),
  };
  return (
    <section className="platform-ai-evidence" aria-label={view.title}>
      <header className="platform-ai-evidence-top">
        <div className="platform-ai-evidence-heading">
          <strong>{view.title}</strong>
        </div>
        <Source value="Pluto" />
      </header>
      {result ? (
        <>
          <ul className="platform-ai-evidence-items">
            {result.outcomes.map((r, i) => (
              <li key={i}>
                <div className="platform-ai-evidence-item-title">
                  <strong dir="auto">{r.label}</strong>
                  <small>{r.detail}</small>
                </div>
                <span
                  className={`platform-ai-evidence-status ${
                    (
                      { completed: 'is-done', rejected: 'is-failed' } as Record<
                        string,
                        string
                      >
                    )[r.status] ?? 'is-pending'
                  }`}
                >
                  {status[r.status] ?? copy('Unknown', 'לא ידוע')}
                </span>
              </li>
            ))}
          </ul>
          <p className="platform-ai-evidence-caution">
            {copy(
              'Operation results received. The request state may continue changing in Pluto.',
              'התקבלו תוצאות הביצוע. מצב הבקשה עשוי להמשיך להשתנות ב־Pluto.',
            )}
          </p>
        </>
      ) : (
        <>
          <ul className="platform-ai-evidence-items">
            {view.details.map((line, i) => (
              <li key={i}>
                <span dir="auto">
                  <Line text={line} />
                </span>
              </li>
            ))}
          </ul>
          {view.warning && (
            <p className="platform-ai-evidence-caution">{view.warning}</p>
          )}
          {!closed &&
            view.fields.map(f => (
              <label
                key={f.name}
                style={{ display: 'grid', gap: 4, marginBlock: 8 }}
              >
                <span dir="auto">
                  {f.name}
                  {f.required ? ' *' : ''}
                </span>
                {f.options ? (
                  <select
                    aria-label={f.name}
                    disabled={pending || !onAction}
                    value={values[f.name] ?? ''}
                    onChange={e =>
                      setValues(v => ({ ...v, [f.name]: e.target.value }))
                    }
                  >
                    <option value="">{copy('Choose value', 'בחר ערך')}</option>
                    {f.options.map((v, i) => (
                      <option key={i} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label={f.name}
                    disabled={pending || !onAction}
                    dir="auto"
                    maxLength={500}
                    value={values[f.name] ?? ''}
                    onChange={e =>
                      setValues(v => ({ ...v, [f.name]: e.target.value }))
                    }
                  />
                )}
              </label>
            ))}
          {error && (
            <p role="alert" className="platform-ai-evidence-caution">
              {error}
            </p>
          )}
          {closed && !error ? (
            <p>{copy('Operation cancelled.', 'הפעולה בוטלה.')}</p>
          ) : (
            !closed && (
              <>
                <p className="platform-ai-evidence-caution">
                  {copy(
                    'No action has occurred. Confirmation expires in five minutes or on a new message. Review the targets before confirming.',
                    'טרם בוצעה פעולה. האישור תקף לחמש דקות או עד הודעה חדשה. בדוק את היעדים לפני אישור.',
                  )}
                </p>
                <div className="platform-ai-choice-row">
                  <button
                    type="button"
                    disabled={!onAction || pending}
                    onClick={() => void send(true)}
                  >
                    {copy('Cancel', 'ביטול')}
                  </button>
                  <button
                    type="button"
                    disabled={!onAction || pending || missing}
                    onClick={() => void send()}
                  >
                    {pending
                      ? copy('Checking and executing…', 'בודק ומבצע…')
                      : copy('Confirm and execute', 'אשר ובצע')}
                  </button>
                </div>
              </>
            )
          )}
        </>
      )}
      {result &&
        operationRequest &&
        view.requestIds.length > 0 &&
        result.outcomes.some(r =>
          ['completed', 'unknown', 'unchanged'].includes(r.status),
        ) && (
          <RequestTracker request={operationRequest} ids={view.requestIds} />
        )}
      <SourceLink
        href={
          // The title is in the language the card was prepared in.
          [
            [/quota|מכסת/i, '/quota'] as const,
            [/maintenance|תחזוקה/i, '/admin'] as const,
          ].find(([words]) => words.test(view.title))?.[1] ?? '/requests'
        }
      />
    </section>
  );
}
export function PlatformEvidenceCard({
  view,
  onAction,
  operationRequest,
  onChooseTemplate,
  disabled,
}: {
  view: PlatformCard;
  onAction?: ActionHandler;
  /** Starts a request from a template in a list. */
  onChooseTemplate?: (ref: string) => void;
  disabled?: boolean;
  operationRequest?: OperationRequest;
}) {
  const { copy } = useAiLanguage();
  if (view.kind === 'action-preview')
    return (
      <ActionConfirmation
        key={view.challengeId}
        view={view}
        onAction={onAction}
        operationRequest={operationRequest}
      />
    );
  if (view.kind === 'operator-report')
    return (
      <section className="platform-ai-evidence" aria-label={view.title}>
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <strong>{view.title}</strong>
          </div>
          <Source value={view.source} />
        </header>
        {view.metrics.length > 0 && (
          <div className="platform-ai-evidence-metrics">
            {view.metrics.map((m, i) => (
              <div key={i}>
                <strong>
                  <bdi>{m.value}</bdi>
                </strong>
                <span>{m.label}</span>
              </div>
            ))}
          </div>
        )}
        {view.rows.length > 0 && (
          <ul className="platform-ai-evidence-items">
            {view.rows.map((r, i) => (
              <li key={i}>
                <div className="platform-ai-evidence-item-title">
                  <strong dir="auto">{r.label}</strong>
                  {r.details.map((d, j) => (
                    <small key={j} dir="auto">
                      <Line text={d} />
                    </small>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="platform-ai-evidence-caution">
          {view.note}
          {view.more
            ? copy('· More results available.', '· קיימות תוצאות נוספות.')
            : ''}
        </p>
        <SourceLink href={view.href} />
      </section>
    );
  if (view.kind === 'admin-overview')
    return (
      <section
        className="platform-ai-evidence"
        aria-label={copy('Admin overview', 'סקירת אדמין')}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <strong>{copy('Platform overview', 'סקירת הפלטפורמה')}</strong>
          </div>
          <Source value="Pluto" />
        </header>
        <div className="platform-ai-evidence-metrics">
          <div>
            <strong>{view.matched ?? '—'}</strong>
            <span>
              {view.countExact
                ? copy('Total requests', 'סה״כ בקשות')
                : copy('Requests (partial)', 'בקשות (חלקי)')}
            </span>
          </div>
          <div>
            <strong>{view.counts.PENDING_APPROVAL ?? '—'}</strong>
            <span>{copy('Awaiting approval', 'ממתינות לאישור')}</span>
          </div>
          <div>
            <strong>{view.counts.FAILED ?? '—'}</strong>
            <span>{copy('Failed', 'נכשלו')}</span>
          </div>
        </div>
        <div className="platform-ai-card-meta">
          <p>
            Maintenance:{' '}
            <strong>
              {view.maintenance
                ? copy('Enabled', 'פעיל')
                : copy('Disabled', 'כבוי')}
            </strong>
          </p>
          <p>
            Cleanup Registry:{' '}
            <strong>
              {view.cleanup.enabled
                ? copy('Enabled', 'פעיל')
                : copy('Disabled', 'כבוי')}
            </strong>
          </p>
          {view.cleanup.enabled && (
            <>
              <p>
                {`${copy('Pending:', 'ממתינים:')} `}
                {view.cleanup.counts.pending ?? '—'}
                {` ${copy('· Tracking:', '· במעקב:')} `}
                {view.cleanup.counts.tracked ?? '—'}
                {` ${copy('· Blocked:', '· חסומים:')} `}
                {view.cleanup.counts.blocked ?? '—'}
              </p>
              {view.cleanup.lastSync && (
                <p>
                  {`${copy('Last sync:', 'סנכרון אחרון:')} `}
                  <DateValue value={view.cleanup.lastSync} />
                </p>
              )}
              {view.cleanup.syncError && (
                <p>
                  {copy(
                    'Sync error reported. Check Admin.',
                    'דווחה שגיאת סנכרון; בדוק במסך Admin.',
                  )}
                </p>
              )}
            </>
          )}
          {!view.cleanup.countExact && (
            <small>
              {copy('Partial cleanup data', 'נתוני Cleanup חלקיים')}
            </small>
          )}
        </div>
        <footer className="platform-ai-evidence-footer">
          <a href="/admin">{`${copy('Open Admin', 'למסך Admin')} `}</a>
          <a href="/requests">{copy('All requests', 'לכל הבקשות')}</a>
        </footer>
      </section>
    );
  if (view.kind === 'diagnosis')
    return (
      <section
        className="platform-ai-evidence"
        aria-label={copy(
          `Request diagnosis ${view.requestId}`,
          `אבחון בקשה ${view.requestId}`,
        )}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              !
            </span>
            <strong>
              {`${copy('Request diagnosis', 'אבחון בקשה')} `}
              <RequestLink id={view.requestId} />
            </strong>
          </div>
          <State value={view.state} />
        </header>
        <p className="platform-ai-evidence-resource" dir="auto">
          {view.resource}
        </p>
        <div className="platform-ai-evidence-result">
          <span>{copy('Failure category', 'קטגוריית הכשל')}</span>
          <strong>
            {view.status === 'NOT_FAILED'
              ? copy('No active failure', 'אין כשל פעיל')
              : copy(...(categories[view.category] || categories.UNKNOWN))}
          </strong>
        </div>
        <p className="platform-ai-evidence-caution">
          {view.category === 'UNKNOWN'
            ? copy(
                'Available evidence does not establish a root cause.',
                'לא נמצאה סיבת שורש מוכחת בנתונים הזמינים.',
              )
            : copy(
                'Category based on Pluto evidence; root cause unverified.',
                'סיווג על בסיס נתוני Pluto, לא אבחנה מוכחת של סיבת השורש.',
              )}
        </p>
        {view.nextSteps.length > 0 && (
          <div className="platform-ai-evidence-steps">
            <strong>
              {copy('Recommended next steps', 'המשך בדיקה מומלץ')}
            </strong>
            <ul>
              {view.nextSteps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <details className="platform-ai-evidence-details">
          <summary>
            {copy('Evidence and sources (', 'ראיות ומקורות (')}
            {view.evidence.length})
          </summary>
          <ul>
            {view.evidence.map((x, i) => (
              <li key={i}>
                <span>
                  {evidenceLabels[x.kind]
                    ? copy(...evidenceLabels[x.kind])
                    : x.kind}
                </span>
                <strong dir="auto">{x.value}</strong>
                <small>{x.source}</small>
              </li>
            ))}
          </ul>
          <p className="platform-ai-evidence-caution">
            Scaffolder:{' '}
            {view.sources.scaffolder === 'not_checked'
              ? copy('Not checked', 'לא נבדק')
              : view.sources.scaffolder}{' '}
            · Argo:{' '}
            {(
              {
                not_checked: copy('Not checked', 'לא נבדק'),
                tracked_via_pluto: copy(
                  'Tracked through Pluto',
                  'מעקב דרך Pluto',
                ),
              } as Record<string, string>
            )[view.sources.argo] ?? view.sources.argo}
          </p>
        </details>
        <footer className="platform-ai-evidence-footer">
          <Source value="Pluto" />
          <span>
            {`${copy('Confidence:', 'ודאות:')} `}
            {(
              {
                low: copy('Low', 'נמוכה'),
                medium: copy('Medium', 'בינונית'),
              } as Record<string, string>
            )[view.confidence] ?? copy('High', 'גבוהה')}
          </span>
        </footer>
      </section>
    );
  if (view.kind === 'request')
    return (
      <section
        className="platform-ai-evidence"
        aria-label={copy(
          `Request status ${view.requestId}`,
          `מצב בקשה ${view.requestId}`,
        )}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              #
            </span>
            <strong>
              {`${copy('Request', 'בקשה')} `}
              <RequestLink id={view.requestId} />
            </strong>
          </div>
          <State value={view.state} />
        </header>
        <p className="platform-ai-evidence-resource" dir="auto">
          {view.resource}
        </p>
        {steps.has(view.state) && (
          <RequestCheckpoints state={view.state as RequestState} />
        )}
        <RequestDetails view={view} />
        <footer className="platform-ai-evidence-footer">
          <Source value="Pluto" />
        </footer>
      </section>
    );
  if (view.kind === 'request-list') {
    const failed =
      view.counts?.FAILED ??
      view.items.filter(x => x.state === 'FAILED').length;
    const pending =
      view.counts?.PENDING_APPROVAL ??
      view.items.filter(x => x.state === 'PENDING_APPROVAL').length;
    return (
      <section
        className="platform-ai-evidence"
        aria-label={copy('Request list', 'רשימת בקשות')}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              ▤
            </span>
            <strong>
              {(
                {
                  actionable: copy(
                    'Actionable requests',
                    'בקשות הממתינות לפעולה',
                  ),
                  admin: copy('Platform requests', 'בקשות הפלטפורמה'),
                  visible: copy('Visible requests', 'בקשות גלויות'),
                } as Record<string, string>
              )[view.scope ?? ''] ?? copy('My requests', 'הבקשות שלי')}
            </strong>
          </div>
          <Source value="Pluto" />
        </header>
        <div className="platform-ai-evidence-metrics">
          <div>
            <strong>{view.matched ?? view.items.length}</strong>
            <span>
              {view.countExact && copy('Total matches', 'סה״כ תואמות')}
              {!view.countExact &&
                (view.matched !== undefined
                  ? copy('Matches (partial)', 'תואמות (חלקי)')
                  : copy('Shown', 'מוצגות'))}
            </span>
          </div>
          <div>
            <strong>{failed}</strong>
            <span>
              {view.counts
                ? copy('Failed in filter', 'נכשלו בסינון')
                : copy('Failed on page', 'נכשלו בעמוד')}
            </span>
          </div>
          <div>
            <strong>{pending}</strong>
            <span>
              {view.counts
                ? copy('Awaiting approval in filter', 'ממתינות לאישור בסינון')
                : copy('Awaiting on page', 'ממתינות בעמוד')}
            </span>
          </div>
        </div>
        <p className="platform-ai-list-caption">
          {view.dateFilter && <bdi>{view.dateFilter} · </bdi>}
          {`${copy('Shown', 'מוצגות')} `}
          {view.items.length}
          {view.nextOffset !== null && view.nextOffset !== undefined
            ? copy('· More results available', '· קיימות תוצאות נוספות')
            : ''}
        </p>
        <ul className="platform-ai-evidence-items">
          {view.items.map(item => (
            <li key={item.id}>
              <div className="platform-ai-evidence-item-title">
                <RequestLink id={item.id} />
                <small dir="auto">{item.resource}</small>
                {item.createdAt && (
                  <small>
                    <DateValue value={item.createdAt} />
                  </small>
                )}
                {item.approval && (
                  <small>
                    {`${copy('Approvals', 'אישורים')} `}
                    <bdi>
                      {item.approval.granted}/{item.approval.required}
                    </bdi>
                  </small>
                )}
                {item.ownerGroup && (
                  <small>
                    {`${copy('Team:', 'צוות:')} `}
                    <bdi>{teamName(item.ownerGroup)}</bdi>
                  </small>
                )}
              </div>
              <State value={item.state} />
            </li>
          ))}
        </ul>
        <footer className="platform-ai-evidence-footer">
          <span>
            {view.scope === 'actionable'
              ? copy(
                  'Action queue from Pluto; each action requires further authorization.',
                  'תור פעולות לפי Pluto; הפעולה עצמה דורשת אימות נוסף.',
                )
              : copy(
                  'Information scoped to user permissions',
                  'מידע לפי הרשאות המשתמש',
                )}
          </span>
        </footer>
      </section>
    );
  }
  if (view.kind === 'template-list')
    return (
      <section
        className="platform-ai-evidence"
        aria-label={copy('Available templates', 'תבניות זמינות')}
      >
        <header className="platform-ai-evidence-top">
          <div className="platform-ai-evidence-heading">
            <span className="platform-ai-evidence-icon" aria-hidden="true">
              ▦
            </span>
            <strong>
              {copy('Available templates (', 'Templates זמינים (')}
              {view.items.length})
            </strong>
          </div>
          <Source value="Catalog" />
        </header>
        <ul className="platform-ai-evidence-items">
          {view.items.map(item => (
            <li key={item.ref}>
              <div className="platform-ai-evidence-item-title">
                <strong dir="auto">{templateCardTitle(item)}</strong>
                {view.items.some(
                  other =>
                    other.ref !== item.ref &&
                    templateCardTitle(other).toLowerCase() ===
                      templateCardTitle(item).toLowerCase(),
                ) && (
                  <small dir="ltr" className="platform-ai-ltr">
                    {cleanTemplateRefs(item.ref)}
                  </small>
                )}
                {item.description && (
                  <small dir="auto">
                    {cleanTemplateRefs(item.description)}
                  </small>
                )}
                {item.owner && (
                  <small>
                    {`${copy('Service owner:', 'בעל השירות:')} `}
                    <bdi>{teamName(item.owner)}</bdi>
                  </small>
                )}
              </div>
              {onChooseTemplate && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  aria-label={`${copy('Choose', 'בחירת')} ${templateCardTitle(
                    item,
                  )}`}
                  onClick={() => onChooseTemplate(item.ref)}
                >
                  {copy('Choose', 'בחירה')}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <footer className="platform-ai-evidence-footer">
          <span>
            {copy(
              'Visibility does not grant creation permission.',
              'הצגה אינה הרשאת יצירה.',
            )}
            {view.more
              ? copy('More results available.', 'קיימות תוצאות נוספות.')
              : ''}
          </span>
        </footer>
      </section>
    );
  return (
    <section
      className="platform-ai-evidence"
      aria-label={copy('Visible resources', 'משאבים גלויים')}
    >
      <header className="platform-ai-evidence-top">
        <div className="platform-ai-evidence-heading">
          <span className="platform-ai-evidence-icon" aria-hidden="true">
            ▦
          </span>
          <strong>
            {copy('Resources (', 'משאבים (')}
            {view.items.length})
          </strong>
        </div>
        <Source value="Catalog" />
      </header>
      <ul className="platform-ai-evidence-items">
        {view.items.map(item => (
          <li key={item.ref}>
            <CatalogRef value={item.ref} />
            <div className="platform-ai-evidence-item-title">
              <small className="platform-ai-evidence-resource-type">
                {item.type}
              </small>
              {item.owner && (
                <small>
                  {`${copy('Resource owner:', 'בעל המשאב:')} `}
                  <bdi>{teamName(item.owner)}</bdi>
                </small>
              )}
              {item.linkageAvailable &&
                (item.linkedRequests?.length ? (
                  <small>
                    {`${copy(
                      'Linked CREATE requests:',
                      'בקשות CREATE מקושרות:',
                    )} `}
                    {item.linkedRequests.map(r => (
                      <Fragment key={r.id}>
                        <RequestLink id={r.id} />{' '}
                      </Fragment>
                    ))}
                  </small>
                ) : (
                  <small>
                    {copy(
                      'No linked CREATE request in available data',
                      'לא נמצאה בקשת CREATE מקושרת בנתונים הנגישים',
                    )}
                  </small>
                ))}
            </div>
          </li>
        ))}
      </ul>
      <footer className="platform-ai-evidence-footer">
        <span>
          {copy('Resources visible in Catalog', 'משאבים שגלויים לך ב־Catalog')}
        </span>
      </footer>
    </section>
  );
}
// platform-ai-v291-live-ui-sync
// platform-ai-v300-watch-actions
