import { useAiLanguage } from './language';
import { useEffect, useRef, useState } from 'react';
import { RequestTracker, type OperationRequest } from './OperationsV300';
type Scalar = string | number | boolean;
type Field = {
  path: string;
  title: string;
  type: string;
  required: boolean;
  uiField?: string;
  dependsOn?: string[];
  enum?: Scalar[];
  state: string;
};
type Draft = { templateRef: string; title: string; readyForReview: boolean };
type Review = { fingerprint: string; confirmedAt: string };
type Receipt = { taskId: string; templateRef: string; submittedAt: string };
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
type Data = Draft & {
  fields: Field[];
  values: Record<string, Scalar>;
  issues: string[];
  missingFields: string[];
  checkedAt?: string;
};
type Option = { value: Scalar; label: string };
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const scalar = (v: unknown): v is Scalar =>
  typeof v === 'string' ||
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v));
const own = (o: object, k: string) =>
  Object.prototype.hasOwnProperty.call(o, k);
const display = (v: Scalar, copy: (en: string, he: string) => string) =>
  typeof v === 'boolean'
    ? v
      ? copy('Yes', 'כן')
      : copy('No', 'לא')
    : String(v);
const formLink = (ref: string) =>
  /^template:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref) && !ref.includes('..')
    ? '/create/templates/' + ref.slice(9)
    : '/create';
