import { useState } from 'react';
import { useAiLanguage } from './language';
import { FieldAskForm, formOnly } from './FieldAskForm';
import type { RequestDraft } from './types';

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
}: {
  draft: RequestDraft;
  sessionId: string;
  disabled: boolean;
  onChange: (next: RequestDraft) => void;
  onOpenForm: (path?: string) => void;
}) {
  const { copy } = useAiLanguage();
  const pages = draft.pages ?? [];
  const filled = pages.reduce((n, p) => n + p.filled, 0);
  const total = pages.reduce((n, p) => n + p.total, 0);
  const { repeat, list } = draft;
  const [adding, setAdding] = useState<number>();
  // A refused value is asked again like an empty one, and so is an optional
  // field that another one waits for. The list is asked item by item below.
  const next = draft.fields
    .filter(
      f =>
        !formOnly(f.kind) &&
        f.path !== repeat?.path &&
        f.path !== list?.path &&
        (f.state === 'missing' ||
          (f.state === 'invalid' && f.kind !== 'unknown') ||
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
  // A list whose items have their own fields: the first, any unfinished one, or
  // one more when asked for.
  const listItems = list ? draft.values[list.path] : undefined;
  const count = Array.isArray(listItems) ? listItems.length : 0;
  const openItem = list ? list.open.findIndex(o => o.length) : -1;
  const needsFirst =
    !count &&
    draft.fields.some(f => f.path === list?.path && f.state !== 'optional');
  let listIndex = -1;
  if (!next && list) {
    if (openItem >= 0) listIndex = openItem;
    else if (needsFirst || adding === count) listIndex = count;
  }
  // Last, what the chat has no control for: the full form, at that field.
  const inForm = draft.fields.find(
    f => f.state !== 'filled' && f.state !== 'optional',
  );
  const ask = next ?? (inForm && { ...inForm, state: 'needs-form' as const });
  const titleOf = (path?: string) =>
    draft.fields.find(f => f.path === path)?.title;
  const listTitle = titleOf(repeat?.path);
  const itemName = list?.item ?? copy('Item', 'פריט');
  const addAnother = list && (
    <button type="button" disabled={disabled} onClick={() => setAdding(count)}>
      {copy(`Add another: ${itemName}`, `הוספה: ${itemName}`)}
    </button>
  );
  const nextStep = () => {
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
    if (list && listIndex >= 0)
      return (
        <>
          <span className="platform-ai-guide-eyebrow">
            {titleOf(list.path)} · {itemName} {listIndex + 1}
          </span>
          <FieldAskForm
            key={`${list.path}.${listIndex}`}
            ask={{
              templateRef: draft.templateRef,
              fields: list.fields.map(f => ({
                ...f,
                dependsOn: f.dependsOn ?? [],
              })),
            }}
            into={{ path: list.path, index: listIndex }}
            sessionId={sessionId}
            draft={draft}
            disabled={disabled}
            onDraft={onChange}
            onOpenForm={onOpenForm}
          />
          <div className="platform-ai-guide-actions">
            {listIndex === count && count > 0 && (
              <button type="button" onClick={() => setAdding(undefined)}>
                {copy('Cancel', 'ביטול')}
              </button>
            )}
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
          {copy(
            'Review and submit it in the form. Nothing has been submitted yet.',
            'יש לבדוק ולהגיש בטופס. עדיין לא נשלחה בקשה.',
          )}
        </p>
        {list && (
          <p>
            {titleOf(list.path)}: {count}
          </p>
        )}
        <button type="button" onClick={() => onOpenForm()}>
          {copy('Review and submit', 'לבדיקה ולהגשה')}
        </button>
        {addAnother}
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
