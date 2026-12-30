import { useState } from 'react';
import { useAiLanguage } from './language';
import type { RequestDraft, SubmissionReceipt } from './types';

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** What will be sent, as a list of names and values, to any depth. */
function Values({
  values,
  titles = {},
}: {
  values: Record<string, unknown>;
  titles?: Record<string, string>;
}) {
  const { copy } = useAiLanguage();
  const plain = (v: unknown) => {
    if (typeof v === 'boolean') return v ? copy('Yes', 'כן') : copy('No', 'לא');
    return String(v ?? '');
  };
  return (
    <dl>
      {Object.entries(values).map(([key, value]) => {
        const title = titles[key] ?? key.replace(/_/g, ' ');
        const items = Array.isArray(value) ? value : [value];
        if (items.some(isObject))
          return items.map((item, i) => (
            <div key={`${key}.${i}`} className="platform-ai-submit-group">
              <dt>
                <bdi>{Array.isArray(value) ? `${title} ${i + 1}` : title}</bdi>
              </dt>
              <dd>{isObject(item) ? <Values values={item} /> : plain(item)}</dd>
            </div>
          ));
        return (
          <div key={key}>
            <dt>
              <bdi>{title}</bdi>
            </dt>
            <dd>
              <bdi>{items.map(plain).join(', ')}</bdi>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * Sends a finished draft from the chat: the server checks it again and shows
 * what it will send, and only the user's own second click sends it.
 */
export function SubmitDraft({
  request,
  draft,
  sessionId,
  disabled,
  onDraft,
  onSubmitted,
  onUncertain,
}: {
  request: (path: string, body?: unknown) => Promise<unknown>;
  draft: RequestDraft;
  sessionId: string;
  disabled: boolean;
  /** Checked again, the draft is no longer what it was. */
  onDraft: (draft: RequestDraft) => void;
  onSubmitted: (receipt: SubmissionReceipt) => void;
  /** It may or may not have been sent: it must not be sent again. */
  onUncertain: () => void;
}) {
  const { copy } = useAiLanguage();
  const [preview, setPreview] = useState<{
    confirmationToken: string;
    summary: { values: Record<string, unknown> };
  }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [formOnly, setFormOnly] = useState(false);

  const run = async (step: () => Promise<void>, failed: () => void) => {
    setPending(true);
    setError('');
    try {
      await step();
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setPreview(undefined);
      if (code === 'official_form_required') setFormOnly(true);
      else if (code === 'draft_changed') {
        setError(
          copy(
            'Something changed since the draft was filled in. Nothing was submitted; check it and try again.',
            'משהו השתנה מאז מילוי הטיוטה. לא הוגש דבר; יש לבדוק אותה ולנסות שוב.',
          ),
        );
        onDraft((e as unknown as { draft: RequestDraft }).draft);
      } else failed();
    } finally {
      setPending(false);
    }
  };
  const prepare = () =>
    run(
      async () => {
        await request('/draft/review', { sessionId });
        setPreview(
          (await request('/draft/submit/prepare', { sessionId })) as never,
        );
      },
      () =>
        setError(
          copy(
            'Could not prepare the request; nothing was submitted. Try again, or submit it in the form.',
            'לא ניתן היה להכין את הבקשה; לא הוגש דבר. אפשר לנסות שוב, או להגיש בטופס.',
          ),
        ),
    );
  const submit = () =>
    run(
      async () => {
        let sent;
        try {
          sent = (await request('/draft/submit', {
            sessionId,
            confirmationToken: preview!.confirmationToken,
          })) as { submission: SubmissionReceipt };
        } catch (e) {
          const code = e instanceof Error ? e.message : '';
          // The server says nothing was sent. Anything else may have been.
          if (!['submission_blocked', 'draft_changed'].includes(code)) {
            onUncertain();
            return;
          }
          throw e;
        }
        onSubmitted(sent.submission);
      },
      () =>
        setError(
          copy(
            'Nothing was submitted: the confirmation expired or was refused. Press Submit request again.',
            'לא הוגש דבר: תוקף האישור פג או שהבקשה נדחתה. יש ללחוץ שוב על הגשת הבקשה.',
          ),
        ),
    );

  if (formOnly)
    return (
      <p role="status">
        {copy(
          'This template can only be submitted in its form.',
          'את התבנית הזאת אפשר להגיש רק בטופס שלה.',
        )}
      </p>
    );
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {preview ? (
        <section
          className="platform-ai-submit-summary"
          aria-label={copy('Request summary', 'סיכום הבקשה')}
        >
          <Values
            values={preview.summary.values}
            titles={Object.fromEntries(
              draft.fields.map(f => [f.path, f.title]),
            )}
          />
          <p>
            {copy(
              'Submitting sends the request for the usual approval.',
              'ההגשה שולחת את הבקשה לתהליך האישור הרגיל.',
            )}
          </p>
          <div className="platform-ai-guide-actions">
            <button
              type="button"
              className="platform-ai-guide-primary"
              disabled={pending || disabled}
              onClick={submit}
            >
              {pending
                ? copy('Submitting…', 'בהגשה…')
                : copy('Confirm and submit', 'אישור והגשה')}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setPreview(undefined)}
            >
              {copy('Cancel', 'ביטול')}
            </button>
          </div>
        </section>
      ) : (
        <div className="platform-ai-guide-actions">
          <button
            type="button"
            className="platform-ai-guide-primary"
            disabled={pending || disabled}
            onClick={prepare}
          >
            {pending
              ? copy('Checking…', 'בבדיקה…')
              : copy('Submit request', 'הגשת הבקשה')}
          </button>
        </div>
      )}
    </>
  );
}
