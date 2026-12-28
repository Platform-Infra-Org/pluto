import { useAiLanguage } from './language';
import { useEffect, useRef, useState } from 'react';
import { StateBadge } from './StateBadge';
import { RequestCheckpoints } from '@internal/plugin-platform-ui';
import type { RequestState } from '@internal/plugin-platform-common';

export type OperationRequest = (
  path: string,
  body?: unknown,
) => Promise<unknown>;
type Receipt = { taskId: string; templateRef: string; submittedAt: string };
type Draft = { templateRef: string; title: string; readyForReview: boolean };
type Review = { fingerprint: string; confirmedAt: string };
type Preview = {
  confirmationToken: string;
  expiresInSeconds: number;
  summary: {
    templateRef: string;
    kind?: string;
    resourceType?: string;
    values: Record<string, unknown>;
    warning: string;
  };
};
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const formLink = (ref: string) =>
  /^template:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref) && !ref.includes('..')
    ? `/create/templates/${ref.slice(9)}`
    : '/create';
export function SubmissionV300({
  request,
  draft,
  review,
  sessionId,
  enabled,
  disabled,
  receipt,
  onSubmission,
}: {
  request: OperationRequest;
  draft: Draft;
  review: Review | null;
  sessionId?: string;
  enabled: boolean;
  disabled: boolean;
  receipt: Receipt | null;
  onSubmission: (r: Receipt) => void;
}) {
  const { copy } = useAiLanguage();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [native, setNative] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [expires, setExpires] = useState(0);
  const guard = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!preview) return undefined;
    const clock = window.setTimeout(() => {
      setPreview(null);
      setError(
        copy(
          'Confirmation expired. Review the draft again.',
          'האישור פג. בדוק שוב את הטיוטה.',
        ),
      );
    }, Math.max(0, expires - Date.now()));
    return () => window.clearTimeout(clock);
  }, [preview, expires, copy]);
  async function prepare() {
    if (
      guard.current ||
      disabled ||
      !enabled ||
      !review ||
      !sessionId ||
      uncertain
    )
      return;
    guard.current = true;
    setPending(true);
    setError('');
    try {
      const p = (await request('/draft/submit/prepare', {
        sessionId,
      })) as Preview;
      if (
        !p.confirmationToken ||
        !p.summary ||
        p.summary.templateRef !== draft.templateRef
      )
        throw Error('invalid_preview');
      if (active.current) {
        setExpires(Date.now() + p.expiresInSeconds * 1000);
        setPreview(p);
      }
    } catch (e) {
      if (active.current) {
        if (e instanceof Error && e.message === 'official_form_required')
          setNative(true);
        else
          setError(
            copy(
              'Could not prepare submission. Check permission and draft or open the original form.',
              'לא ניתן להכין את ההגשה. בדוק את ההרשאה והטיוטה או פתח את הטופס המקורי.',
            ),
          );
      }
    } finally {
      guard.current = false;
      if (active.current) setPending(false);
    }
  }
  async function submit() {
    if (
      guard.current ||
      disabled ||
      !enabled ||
      !preview ||
      expires <= Date.now() ||
      !sessionId ||
      uncertain
    )
      return;
    guard.current = true;
    setPending(true);
    setError('');
    try {
      const v = obj(
        await request('/draft/submit', {
          sessionId,
          confirmationToken: preview.confirmationToken,
        }),
      );
      const r = v.submission as Receipt;
      if (
        !r ||
        typeof r.taskId !== 'string' ||
        r.templateRef !== draft.templateRef
      )
        throw Error('uncertain');
      onSubmission(r);
      window.dispatchEvent(new Event('pluto:platform-data-changed'));
    } catch {
      if (active.current) {
        setUncertain(true);
        setPreview(null);
        setError(
          copy(
            'Submission outcome is unconfirmed. Check Scaffolder and requests before retrying.',
            'לא ניתן לאמת את תוצאת ההגשה. בדוק את Scaffolder ואת הבקשות לפני ניסיון נוסף.',
          ),
        );
      }
    } finally {
      guard.current = false;
      if (active.current) setPending(false);
    }
  }
  if (receipt)
    return (
      <section className="platform-ai-evidence">
        <strong>
          {copy('Scaffolder task created', 'משימת Scaffolder נוצרה')}
        </strong>
        <p>
          {copy(
            "Provisioning depends on Pluto's execution and approvals.",
            'יצירת המשאב תלויה בביצוע ובאישורים של Pluto.',
          )}
        </p>
        <a href={`/create/tasks/${encodeURIComponent(receipt.taskId)}`}>
          {copy('Open task', 'מעבר למשימה')}
        </a>
        <RequestTracker request={request} taskId={receipt.taskId} />
      </section>
    );
  if (!review || !draft.readyForReview)
    return (
      <div className="platform-ai-evidence-footer">
        <a href={formLink(draft.templateRef)}>
          {copy(
            'Open the original Backstage form',
            'פתח את הטופס המקורי ב־Backstage',
          )}
        </a>
      </div>
    );
  const submitBody = () => {
    if (native)
      return (
        <p>
          {copy(
            'This template requires the official Backstage form to complete special fields and submit.',
            'לתבנית זו נדרש הטופס הרשמי של Backstage. ניתן להשלים בו את השדות המיוחדים ולהגיש לפי הרשאותיך.',
          )}
        </p>
      );
    if (!enabled)
      return (
        <p>
          {copy(
            'Chat submission is not authorized.',
            'אין כרגע הרשאת הגשה דרך הצ׳אט.',
          )}
        </p>
      );
    if (preview)
      return (
        <>
          <p>
            {copy(
              "This creates a Scaffolder task and follows Pluto's usual approval process.",
              'הפעולה תיצור משימת Scaffolder ותמשיך בתהליך האישורים הרגיל של Pluto.',
            )}
          </p>
          <p dir="ltr">
            {preview.summary.kind} · {preview.summary.resourceType}
          </p>
          <dl>
            {Object.entries(preview.summary.values).map(([k, v]) => (
              <div key={k}>
                <dt dir="ltr">{k}</dt>
                <dd dir="auto">
                  {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                </dd>
              </div>
            ))}
          </dl>
          <div className="platform-ai-choice-row">
            <button
              type="button"
              disabled={pending || disabled}
              onClick={() => setPreview(null)}
            >
              {copy('Cancel', 'ביטול')}
            </button>
            <button
              type="button"
              disabled={pending || disabled}
              onClick={() => void submit()}
            >
              {pending
                ? copy('Submitting…', 'מגיש…')
                : copy('Confirm submission', 'אשר הגשה סופית')}
            </button>
          </div>
        </>
      );
    return (
      !uncertain && (
        <button
          type="button"
          disabled={pending || disabled}
          onClick={() => void prepare()}
        >
          {pending
            ? copy('Verifying draft…', 'מאמת טיוטה…')
            : copy('Continue to confirmation', 'המשך לאישור הגשה')}
        </button>
      )
    );
  };
  return (
    <section
      className="platform-ai-evidence"
      aria-label={copy('Submit draft', 'הגשת טיוטה')}
    >
      <header>
        <strong>
          {`${copy('Submit', 'הגשת')} `}
          {draft.title}
        </strong>
      </header>
      {error && <p role="alert">{error}</p>}
      {submitBody()}
      <footer className="platform-ai-evidence-footer">
        <a href={formLink(draft.templateRef)}>
          {copy('Open original form', 'פתח טופס מקורי')}
        </a>
        {uncertain && (
          <a href="/requests">{copy('Check requests', 'בדוק בקשות')}</a>
        )}
      </footer>
    </section>
  );
}
type Row = { id: number; state: string; recovery?: string };
type Tracking = { items: Row[]; taskMatched: boolean; truncated: boolean };

