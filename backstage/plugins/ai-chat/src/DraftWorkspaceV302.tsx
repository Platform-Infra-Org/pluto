import { useAiLanguage } from './language';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { formCanSubmit } from '@internal/plugin-platform-common';
import { RequestTracker, type OperationRequest } from './OperationsV300';
import { asSaved, FieldControl, formOnly } from './FieldAskForm';
import type {
  DraftFieldView,
  DraftReview,
  RequestDraft,
  SubmissionReceipt as Receipt,
} from './types';

type Preview = {
  confirmationToken: string;
  expiresInSeconds: number;
  summary: {
    templateRef: string;
    kind?: string;
    resourceType?: string;
    values: Record<string, unknown>;
  };
};
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const own = (o: object, k: string) =>
  Object.prototype.hasOwnProperty.call(o, k);
const isSet = (v: unknown) =>
  v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
export const formLink = (ref: string) =>
  /^template:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref) && !ref.includes('..')
    ? `/create/templates/${ref.slice(9)}`
    : '/create';
/** JSON with sorted keys: equal values give equal strings. */
const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (!v || typeof v !== 'object') return JSON.stringify(v) ?? 'undefined';
  return `{${Object.keys(v)
    .sort()
    .map(k => `${JSON.stringify(k)}:${canonical(object(v)[k])}`)
    .join(',')}}`;
};
/** The server previews exactly the draft's values, nested by dotted path. */
export function matchesPreview(draft: RequestDraft, preview: Preview): boolean {
  if (
    !preview?.summary ||
    preview.summary.templateRef !== draft.templateRef ||
    !preview.summary.values ||
    typeof preview.summary.values !== 'object'
  )
    return false;
  const nested: Record<string, unknown> = Object.create(null);
  for (const [path, value] of Object.entries(draft.values)) {
    const keys = path.split('.');
    const last = keys.pop()!;
    let target = nested;
    for (const key of keys)
      target = (target[key] ??= Object.create(null)) as typeof nested;
    target[last] = value;
  }
  return canonical(nested) === canonical(preview.summary.values);
}
function TaskStatus({
  request,
  sessionId,
  receipt,
}: {
  request: OperationRequest;
  sessionId?: string;
  receipt: Receipt;
}) {
  const { copy } = useAiLanguage();
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    if (!sessionId) return undefined;
    let live = true;
    let busy = false;
    let done = false;
    const started = Date.now();
    let last = 0;
    setStatus('');
    setFailed(false);
    const poll = async () => {
      if (!live || busy || done || document.hidden) return;
      // A queued task can wait: after five minutes, check once a minute.
      if (Date.now() - started >= 300000 && Date.now() - last < 60000) return;
      last = Date.now();
      busy = true;
      try {
        const out = object(
          await request('/draft/submit/status', { sessionId }),
        );
        if (!live) return;
        if (out.taskId !== receipt.taskId || typeof out.status !== 'string')
          throw Error('invalid_status');
        setStatus(out.status);
        setFailed(false);
        done = ['completed', 'failed', 'cancelled'].includes(out.status);
      } catch {
        if (live) setFailed(true);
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
  }, [request, sessionId, receipt.taskId, cycle]);
  const label =
    (
      {
        open: copy('Awaiting execution', 'ממתינה לביצוע'),
        processing: copy('Running', 'בביצוע'),
        completed: copy('Task completed', 'המשימה הושלמה'),
        failed: copy('Task failed', 'המשימה נכשלה'),
        cancelled: copy('Task cancelled', 'המשימה בוטלה'),
      } as Record<string, string>
    )[status] ?? copy('Checking task status…', 'בודק את מצב המשימה…');
  return (
    <div className="pa302-result">
      <div
        className={`pa302-status ${
          (
            { failed: 'pa302-bad', completed: 'pa302-good' } as Record<
              string,
              string
            >
          )[status ?? ''] ?? ''
        }`}
        role="status"
      >
        {failed
          ? copy(
              'Task status is unavailable',
              'לא ניתן לאמת את מצב המשימה כרגע',
            )
          : label}
      </div>
      {status === 'failed' && (
        <p>
          {copy(
            'The Scaffolder task failed. Open it for details. A Pluto request has not been confirmed.',
            'משימת Scaffolder נכשלה. פתח את המשימה כדי לראות את השגיאה. אין אישור שנוצרה בקשת Pluto.',
          )}
        </p>
      )}
      {status === 'completed' && (
        <p>
          {copy(
            'The task completed. Request tracking below verifies whether Pluto received it.',
            'המשימה הסתיימה. קיום בקשת Pluto יאומת במעקב למטה.',
          )}
        </p>
      )}
      <div className="pa302-actions">
        <a
          className="pa302-button pa302-secondary"
          href={`/create/tasks/${encodeURIComponent(receipt.taskId)}`}
        >
          {`${copy('Open Scaffolder task', 'למשימת Scaffolder')} `}
        </a>
        <button
          type="button"
          className="pa302-button pa302-link"
          onClick={() => setCycle(n => n + 1)}
        >
          {copy('Check status', 'בדוק מצב')}
        </button>
      </div>
      <RequestTracker request={request} taskId={receipt.taskId} />
    </div>
  );
}
export function DraftWorkspaceV302({
  request,
  draft,
  review,
  sessionId,
  enabled,
  disabled,
  receipt,
  onSubmission,
  onChange,
  onBusy,
  onOpenForm,
}: {
  request: OperationRequest;
  draft: RequestDraft;
  review: DraftReview | null;
  sessionId?: string;
  enabled: boolean;
  disabled: boolean;
  receipt: Receipt | null;
  onSubmission: (r: Receipt) => void;
  onChange: (draft: RequestDraft, review: DraftReview | null) => void;
  onBusy?: (busy: boolean) => void;
  /** The template's real form; `review` opens it at its last step. */
  onOpenForm: (path?: string, review?: boolean) => void;
}) {
  const { copy } = useAiLanguage();
  const [editing, setEditing] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, unknown>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  // Outlives the new draft it arrived with, unlike `error`.
  const [changed, setChanged] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [expiry, setExpiry] = useState(0);
  const [native, setNative] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const guard = useRef(false);
  const active = useRef(true);
  const labels = useRef(new Map<string, string>());
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  // A parent saved anew, from here or from chat, voids what was picked under
  // the old one and not saved yet.
  const seen = useRef(draft.values);
  useEffect(() => {
    const before = seen.current;
    seen.current = draft.values;
    const moved = Object.keys({ ...before, ...draft.values }).filter(
      path =>
        JSON.stringify(before[path]) !== JSON.stringify(draft.values[path]),
    );
    const voided = new Set<string>();
    for (const parent of moved)
      for (const f of draft.fields ?? [])
        if (f.dependsOn?.includes(parent) && !voided.has(f.path)) {
          voided.add(f.path);
          moved.push(f.path);
        }
    if (voided.size)
      setLocal(old =>
        Object.fromEntries(
          Object.entries(old).filter(([path]) => !voided.has(path)),
        ),
      );
  }, [draft.values, draft.fields]);
  useEffect(() => {
    setPreview(null);
    setNative(false);
    setEditing(null);
    setError('');
  }, [
    sessionId,
    draft.templateRef,
    draft.checkedAt,
    review?.fingerprint,
    review?.confirmedAt,
  ]);
  useEffect(() => {
    if (!preview) return undefined;
    const timer = window.setTimeout(() => {
      setPreview(null);
      setError(
        copy(
          'Confirmation expired. Prepare the submission again.',
          'האישור פג. יש להכין את ההגשה מחדש.',
        ),
      );
    }, Math.max(0, expiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [preview, expiry, copy]);
  async function run(fn: () => Promise<void>, fallback: string) {
    if (guard.current || disabled || !sessionId || uncertain) return;
    guard.current = true;
    setPending(true);
    setError('');
    setChanged(false);
    onBusy?.(true);
    try {
      await fn();
    } catch (e) {
      const next = (e as { draft?: RequestDraft })?.draft;
      if (active.current && next && (e as Error).message === 'draft_changed') {
        // The server re-checked the draft: its states and notes say why.
        onChange(next, null);
        setPreview(null);
        setChanged(true);
      } else if (active.current)
        setError(
          e instanceof Error && e.message === 'official_form_required'
            ? copy('The original form is required.', 'נדרש הטופס המקורי.')
            : fallback,
        );
    } finally {
      guard.current = false;
      onBusy?.(false);
      if (active.current) setPending(false);
    }
  }
  function applyResult(raw: unknown, expectReview: boolean) {
    const data = object(raw);
    const next = object(data.draft);
    const r = object(data.review);
    if (
      next.templateRef !== draft.templateRef ||
      !Array.isArray(next.fields) ||
      !next.values ||
      (expectReview &&
        (typeof r.fingerprint !== 'string' ||
          typeof r.confirmedAt !== 'string'))
    )
      throw Error('invalid_draft');
    if (active.current) {
      onChange(
        next as unknown as RequestDraft,
        expectReview ? (r as unknown as DraftReview) : null,
      );
      setEditing(null);
      setPreview(null);
    }
  }
  const forget = (path: string) => setLocal(({ [path]: _, ...rest }) => rest);
  function save(f: DraftFieldView, value: unknown, clear = false) {
    void run(async () => {
      applyResult(
        await request('/draft/edit', {
          sessionId,
          ...(clear
            ? { clearFields: [f.path] }
            : { values: { [f.path]: asSaved(f.kind, value) } }),
          language: copy('en', 'he'),
        }),
        false,
      );
      forget(f.path);
    }, copy('Could not save the field. Check its value and permissions.', 'לא ניתן לשמור את השדה. בדוק את הערך וההרשאות.'));
  }
  function approveReview() {
    void run(
      async () =>
        applyResult(await request('/draft/review', { sessionId }), true),
      copy(
        'Review failed. Check values and permissions.',
        'הסקירה נכשלה. בדוק שוב את הערכים וההרשאות.',
      ),
    );
  }
  function prepare() {
    void run(async () => {
      try {
        const p = (await request('/draft/submit/prepare', {
          sessionId,
        })) as Preview;
        if (
          typeof p?.confirmationToken !== 'string' ||
          !Number.isFinite(p.expiresInSeconds) ||
          p.expiresInSeconds <= 0 ||
          !matchesPreview(draft, p)
        )
          throw Error('invalid_preview');
        if (active.current) {
          setExpiry(Date.now() + p.expiresInSeconds * 1000);
          setPreview(p);
        }
      } catch (e) {
        if (
          active.current &&
          e instanceof Error &&
          e.message === 'official_form_required'
        ) {
          setNative(true);
          return;
        }
        throw e;
      }
    }, copy('Could not prepare submission. Verify the draft and permissions.', 'לא ניתן להכין הגשה. בדוק שהטיוטה עדיין תקפה ושההרשאה שלך מתאימה.'));
  }
  function submit() {
    if (!preview || expiry <= Date.now() || !matchesPreview(draft, preview))
      return;
    void run(async () => {
      try {
        const out = object(
          await request('/draft/submit', {
            sessionId,
            confirmationToken: preview.confirmationToken,
          }),
        );
        const r = object(out.submission);
        if (
          typeof r.taskId !== 'string' ||
          r.templateRef !== draft.templateRef ||
          typeof r.submittedAt !== 'string'
        )
          throw Error('submission_uncertain');
        if (active.current) {
          onSubmission(r as unknown as Receipt);
          setPreview(null);
          window.dispatchEvent(new Event('pluto:platform-data-changed'));
        }
      } catch (e) {
        if (e instanceof Error && e.message === 'draft_changed') throw e;
        if (active.current) {
          setPreview(null);
          if (e instanceof Error && e.message === 'submission_blocked') {
            setError(
              copy(
                'Submission was rejected before a task was created. Prepare it again.',
                'ההגשה נדחתה לפני יצירת משימה. יש להכין אותה מחדש.',
              ),
            );
            return;
          }
          setUncertain(true);
          setError(
            copy(
              'Task creation is unconfirmed. Check Scaffolder and requests before retrying.',
              'לא התקבל אישור על יצירת משימה. בדוק ב־Scaffolder ובבקשות לפני ניסיון נוסף.',
            ),
          );
        }
      }
    }, copy('Submission outcome is unavailable.', 'לא ניתן לאמת את תוצאת ההגשה.'));
  }
  const locked = disabled || pending || !!receipt || uncertain;
  // A submitted draft saved in the old shape has no pages.
  const fields = draft.fields ?? [];
  const pages = draft.pages ?? [];
  const missing = fields.filter(
    f => f.state !== 'filled' && f.state !== 'optional',
  ).length;
  let state = copy('Incomplete', 'דורשת השלמה');
  if (receipt) state = copy('Task created', 'משימה נוצרה');
  else if (preview) state = copy('Final confirmation', 'אישור סופי');
  else if (review) state = copy('Details confirmed', 'פרטים אושרו');
  else if (draft.readyForReview)
    state = copy('Ready for review', 'מוכנה לסקירה');
  else if (missing)
    state = copy(`Missing fields: ${missing}`, `שדות חסרים: ${missing}`);
  const titleOf = (path: string) =>
    fields.find(f => f.path === path)?.title ?? path;
  const editable = !receipt && !preview && !uncertain;

  function shown(f: DraftFieldView): ReactNode {
    if (f.state === 'needs-form') return '';
    if (!isSet(f.value))
      return f.state === 'optional'
        ? copy('Empty (optional)', 'לא מולא (אופציונלי)')
        : copy('Empty', 'לא מולא');
    // Never the value of a secret or a file, not even its marker.
    if (f.kind === 'secret' || f.kind === 'file')
      return copy('entered', 'הוזן');
    const label = labels.current.get(f.path + JSON.stringify(f.value));
    if (label) return label;
    if (typeof f.value === 'boolean')
      return f.value ? copy('Yes', 'כן') : copy('No', 'לא');
    // A list of items (more machines): one line each, named like the form's fields.
    if (
      Array.isArray(f.value) &&
      f.value.some(v => v !== null && typeof v === 'object')
    )
      return f.value.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {`${i + 1}. `}
          {Object.entries((item ?? {}) as Record<string, unknown>)
            .map(([k, v]) => `${titleOf(k)} ${String(v)}`)
            .join(' · ') || copy('Empty', 'לא מולא')}
        </Fragment>
      ));
    if (Array.isArray(f.value)) return f.value.map(String).join(', ');
    return typeof f.value === 'object'
      ? copy('entered', 'הוזן')
      : String(f.value);
  }

  function row(f: DraftFieldView) {
    const inForm = f.state === 'needs-form' || formOnly(f.kind);
    const open =
      editable &&
      !inForm &&
      !!sessionId &&
      (editing === f.path || f.state === 'missing' || f.state === 'waiting');
    const value = own(local, f.path) ? local[f.path] : f.value;
    const boolean = f.kind === 'boolean';
    return (
      <div key={f.path} className="pa302-field">
        <div className="pa302-row">
          <div className="pa302-label">
            <bdi>{f.title}</bdi>
          </div>
          <span className="pa302-value" dir="auto">
            {shown(f)}
          </span>
          {editable && inForm && f.state !== 'filled' && (
            <button
              type="button"
              className="pa302-button pa302-edit"
              disabled={locked}
              aria-label={`${copy('Fill in the form', 'מילוי בטופס')} ${
                f.title
              }`}
              onClick={() => onOpenForm(f.path)}
            >
              {copy('Fill in the form', 'מילוי בטופס')}
            </button>
          )}
          {editable && !inForm && !open && (
            <button
              type="button"
              className="pa302-button pa302-edit"
              disabled={locked || !sessionId}
              aria-label={`${copy('Edit', 'ערוך')} ${f.title}`}
              onClick={() => {
                forget(f.path);
                setError('');
                setEditing(f.path);
              }}
            >
              {copy('Edit', 'ערוך')}
            </button>
          )}
        </div>
        {/* "Waiting" is said by the control itself. */}
        {f.reason && f.state !== 'needs-form' && f.state !== 'waiting' && (
          <p
            className={`pa302-reason${
              f.state === 'invalid' ? ' pa302-bad' : ''
            }`}
          >
            {f.reason}
          </p>
        )}
        {open && (
          <div className="pa302-editor">
            <FieldControl
              // Saved values changed: a parent may have, so fetch again.
              key={JSON.stringify(draft.values)}
              field={{
                path: f.path,
                title: f.title,
                kind: f.kind,
                required: f.state === 'missing' || f.state === 'waiting',
              }}
              sessionId={sessionId!}
              value={value}
              parents={{}}
              blockedBy={
                f.state === 'waiting' ? (f.waitingFor ?? []).map(titleOf) : []
              }
              disabled={locked}
              onChange={(v, label) => {
                if (label)
                  labels.current.set(f.path + JSON.stringify(v), label);
                setLocal(old => ({ ...old, [f.path]: v }));
              }}
            />
            <div className="pa302-actions">
              <button
                type="button"
                className="pa302-button pa302-primary"
                // An untouched required switch reads "off", and saves so.
                disabled={
                  locked || f.state === 'waiting' || (!boolean && !isSet(value))
                }
                aria-label={`${copy('Save', 'שמור')} ${f.title}`}
                onClick={() => save(f, boolean ? value === true : value)}
              >
                {copy('Save', 'שמור')}
              </button>
              {editing === f.path && (
                <button
                  type="button"
                  className="pa302-button pa302-secondary"
                  disabled={locked}
                  onClick={() => {
                    forget(f.path);
                    setEditing(null);
                  }}
                >
                  {copy('Cancel', 'ביטול')}
                </button>
              )}
              {f.state !== 'missing' && isSet(f.value) && (
                <button
                  type="button"
                  className="pa302-button pa302-link"
                  disabled={locked}
                  onClick={() => save(f, undefined, true)}
                >
                  {copy('Clear', 'נקה')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
  const footerAction = () => {
    if (uncertain)
      return (
        <>
          <p>
            {copy(
              'Check whether a task was created before resubmitting.',
              'אין לבצע הגשה חוזרת עד שבודקים אם נוצרה משימה.',
            )}
          </p>
          <a className="pa302-button pa302-secondary" href="/create/tasks">
            {copy('Check tasks', 'בדוק משימות')}
          </a>
          <a className="pa302-button pa302-link" href="/requests">
            {copy('Check requests', 'בדוק בקשות')}
          </a>
        </>
      );
    if (preview)
      return (
        <>
          <div className="pa302-confirm">
            <strong>{copy('Submit the request?', 'להגיש את הבקשה?')}</strong>
            <p>
              {copy(
                "Submission starts the template and follows Pluto's usual approval process.",
                'ההגשה תתחיל את התבנית ותעבור בתהליך האישורים הרגיל של Pluto.',
              )}
            </p>
            {preview.summary.kind && (
              <span dir="ltr">
                {preview.summary.kind}
                {preview.summary.resourceType
                  ? ` · ${preview.summary.resourceType}`
                  : ''}
              </span>
            )}
          </div>
          <div className="pa302-actions">
            <button
              type="button"
              className="pa302-button pa302-primary"
              disabled={locked}
              onClick={submit}
            >
              {pending
                ? copy('Submitting…', 'מגיש…')
                : copy('Submit request', 'הגש בקשה')}
            </button>
            <button
              type="button"
              className="pa302-button pa302-secondary"
              disabled={locked}
              onClick={() => setPreview(null)}
            >
              {copy('Back to draft', 'חזור לטיוטה')}
            </button>
          </div>
        </>
      );
    if (draft.needsBrowserSubmit)
      return (
        <>
          <p>
            {enabled
              ? copy(
                  'Secrets and files are entered and submitted in the form, not in chat.',
                  'סודות וקבצים מוזנים ונשלחים בטופס, לא בצ׳אט.',
                )
              : copy(
                  'Chat submission is unavailable for this user.',
                  'הגשה דרך הצ׳אט אינה זמינה למשתמש זה.',
                )}
          </p>
          {enabled && (
            <button
              type="button"
              className="pa302-button pa302-primary pa302-wide"
              disabled={locked || !formCanSubmit(draft.fields) || !!editing}
              onClick={() => onOpenForm(undefined, true)}
            >
              {copy('Review and submit in the form', 'סקירה והגשה בטופס')}
            </button>
          )}
        </>
      );
    if (!review)
      return (
        <>
          <p>
            {draft.readyForReview
              ? copy(
                  'Review the details before continuing.',
                  'בדוק את הפרטים לפני המשך להגשה.',
                )
              : copy(
                  'Complete required fields. Special fields can be completed in the original form.',
                  'השלם את השדות הנדרשים. שדות מיוחדים ניתן למלא בטופס המקורי.',
                )}
          </p>
          <button
            type="button"
            className="pa302-button pa302-primary pa302-wide"
            disabled={locked || !draft.readyForReview || !!editing}
            onClick={approveReview}
          >
            {pending
              ? copy('Checking…', 'בודק…')
              : copy('Confirm details and continue', 'אשר פרטים והמשך')}
          </button>
        </>
      );
    if (native || !enabled)
      return (
        <p>
          {native
            ? copy(
                'The original form is required to submit.',
                'נדרש הטופס המקורי להשלמת ההגשה.',
              )
            : copy(
                'Chat submission is unavailable for this user.',
                'הגשה דרך הצ׳אט אינה זמינה למשתמש זה.',
              )}
        </p>
      );
    return (
      <button
        type="button"
        className="pa302-button pa302-primary pa302-wide"
        disabled={locked || !!editing}
        onClick={prepare}
      >
        {pending
          ? copy('Verifying…', 'מאמת…')
          : copy('Continue to confirmation', 'המשך לאישור הגשה')}
      </button>
    );
  };
  return (
    <section
      className="pa302-draft"
      aria-label={copy('Request draft', 'טיוטת בקשה')}
    >
      <header className="pa302-head">
        <div>
          <h3 dir="auto">{draft.title}</h3>
          <span
            className={`pa302-state ${review || receipt ? 'pa302-good' : ''}`}
          >
            {state}
          </span>
        </div>
        {review && !receipt && !preview && !uncertain && (
          <span
            className="pa302-check"
            aria-label={copy('Details confirmed', 'פרטים אושרו')}
          >
            ✓
          </span>
        )}
      </header>
      <div className="pa302-fields">
        {pages.map(page => {
          const rows = fields.filter(f => f.page === page.index);
          if (!rows.length) return null;
          return (
            <div key={page.index} className="pa302-page">
              <h4 dir="auto">
                {page.title +
                  (page.total > 0
                    ? copy(
                        ` · ${page.filled} of ${page.total}`,
                        ` · ${page.filled} מתוך ${page.total}`,
                      )
                    : '')}
              </h4>
              {rows.map(row)}
            </div>
          );
        })}
      </div>
      {draft.notes?.length > 0 && (
        <ul className="pa302-notes">
          {draft.notes.map(note => (
            <li key={note} dir="auto">
              {note}
            </li>
          ))}
        </ul>
      )}
      {changed && (
        <p role="alert" className="pa302-alert">
          {copy(
            'The draft changed since you reviewed it. Check the marked fields and review it again.',
            'הטיוטה השתנתה מאז שבדקת אותה. בדוק את השדות המסומנים וסקור אותה שוב.',
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="pa302-alert">
          {error}
        </p>
      )}
      {receipt ? (
        <>
          {receipt.unrecorded && (
            <p role="alert" className="pa302-alert">
              {copy(
                'Submitted from the form, but the assistant could not record it. Check My requests before submitting again.',
                'הבקשה הוגשה מהטופס, אבל העוזר לא הצליח לתעד אותה. יש לבדוק ב״הבקשות שלי״ לפני הגשה נוספת.',
              )}
            </p>
          )}
          <TaskStatus
            request={request}
            sessionId={sessionId}
            receipt={receipt}
          />
        </>
      ) : (
        <div className="pa302-footer">
          {footerAction()}
          {!preview && !uncertain && (
            <button
              type="button"
              className="pa302-button pa302-link"
              onClick={() => onOpenForm()}
            >
              {copy('Open the full form', 'פתיחת הטופס המלא')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
