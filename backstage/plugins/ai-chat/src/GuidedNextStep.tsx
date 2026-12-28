import { useAiLanguage } from './language';
import { FieldAskForm, formOnly } from './FieldAskForm';
import type { RequestDraft } from './types';

/**
 * The next missing field, inside the conversation: a one-field mini form, so
 * edits go through /draft/edit like every other one.
 */
export function GuidedNextStep({
  draft,
  sessionId,
  disabled,
  onChange,
  onOpenDraft,
  onOpenForm,
}: {
  draft: RequestDraft;
  sessionId: string;
  disabled: boolean;
  onChange: (next: RequestDraft) => void;
  onOpenDraft: () => void;
  onOpenForm: (path?: string) => void;
}) {
  const { copy } = useAiLanguage();
  const pages = draft.pages ?? [];
  const filled = pages.reduce((n, p) => n + p.filled, 0);
  const total = pages.reduce((n, p) => n + p.total, 0);
  const next = draft.fields
    .filter(f => f.state === 'missing' && !formOnly(f.kind))
    .sort((a, b) => a.page - b.page)[0];
  // Then each item of a list for more of the same (an extra machine) still
  // missing its own values, asked like the main fields are.
  const repeat = draft.repeat;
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
  const listTitle =
    repeat && draft.fields.find(f => f.path === repeat.path)?.title;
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
            <button type="button" onClick={onOpenDraft}>
              {copy('Show full draft', 'הצג טיוטה מלאה')}
            </button>
          </div>
        </>
      );
    if (next)
      return (
        <>
          <FieldAskForm
            key={next.path}
            ask={{
              templateRef: draft.templateRef,
              fields: [{ ...next, required: true, dependsOn: [] }],
            }}
            sessionId={sessionId}
            draft={draft}
            disabled={disabled}
            onDraft={onChange}
            onOpenForm={onOpenForm}
          />
          <div className="platform-ai-guide-actions">
            <button type="button" onClick={onOpenDraft}>
              {copy('Show full draft', 'הצג טיוטה מלאה')}
            </button>
          </div>
        </>
      );
    return (
      <div className="platform-ai-guide-complete">
        <strong>
          {draft.readyForReview
            ? copy('All required fields are complete', 'כל שדות החובה מולאו')
            : copy('Some fields need a look', 'יש שדות שדורשים בדיקה')}
        </strong>
        <p>
          {draft.readyForReview
            ? copy(
                'Review the draft. No request has been submitted.',
                'עבור לסקירת הטיוטה. לא נשלחה בקשה ולא הופעל שום שירות.',
              )
            : copy(
                'The draft shows what is left.',
                'בטיוטה מוצג מה נשאר להשלים.',
              )}
        </p>
        <button type="button" onClick={onOpenDraft}>
          {copy('Open draft', 'עבור לטיוטה')}
        </button>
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