export function matchesPreview(draft: Data, preview: Preview): boolean {
  if (
    !preview?.summary ||
    preview.summary.templateRef !== draft.templateRef ||
    !preview.summary.values ||
    typeof preview.summary.values !== 'object'
  )
    return false;
  const flat: Record<string, Scalar> = Object.create(null);
  let good = true;
  function walk(v: unknown, path: string, depth: number) {
    if (depth > 20) {
      good = false;
      return;
    }
    if (scalar(v)) {
      if (!path || own(flat, path)) good = false;
      else flat[path] = v;
      return;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      good = false;
      return;
    }
    for (const [k, value] of Object.entries(v)) {
      if (
        !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(k) ||
        ['__proto__', 'constructor', 'prototype'].includes(k)
      ) {
        good = false;
        continue;
      }
      walk(value, path ? path + '.' + k : k, depth + 1);
    }
  }
  walk(preview.summary.values, '', 0);
  return (
    good &&
    Object.keys(flat).length === Object.keys(draft.values).length &&
    Object.entries(draft.values).every(
      ([k, v]) => own(flat, k) && flat[k] === v,
    )
  );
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
  const [status, setStatus] = useState(''),
    [failed, setFailed] = useState(false),
    [cycle, setCycle] = useState(0);
  useEffect(() => {
    if (!sessionId) return;
    let live = true,
      busy = false,
      done = false;
    const started = Date.now();
    setStatus('');
    setFailed(false);
    const poll = async () => {
      if (!live || busy || done || document.hidden) return;
      if (Date.now() - started >= 300000) {
        done = true;
        return;
      }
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
        className={
          'pa302-status ' +
          (status === 'failed'
            ? 'pa302-bad'
            : status === 'completed'
            ? 'pa302-good'
            : '')
        }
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
          href={'/create/tasks/' + encodeURIComponent(receipt.taskId)}
        >
          {copy('Open Scaffolder task', 'למשימת Scaffolder') + ' '}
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
export function DraftWorkspaceV302<D extends Draft, R extends Review>({
  request,
  draft: base,
  review,
  sessionId,
  enabled,
  disabled,
  receipt,
  onSubmission,
  onChange,
  onBusy,
}: {
  request: OperationRequest;
  draft: D;
  review: R | null;
  sessionId?: string;
  enabled: boolean;
  disabled: boolean;
  receipt: Receipt | null;
  onSubmission: (r: Receipt) => void;
  onChange: (draft: D, review: R | null) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { copy } = useAiLanguage();
  const draft = base as D & Data;
  const [editing, setEditing] = useState<string | null>(null),
    [input, setInput] = useState(''),
    [options, setOptions] = useState<Option[]>([]),
    [loading, setLoading] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [preview, setPreview] = useState<Preview | null>(null),
    [expiry, setExpiry] = useState(0),
    [native, setNative] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const guard = useRef(false),
    active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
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
    if (!preview) return;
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
  }, [preview, expiry]);
  const field = draft.fields?.find(f => f.path === editing);
  useEffect(() => {
    if (!field || field.uiField !== 'DynamicSelect' || !sessionId) return;
    let live = true;
    setLoading(true);
    setOptions([]);
    const query = new URLSearchParams({ sessionId, fieldName: field.path });
    void request('/draft/options?' + query.toString())
      .then(v => {
        if (!live) return;
        const o = object(v);
        const list = Array.isArray(o.options) ? o.options : [];
        setOptions(
          list.flatMap(x => {
            const y = object(x);
            return scalar(y.value)
              ? [
                  {
                    value: y.value,
                    label:
                      typeof y.label === 'string' ? y.label : String(y.value),
                  },
                ]
              : [];
          }),
        );
        if (o.needsInput)
          setError(
            copy(
              'Complete dependent fields first.',
              'יש להשלים תחילה את השדות שבהם הבחירה תלויה.',
            ),
          );
      })
      .catch(() => {
        if (live)
          setError(
            copy(
              'Options are unavailable.',
              'לא ניתן לטעון את האפשרויות כרגע.',
            ),
          );
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [
    editing,
    sessionId,
    draft.checkedAt,
    request,
    field?.uiField,
    field?.path,
  ]);
  async function run(fn: () => Promise<void>, fallback: string) {
    if (guard.current || disabled || !sessionId || uncertain) return;
    guard.current = true;
    setPending(true);
    setError('');
    onBusy?.(true);
    try {
      await fn();
    } catch (e) {
      if (active.current)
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
    const data = object(raw),
      next = object(data.draft),
      r = object(data.review);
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
      onChange(next as unknown as D, expectReview ? (r as unknown as R) : null);
      setEditing(null);
      setPreview(null);
    }
  }
  function startEdit(f: Field) {
    setError('');
    setPreview(null);
    setOptions([]);
    setLoading(f.uiField === 'DynamicSelect');
    setInput(own(draft.values, f.path) ? String(draft.values[f.path]) : '');
    setEditing(f.path);
  }
  const choiceOptions =
    field?.uiField === 'DynamicSelect'
      ? options
      : field?.enum?.map(v => ({ value: v, label: display(v, copy) })) ??
        (field?.type === 'boolean'
          ? [
              { value: true, label: copy('Yes', 'כן') },
              { value: false, label: copy('No', 'לא') },
            ]
          : null);
  function save(clear = false) {
    if (!field) return;
    let value: Scalar = input;
    if (!clear && choiceOptions) {
      const item = choiceOptions.find(o => String(o.value) === input);
      if (!item) {
        setError(copy('Choose a value from the list.', 'בחר ערך מהרשימה.'));
        return;
      }
      value = item.value;
    } else if (!clear && ['integer', 'number'].includes(field.type)) {
      if (
        !input.trim() ||
        !Number.isFinite(Number(input)) ||
        (field.type === 'integer' && !Number.isInteger(Number(input)))
      ) {
        setError(copy('Enter a valid number.', 'הזן מספר תקין.'));
        return;
      }
      value = Number(input);
    }
    void run(
      async () =>
        applyResult(
          await request('/draft/edit', {
            sessionId,
            ...(clear
              ? { clearFields: [field.path] }
              : { values: { [field.path]: value } }),
          }),
          false,
        ),
      copy(
        'Could not save the field. Check its value and permissions.',
        'לא ניתן לשמור את השדה. בדוק את הערך וההרשאות.',
      ),
    );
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
          ),
          r = object(out.submission);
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
  const fields = Array.isArray(draft.fields) ? draft.fields : [];
  const facts = object(draft.values);
  const missing = fields.filter(f => f.required && f.state !== 'filled').length;
  const state = receipt
    ? copy('Task created', 'משימה נוצרה')
    : preview
    ? copy('Final confirmation', 'אישור סופי')
    : review
    ? copy('Details confirmed', 'פרטים אושרו')
    : draft.readyForReview
    ? copy('Ready for review', 'מוכנה לסקירה')
    : missing
    ? copy('Missing', 'חסרים') + missing + copy('Fields', 'שדות')
    : copy('Incomplete', 'דורשת השלמה');
  return (
    <section
      className="pa302-draft"
      aria-label={copy('Request draft', 'טיוטת בקשה')}
    >
      <header className="pa302-head">
        <div>
          <h3 dir="auto">{draft.title}</h3>
          <span
            className={'pa302-state ' + (review || receipt ? 'pa302-good' : '')}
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
        {fields.map(f => (
          <div key={f.path} className="pa302-field">
            <div className="pa302-row">
              <div className="pa302-label">
                <span dir="auto">{f.title || f.path}</span>
                {f.required && f.state !== 'filled' && (
                  <small>{copy('Required', 'חובה')}</small>
                )}
              </div>
              <span className="pa302-value" dir="auto">
                {f.state === 'unsupported'
                  ? copy('In the original form', 'בטופס המקורי')
                  : own(facts, f.path) && scalar(facts[f.path])
                  ? display(facts[f.path] as Scalar, copy)
                  : f.required
                  ? copy('Empty', 'לא מולא')
                  : copy('Empty (optional)', 'לא מולא (אופציונלי)')}
              </span>
              {f.state !== 'unsupported' &&
                !receipt &&
                !preview &&
                !uncertain && (
                  <button
                    className="pa302-button pa302-edit"
                    type="button"
                    disabled={locked}
                    aria-label={copy('Edit', 'ערוך') + f.title}
                    onClick={() => startEdit(f)}
                  >
                    {copy('Edit', 'ערוך')}
                  </button>
                )}
            </div>
            {editing === f.path && !receipt && (
              <div className="pa302-editor">
                {choiceOptions ? (
                  <select
                    aria-label={f.title}
                    value={input}
                    disabled={locked || loading}
                    onChange={e => setInput(e.target.value)}
                  >
                    <option value="" disabled>
                      {loading
                        ? copy('Loading…', 'טוען…')
                        : copy('Select an option', 'בחר אפשרות')}
                    </option>
                    {choiceOptions.map(o => (
                      <option key={String(o.value)} value={String(o.value)}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label={f.title}
                    type={
                      ['integer', 'number'].includes(f.type) ? 'number' : 'text'
                    }
                    value={input}
                    maxLength={500}
                    disabled={locked}
                    onChange={e => setInput(e.target.value)}
                  />
                )}
                <div className="pa302-actions">
                  <button
                    className="pa302-button pa302-primary"
                    type="button"
                    disabled={locked || loading || input === ''}
                    onClick={() => save()}
                  >
                    {copy('Save', 'שמור')}
                  </button>
                  <button
                    className="pa302-button pa302-secondary"
                    type="button"
                    disabled={locked}
                    onClick={() => setEditing(null)}
                  >
                    {copy('Cancel', 'ביטול')}
                  </button>
                  {!f.required && own(facts, f.path) && (
                    <button
                      className="pa302-button pa302-link"
                      type="button"
                      disabled={locked}
                      onClick={() => save(true)}
                    >
                      {copy('Clear', 'נקה')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="pa302-alert">
          {error}
        </p>
      )}
      {receipt ? (
        <TaskStatus request={request} sessionId={sessionId} receipt={receipt} />
      ) : (
        <div className="pa302-footer">
          {uncertain ? (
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
          ) : preview ? (
            <>
              <div className="pa302-confirm">
                <strong>
                  {copy('Submit the request?', 'להגיש את הבקשה?')}
                </strong>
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
                      ? ' · ' + preview.summary.resourceType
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
          ) : !review ? (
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
          ) : native || !enabled ? (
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
          ) : (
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
          )}
          {!preview && !uncertain && (
            <a className="pa302-native" href={formLink(draft.templateRef)}>
              {copy('Open original form', 'פתח טופס מקורי')}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
