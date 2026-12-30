import { useState, type ReactNode } from 'react';
import { useAiLanguage } from './language';
import { FieldAskForm, formOnly } from './FieldAskForm';
import { RealFieldForm } from './RealFieldForm';
import type { DraftFieldView, RequestDraft } from './types';

/** Filled with the template's real control: objects, lists of them, custom ones. */
const realOnly = (f: DraftFieldView) =>
  f.kind === 'object' || f.kind === 'unknown';

/**
 * The next field to complete, inside the conversation: a one-field mini form, so
 * edits go through /draft/edit like every other one.
 */
export function GuidedNextStep({
  draft,
  sessionId,
  disabled,
  onChange,
  onOpenForm,
  submit,
}: {
  draft: RequestDraft;
  sessionId: string;
  disabled: boolean;
  onChange: (next: RequestDraft) => void;
  onOpenForm: (path?: string, draft?: RequestDraft, review?: boolean) => void;
  /** Sends the finished draft from here. */
  submit?: ReactNode;
}) {
  const { copy } = useAiLanguage();
  const pages = draft.pages ?? [];
  const filled = pages.reduce((n, p) => n + p.filled, 0);
  const total = pages.reduce((n, p) => n + p.total, 0);
  const { repeat } = draft;
  // The real form stays open until it is saved, whatever the draft says meanwhile.
  const [editing, setEditing] = useState<string>();
  // A refused value is asked again like an empty one, and so is an optional
  // field that another one waits for.
  const next = draft.fields
    .filter(
      f =>
        !formOnly(f.kind) &&
        !realOnly(f) &&
        f.path !== repeat?.path &&
        (f.state === 'missing' ||
          f.state === 'invalid' ||
          (f.state === 'optional' &&
            draft.fields.some(
              w => w.state === 'waiting' && w.waitingFor?.includes(f.path),
            ))),
    )
    .sort((a, b) => a.page - b.page)[0];
  // Then each item of a list for more of the same (an extra machine) still
  // missing its own values, asked like the main fields are.
  const items = repeat ? draft.values[repeat.path] : undefined;
  const index =
    !next && repeat && Array.isArray(items)
      ? items.findIndex(
          (it, i) =>
            // The server's view (empty or not allowed), else empty only.
            (
              repeat.open?.[i] ??
              repeat.keys.filter(k => {
                const v = (it as Record<string, unknown> | null)?.[k];
                return v === undefined || v === '';
              })
            ).length > 0,
        )
      : -1;
  const itemFields =
    index >= 0
      ? repeat!.keys.flatMap(k => {
          const main = draft.fields.find(f => f.path === k);
          return main && !formOnly(main.kind)
            ? [
                {
                  ...main,
                  state: 'missing' as const,
                  value: undefined,
                  reason: undefined,
                  waitingFor: undefined,
                  required: true,
                  // Kept: a parent comes from the item, else from the shared value.
                  dependsOn: main.dependsOn ?? [],
                },
              ]
            : [];
        })
      : [];
  // Last, secrets and files: the full form, at that field.
  const open = draft.fields.filter(
    f => f.state !== 'filled' && f.state !== 'optional',
  );
  // What needs its real control is asked here too, in page order.
  const due = open.find(f => realOnly(f) && f.path !== repeat?.path);
  const real =
    draft.fields.find(f => f.path === editing) ??
    (index >= 0 || (next && due && next.page <= due.page) ? undefined : due);
  const inForm = open[0];
  const ask = next ?? (inForm && { ...inForm, state: 'needs-form' as const });
  const titleOf = (path?: string) =>
    draft.fields.find(f => f.path === path)?.title;
  const listTitle = titleOf(repeat?.path);
  const count = (f: DraftFieldView) => {
    const value = draft.values[f.path];
    return Array.isArray(value) ? ` (${value.length})` : '';
  };
  const nextStep = () => {
    if (real)
      return (
        <RealFieldForm
          key={real.path}
          field={real}
          draft={draft}
          sessionId={sessionId}
          disabled={disabled}
          onDraft={saved => {
            setEditing(real.path);
            onChange(saved);
          }}
          onDone={() => setEditing(undefined)}
          onOpenForm={onOpenForm}
        />
      );
    if (itemFields.length)
      return (
        <>
          <span className="platform-ai-guide-eyebrow">
            {listTitle} · {repeat!.item ?? copy('Item', 'פריט')} {index + 1}
          </span>
          <FieldAskForm
            key={`${repeat!.path}.${index}`}
            ask={{ templateRef: draft.templateRef, fields: itemFields }}
            into={{ path: repeat!.path, index }}
            sessionId={sessionId}
            draft={draft}
            disabled={disabled}
            onDraft={onChange}
            onOpenForm={onOpenForm}
          />
          <div className="platform-ai-guide-actions">
            <button type="button" onClick={() => onOpenForm()}>
              {copy('Continue in the full form', 'המשך בטופס המלא')}
            </button>
          </div>
        </>
      );
    if (ask)
      return (
        <>
          <FieldAskForm
            key={ask.path}
            ask={{
              templateRef: draft.templateRef,
              fields: [{ ...ask, required: true, dependsOn: [] }],
            }}
            sessionId={sessionId}
            draft={draft}
            disabled={disabled}
            onDraft={onChange}
            onOpenForm={onOpenForm}
          />
          <div className="platform-ai-guide-actions">
            <button type="button" onClick={() => onOpenForm()}>
              {copy('Continue in the full form', 'המשך בטופס המלא')}
            </button>
          </div>
        </>
      );
    return (
      <div className="platform-ai-guide-complete">
        <strong>
          {copy('All required fields are complete', 'כל שדות החובה מולאו')}
        </strong>
        <p>
          {draft.needsBrowserSubmit
            ? copy(
                'A password or a file is typed only in the form, so submit it there. Nothing has been submitted yet.',
                'סיסמה או קובץ מוזנים רק בטופס, ולכן יש להגיש שם. עדיין לא נשלחה בקשה.',
              )
            : copy('Nothing has been submitted yet.', 'עדיין לא נשלחה בקשה.')}
        </p>
        {!draft.needsBrowserSubmit && submit}
        <button
          type="button"
          onClick={() => onOpenForm(undefined, undefined, true)}
        >
          {copy('Review in the form', 'לבדיקה בטופס')}
        </button>
        {draft.fields.filter(realOnly).map(f => (
          <button
            key={f.path}
            type="button"
            disabled={disabled}
            onClick={() => setEditing(f.path)}
          >
            {count(f) === ' (0)' || f.state === 'optional'
              ? copy('Add', 'הוספה')
              : copy('Edit', 'עריכה')}{' '}
            <bdi>{f.title}</bdi>
            {count(f)}
          </button>
        ))}
      </div>
    );
  };
  return (
    <section
      className="platform-ai-guide"
      aria-label={copy('Complete request details', 'השלמת פרטי בקשה')}
    >
      <div className="platform-ai-guide-head">
        <div>
          <span className="platform-ai-guide-eyebrow">
            {copy('Request assistant', 'עוזר הבקשה')}
          </span>
          <strong>{draft.title}</strong>
        </div>
        <span className="platform-ai-guide-count" dir="ltr">
          {filled}/{total}
        </span>
      </div>
      <div
        className="platform-ai-guide-track"
        role="progressbar"
        aria-label={copy('Required fields completed', 'שדות חובה שהושלמו')}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, total)}
        aria-valuenow={filled}
      >
        <span style={{ width: `${total ? (filled / total) * 100 : 100}%` }} />
      </div>
      {nextStep()}
    </section>
  );
}