const terminal = new Set(['SUCCEEDED', 'FAILED', 'REJECTED', 'EXPIRED']);
/** States the request page's 4-step tracker knows. */
export const steps = new Set<string>([
  ...terminal,
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'AWAITING_INPUT',
]);
export function RequestTracker({
  request,
  ids,
  taskId,
}: {
  request: OperationRequest;
  ids?: number[];
  taskId?: string;
}) {
  const { copy } = useAiLanguage();
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [error, setError] = useState(false);
  const [finished, setFinished] = useState(false);
  const [cycle, setCycle] = useState(0);
  const key = ids?.join(',') ?? '';
  useEffect(() => {
    if (!key && !taskId) return undefined;
    let live = true;
    let busy = false;
    let done = false;
    let lastMatched = '';
    const started = Date.now();
    let last = 0;
    setTracking(null);
    setError(false);
    setFinished(false);
    const poll = async () => {
      if (!live || done || busy || document.hidden) return;
      // Approval can take hours: after five minutes, check once a minute.
      if (Date.now() - started >= 300000 && Date.now() - last < 60000) return;
      last = Date.now();
      busy = true;
      try {
        const expected = key ? key.split(',').map(Number) : undefined;
        const data = (await request('/operations/track', {
          ...(expected ? { ids: expected } : {}),
          ...(taskId ? { taskId } : {}),
        })) as Tracking;
        if (!Array.isArray(data?.items)) throw Error('bad_tracking');
        if (!live) return;
        setTracking(data);
        setError(false);
        if (taskId && data.taskMatched && data.items.length) {
          const next = data.items
            .map(r => `${r.id}:${r.state}`)
            .sort()
            .join(',');
          if (next !== lastMatched) {
            lastMatched = next;
            window.dispatchEvent(new Event('pluto:platform-data-changed'));
          }
        }
        if (
          data.items.length &&
          !data.truncated &&
          (!taskId || data.taskMatched) &&
          (!expected ||
            expected.every(id => data.items.some(r => r.id === id))) &&
          data.items.every(r => terminal.has(r.state))
        ) {
          done = true;
          setFinished(true);
        }
      } catch {
        if (live) {
          setTracking(null);
          setError(true);
        }
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [request, key, taskId, cycle]);
  if (!key && !taskId) return null;
  return (
    <div
      aria-label={copy('Request tracking', 'מעקב בקשה')}
      style={{
        marginBlockStart: 12,
        borderTop: '1px solid rgba(127,127,127,.25)',
        paddingBlockStart: 8,
      }}
    >
      <div
        className="platform-ai-evidence-heading"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <strong>{copy('Pluto request status', 'מצב הבקשה ב־Pluto')}</strong>
        <small role="status" className="sc-muted">
          {finished && copy('Tracking complete', 'מעקב הסתיים')}
          {!finished &&
            (error
              ? copy('Unavailable', 'לא זמין כרגע')
              : copy('Updating automatically', 'מתעדכן אוטומטית'))}
        </small>
      </div>
      {tracking?.items.length ? (
        <ul className="platform-ai-evidence-items">
          {tracking.items.map(r => (
            <li key={r.id}>
              <div className="platform-ai-evidence-item-title">
                <a dir="ltr" href={`/requests/${r.id}`}>
                  #{r.id}
                </a>
                {r.recovery && (
                  <small>
                    {(
                      {
                        inspect_workflow: copy(
                          'Inspect the workflow before retrying',
                          'בדוק Workflow לפני ניסיון חוזר',
                        ),
                        inspect_submission: copy(
                          'No associated workflow',
                          'לא נמצא Workflow משויך',
                        ),
                      } as Record<string, string>
                    )[r.recovery] ?? copy('Input required', 'נדרש קלט להמשך')}
                  </small>
                )}
              </div>
              <StateBadge state={r.state || 'UNKNOWN'} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="platform-ai-evidence-caution" role="status">
          {error &&
            copy(
              'Request status is unavailable.',
              'לא ניתן לבדוק את הבקשה כרגע.',
            )}
          {!error &&
            (tracking
              ? copy(
                  'No associated visible request found yet.',
                  'עדיין לא נמצאה בקשה משויכת וגלויה.',
                )
              : copy('Checking request status…', 'בודק את מצב הבקשה…'))}
        </p>
      )}
      {tracking?.items.length === 1 && steps.has(tracking.items[0].state) && (
        <RequestCheckpoints state={tracking.items[0].state as RequestState} />
      )}
      {tracking?.truncated && (
        <small>{copy('Partial results', 'תוצאות חלקיות')}</small>
      )}
      {finished && (
        <div className="platform-ai-choice-row">
          <button type="button" onClick={() => setCycle(n => n + 1)}>
            {copy('Check again', 'בדוק שוב')}
          </button>
        </div>
      )}
    </div>
  );
}
