import { useAiLanguage } from './language';
import { DraftWorkspaceV302 } from './DraftWorkspaceV302';
import { DraftFullForm } from './DraftFullForm';
import './DraftWorkspaceV302.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import './chat.css';
import {
  PlatformEvidenceCard,
  type PlatformCard,
} from './PlatformEvidenceCardV260';
import { ChatMessageContent, VerifiedSource } from './ChatMessageContent';
import { FieldAskForm } from './FieldAskForm';
import type {
  DraftReview,
  FieldAsk,
  RequestDraft,
  SubmissionReceipt,
} from './types';
import { GuidedNextStep } from './GuidedNextStep';
import { PlatformBrandTile } from './PlatformBrandTile';
import { ChatHistory } from './ChatHistory';

type ChatMessage = {
  ask?: FieldAsk;
  role: 'user' | 'assistant';
  content: string;
  tools?: string[];

  view?: PlatformCard;
};
/**
 * The open conversation's id, so a reload or reopening the drawer continues
 * it. Only the id: the conversation itself is on the server, readable by its
 * owner alone, so another user in this browser just gets a 404 and a new chat.
 */
const CURRENT_KEY = 'platform-ai-conversation';
const remember = (id?: string) => {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch {
    /* storage blocked: the chat still works, it just will not resume */
  }
};
/**
 * A form submission the assistant's server could not record. Kept in this
 * browser so a reload still shows it and the draft isn't submitted again.
 * Holds only the task id and template ref, never a value.
 */
const unrecordedKey = (id: string) => `platform-ai-unrecorded:${id}`;
const keepUnrecorded = (id: string, receipt: SubmissionReceipt) => {
  try {
    localStorage.setItem(unrecordedKey(id), JSON.stringify(receipt));
  } catch {
    /* storage blocked: shown until the page reloads */
  }
};
const readUnrecorded = (id: string): SubmissionReceipt | null => {
  try {
    const r = JSON.parse(localStorage.getItem(unrecordedKey(id)) ?? 'null');
    return typeof r?.taskId === 'string' && typeof r.templateRef === 'string'
      ? { ...r, unrecorded: true }
      : null;
  } catch {
    return null;
  }
};
type Reply = {
  ask?: FieldAsk;
  reply: string;
  sessionId: string;
  toolsUsed: string[];
  draft?: RequestDraft | null;
  review?: DraftReview | null;

  view?: PlatformCard;
};

// A minimal, safe formatter. Text stays escaped by React; no HTML injection,
// Markdown libraries or dangerouslySetInnerHTML required.

function contextPrompt(
  path: string,
  copy: (english: string, hebrew: string) => string,
): { label: string; text: string } | null {
  const request = path.match(/\/requests\/(\d{1,10})(?:\/|$)/);
  if (request) {
    const id = Number(request[1]);
    if (id > 0 && id < 2147483648)
      return {
        label: copy('Diagnose request', 'אבחון הבקשה'),
        text: copy(`Why did request ${id} fail?`, `למה בקשה ${id} נכשלה?`),
      };
  }
  const entity = path.match(
    /\/catalog\/([a-z0-9._-]+)\/resource\/([a-z0-9._-]+)(?:\/|$)/i,
  );
  if (entity)
    return {
      label: copy('Resource status', 'מצב המשאב'),
      text: copy(
        `Describe resource:${entity[1]}/${entity[2]}`,
        `פרטים על resource:${entity[1]}/${entity[2]}`,
      ),
    };
  return null;
}
function MessageBody({ text }: { text: string }) {
  return <ChatMessageContent text={text} />;
} // platform-ai-v260-ui

const suggestions = (copy: (english: string, hebrew: string) => string) => [
  {
    name: copy('Failed requests', 'בקשות שנכשלו'),
    text: copy('Show my failed requests', 'הצגת הבקשות שלי שנכשלו'),
  },
  {
    name: copy('Discover services', 'גילוי שירותים'),
    text: copy(
      'Which templates are available to me?',
      'אילו Templates זמינים לי כרגע?',
    ),
  },
  {
    name: copy('Request draft', 'טיוטת בקשה'),
    text: copy(
      'Draft a Demo Resource named test-123. Which fields are missing?',
      'טיוטת Demo Resource בשם test-123. אילו שדות חסרים?',
    ),
  },
  {
    name: copy('Dependent fields', 'שדות תלויים'),
    text: copy(
      'Draft coordinate-demo and show the first selection field.',
      'טיוטת coordinate-demo והצגת שדה הבחירה הראשון.',
    ),
  },
];

/** Ephemeral in-memory chat: never fetches historical sessions or uses browser storage. */
export function AiChatPage({ compact = false }: { compact?: boolean } = {}) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef),
    api = useApi(fetchApiRef);
  const operationRequestV300 = useCallback(
    async (path: string, body?: unknown) => {
      const endpoint = await discovery.getBaseUrl('ai-chat');
      const response = await api.fetch(
        endpoint + path,
        body === undefined
          ? undefined
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              // Draft routes answer in the chosen language; the other
              // operations routes take their body as is.
              body: JSON.stringify(
                path.startsWith('/draft/')
                  ? { ...(body as object), language: copy('en', 'he') }
                  : body,
              ),
            },
      );
      const data = await response.json();
      if (!response.ok && data?.error === 'draft_changed')
        throw Object.assign(Error('draft_changed'), { draft: data.draft });
      if (!response.ok)
        throw Error(
          data?.error === 'official_form_required'
            ? 'official_form_required'
            : data?.code === 'submission_blocked'
            ? 'submission_blocked'
            : data?.code === 'submission_uncertain'
            ? 'submission_uncertain'
            : 'operation_unavailable',
        );
      return data;
    },
    [api, discovery, copy],
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [locationPath, setLocationPath] = useState(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname,
  );
  const [pendingQuestion, setPendingQuestion] = useState('');
  const currentContext = contextPrompt(locationPath, copy);
  const [activePanel, setActivePanel] = useState<'chat' | 'draft' | 'history'>(
    'chat',
  );
  // A saved conversation that ended in a submission attempt cannot take more
  // messages (the server refuses them); New chat starts the next one.
  const [closed, setClosed] = useState(false);
  const [requestDraft, setRequestDraft] = useState<RequestDraft | null>(null);
  const [review, setReview] = useState<DraftReview | null>(null);
  const [submissionEnabled, setSubmissionEnabled] = useState(false);
  const [submission, setSubmission] = useState<SubmissionReceipt | null>(null);
  const [formMode, setFormMode] = useState<'edit' | 'submit' | null>(null);
  // Between prepare and record nothing else may change the draft: the chat
  // and its controls wait while the form submits.
  const formSubmitting = formMode === 'submit';
  // A save or submit in flight in the form: no leaving it for another chat.
  const [formBusy, setFormBusy] = useState(false);
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const session = useRef<string | undefined>(undefined);
  const transcript = useRef<HTMLElement | null>(null);
  const composer = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const update = () => setLocationPath(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    const interval = window.setInterval(update, 1500);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('popstate', update);
      window.removeEventListener('hashchange', update);
    };
  }, []);
  useEffect(() => {
    if (activePanel !== 'chat') return;
    const element = transcript.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, busy, activePanel]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const endpoint = await discovery.getBaseUrl('ai-chat');
        const response = await api.fetch(`${endpoint}/capabilities`);
        if (response.ok) {
          const json = (await response.json()) as {
            submissionEnabled?: boolean;
          };
          if (active) setSubmissionEnabled(json.submissionEnabled === true);
        }
      } catch {
        /* Fail closed. */
      }
    })();
    return () => {
      active = false;
    };
  }, [api, discovery]);
  // New chat keeps the current conversation: it is saved, under History.
  const reset = useCallback(() => {
    if (busy || formBusy) return;
    session.current = undefined;
    remember(undefined);
    setMessages([]);
    setActivePanel('chat');
    setDraft('');
    setError('');
    setRequestDraft(null);
    setReview(null);
    setSubmission(null);
    setFormMode(null);
    setClosed(false);
    composer.current?.focus();
  }, [busy, formBusy]);
  // Show a saved conversation, half-finished draft included, and continue it.
  const open = useCallback(
    async (id: string, quiet = false) => {
      try {
        const base = await discovery.getBaseUrl('ai-chat');
        const r = await api.fetch(
          `${base}/conversations/${encodeURIComponent(id)}?language=${copy(
            'en',
            'he',
          )}`,
        );
        if (r.status === 404) {
          remember(undefined);
          if (!quiet)
            setError(
              copy(
                'That conversation is no longer available.',
                'השיחה הזאת כבר לא זמינה.',
              ),
            );
          return;
        }
        if (!r.ok) throw new Error(String(r.status));
        const data = await r.json();
        session.current = id;
        remember(id);
        setMessages(
          (Array.isArray(data.transcript) ? data.transcript : []).map(
            (m: ChatMessage) => ({
              role: m.role,
              content: m.content,
              tools: m.tools,
              view: m.view,
              ask: m.ask,
            }),
          ),
        );
        setRequestDraft(data.draft ?? null);
        setReview(data.review ?? null);
        setSubmission(data.submission ?? readUnrecorded(id));
        setFormMode(null);
        setClosed(data.submitted === true);
        setError('');
        setActivePanel('chat');
      } catch {
        if (!quiet)
          setError(
            copy('Could not open the conversation.', 'לא ניתן לפתוח את השיחה.'),
          );
      }
    },
    [api, discovery, copy],
  );
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(CURRENT_KEY);
    } catch {
      /* no storage */
    }
    if (stored) void open(stored, true);
    // Once, on mount: later opens come from History.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const send = useCallback(async () => {
    const message = draft.trim();
    if (
      !message ||
      busy ||
      submission ||
      closed ||
      formSubmitting ||
      message.length > 2000
    )
      return;
    setBusy(true);
    setPendingQuestion(
      /(?:למה|אבחן|diagnos|why)/i.test(message)
        ? copy('Requesting diagnosis from Pluto…', 'מבקש אבחון מ־Pluto…')
        : copy('Waiting for Backstage…', 'ממתין לתשובת Backstage…'),
    );
    setError('');
    setDraft('');
    setMessages(prev => [...prev, { role: 'user', content: message }]);
    try {
      const endpoint = await discovery.getBaseUrl('ai-chat');

      const stream = true;
      const response = await api.fetch(
        `${endpoint}/${stream ? 'chat/stream' : 'chat'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message,
            sessionId: session.current,
            language: copy('en', 'he'),
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          response.status === 410
            ? copy(
                'This conversation is no longer available. Start a new chat.',
                'השיחה כבר לא זמינה. התחילו שיחה חדשה.',
              )
            : response.status === 409
            ? copy(
                'Still answering your previous message. Try again in a moment.',
                'עדיין עונה להודעה הקודמת. נסו שוב בעוד רגע.',
              )
            : copy(
                `Request failed (HTTP ${response.status})`,
                `שגיאת תקשורת (HTTP ${response.status})`,
              ),
        );
      let payload: Reply;
      if (stream) {
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Streaming unavailable');
        const decode = new TextDecoder();
        let buffer = '';
        let size = 0;
        let completed: Reply | undefined;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 262144)
            throw new Error('Streaming response exceeded limit');
          buffer += decode.decode(value, { stream: true });
          let idx = buffer.indexOf('\n');
          while (idx !== -1) {
            const line = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 1);
            if (line.trim()) {
              const event = JSON.parse(line) as {
                type: string;
                label?: string;
                message?: string;
                payload?: Reply;
              };
              if (event.type === 'progress' && typeof event.label === 'string')
                setPendingQuestion(event.label.slice(0, 100));
              if (event.type === 'result' && event.payload)
                completed = event.payload;
              if (event.type === 'error')
                throw new Error(
                  event.message ||
                    copy('Diagnosis unavailable', 'אבחון לא זמין'),
                );
            }
            idx = buffer.indexOf('\n');
          }
        }
        if (!completed) throw new Error('No diagnostic result received');
        payload = completed;
      } else payload = await response.json();
      if (
        !payload ||
        typeof payload.reply !== 'string' ||
        typeof payload.sessionId !== 'string'
      )
        throw new Error(
          copy('Invalid server response', 'תשובה לא תקינה מהשרת'),
        );
      session.current = payload.sessionId;
      remember(payload.sessionId);
      setRequestDraft(payload.draft ?? null);
      setReview(payload.review ?? null);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: payload.reply,
          tools: Array.isArray(payload.toolsUsed) ? payload.toolsUsed : [],
          view: payload.view,
          ask: payload.ask,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : copy('Could not send the message', 'לא ניתן לשלוח הודעה'),
      );
    } finally {
      setBusy(false);
      setPendingQuestion('');
    }
  }, [draft, busy, submission, closed, formSubmitting, discovery, api, copy]);
  const chooseSuggestion = (value: string) => {
    setActivePanel('chat');
    setDraft(value);
    window.requestAnimationFrame(() => composer.current?.focus());
  };
  // ponytail: the real form always opens on its first page (the alpha
  // Stepper takes no start page), so `path` is not used yet.
  const openForm = (_path?: string, review?: boolean) => {
    // A submit in flight must not be unmounted by a switch of form.
    if (!requestDraft || !session.current || submission || formBusy) return;
    setFormMode(review && requestDraft.needsBrowserSubmit ? 'submit' : 'edit');
    setActivePanel('draft');
  };
  const lastAsk = messages[messages.length - 1]?.ask;
  const activeAsk =
    requestDraft &&
    !submission &&
    !closed &&
    lastAsk?.templateRef === requestDraft.templateRef
      ? lastAsk
      : undefined;
  return (
    <div className={`platform-ai${compact ? ' platform-ai-compact' : ''}`}>
      <div
        className="platform-ai-view-tabs"
        role="tablist"
        aria-label={copy('Assistant view', 'תצוגת עוזר')}
      >
        <div className="platform-ai-tab-list">
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === 'chat'}
            className={activePanel === 'chat' ? 'active' : ''}
            onClick={() => setActivePanel('chat')}
          >
            <span>{copy('Chat', 'שיחה')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === 'draft'}
            className={activePanel === 'draft' ? 'active' : ''}
            onClick={() => setActivePanel('draft')}
          >
            <span>{copy('Draft', 'טיוטה')}</span>
            {requestDraft && (
              <span
                className="platform-ai-tab-dot"
                aria-label={copy('Draft available', 'קיימת טיוטה')}
              />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === 'history'}
            className={activePanel === 'history' ? 'active' : ''}
            disabled={formBusy}
            onClick={() => setActivePanel('history')}
          >
            <span>{copy('History', 'היסטוריה')}</span>
          </button>
        </div>
        <button
          type="button"
          className="platform-ai-new-chat"
          aria-label={copy('Start a new chat', 'התחל שיחה חדשה')}
          title={copy(
            'New chat (this one stays in History)',
            'שיחה חדשה (השיחה הנוכחית נשמרת בהיסטוריה)',
          )}
          onClick={reset}
          disabled={busy || formBusy}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>{' '}
          {copy('New chat', 'חדשה') + ' '}
        </button>
      </div>
      <div className="platform-ai-context-strip" role="note">
        {submissionEnabled
          ? copy('Human confirmation required', 'הגשה דרך אישור אנושי')
          : copy('Submission unavailable', 'ללא הגשה')}
      </div>

      {currentContext && (
        <div className="platform-ai-context-actions">
          <button
            type="button"
            className="platform-ai-context-action"
            onClick={() => chooseSuggestion(currentContext.text)}
          >
            {currentContext.label}
          </button>
        </div>
      )}
      <div className="platform-ai-workspace">
        <section
          ref={transcript}
          className={`platform-ai-transcript${
            activePanel === 'chat' ? ' is-active' : ''
          }`}
          role="tabpanel"
          aria-label={copy('Chat', 'שיחה')}
        >
          {messages.length === 0 && (
            <div className="platform-ai-empty">
              <PlatformBrandTile size="empty" />
              <div className="platform-ai-empty-overline">
                {copy('Platform workspace', 'מרחב העבודה')}
              </div>
              <h2>{copy('What can I help with?', 'מה בונים היום?')}</h2>
              <p>
                {copy(
                  'Describe a request to find a template and complete its fields.',
                  'יש לתאר את הבקשה כדי לאתר תבנית ולהשלים את פרטיה.',
                )}
              </p>
              <div
                className="platform-ai-suggestions"
                aria-label={copy('Suggested prompts', 'הצעות להתחלה')}
              >
                {suggestions(copy).map(x => (
                  <button
                    type="button"
                    key={x.name}
                    className="platform-ai-suggestion"
                    onClick={() => chooseSuggestion(x.text)}
                  >
                    <span>{x.name}</span>
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((item, index) => (
            <article
              key={index}
              className={`platform-ai-message platform-ai-${item.role}`}
            >
              {item.role === 'assistant' && <PlatformBrandTile size="avatar" />}
              <div className="platform-ai-message-body">
                <div className="platform-ai-message-name">
                  {item.role === 'assistant'
                    ? copy('Platform Assistant', 'עוזר הפלטפורמה')
                    : copy('You', 'אתה')}
                </div>
                {/* platform-ai-v22-rich-view: model prose and selected verified card are independent */}
                {/* platform-ai-v222-single-card: model text is accessible, verified list card stays primary */}
                {item.view &&
                ['request-list', 'resource-list', 'template-list'].includes(
                  item.view.kind,
                ) ? (
                  <>
                    <PlatformEvidenceCard
                      operationRequest={operationRequestV300}
                      view={item.view}
                      onAction={
                        index === messages.length - 1 &&
                        !busy &&
                        !formSubmitting
                          ? async (challengeId, values, cancel) => {
                              const sessionId = session.current;
                              if (!sessionId) throw Error('action_unavailable');
                              setBusy(true);
                              try {
                                const base = await discovery.getBaseUrl(
                                  'ai-chat',
                                );
                                const response = await api.fetch(
                                  base + '/actions/confirm',
                                  {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type': 'application/json',
                                    },
                                    body: JSON.stringify({
                                      sessionId,
                                      challengeId,
                                      values,
                                      cancel: cancel ? true : undefined,
                                      language: copy('en', 'he'),
                                    }),
                                  },
                                );
                                const payload = await response.json();
                                if (!response.ok)
                                  throw Error(
                                    typeof payload?.error === 'string'
                                      ? payload.error
                                      : 'action_unavailable',
                                  );
                                return payload;
                              } finally {
                                setBusy(false);
                              }
                            }
                          : undefined
                      }
                    />
                    {item.content.trim() && (
                      <details className="platform-ai-prose-more">
                        <summary>
                          {copy('Show explanation', 'הצג הסבר נוסף')}
                        </summary>
                        <div className="platform-ai-bubble">
                          <MessageBody text={item.content} />
                        </div>
                      </details>
                    )}
                  </>
                ) : (
                  <>
                    <div className="platform-ai-bubble">
                      <MessageBody text={item.content} />
                    </div>
                    {item.view && (
                      <PlatformEvidenceCard
                        operationRequest={operationRequestV300}
                        view={item.view}
                        onAction={
                          index === messages.length - 1 &&
                          !busy &&
                          !formSubmitting
                            ? async (challengeId, values, cancel) => {
                                const sessionId = session.current;
                                if (!sessionId)
                                  throw Error('action_unavailable');
                                setBusy(true);
                                try {
                                  const base = await discovery.getBaseUrl(
                                    'ai-chat',
                                  );
                                  const response = await api.fetch(
                                    base + '/actions/confirm',
                                    {
                                      method: 'POST',
                                      headers: {
                                        'Content-Type': 'application/json',
                                      },
                                      body: JSON.stringify({
                                        sessionId,
                                        challengeId,
                                        values,
                                        cancel: cancel ? true : undefined,
                                        language: copy('en', 'he'),
                                      }),
                                    },
                                  );
                                  const payload = await response.json();
                                  if (!response.ok)
                                    throw Error(
                                      typeof payload?.error === 'string'
                                        ? payload.error
                                        : 'action_unavailable',
                                    );
                                  return payload;
                                } finally {
                                  setBusy(false);
                                }
                              }
                            : undefined
                        }
                      />
                    )}
                  </>
                )}
                {Boolean(item.tools?.length) && (
                  <VerifiedSource tools={item.view ? undefined : item.tools} />
                )}

                {index === messages.length - 1 &&
                  activeAsk &&
                  session.current && (
                    <FieldAskForm
                      key={`${session.current}:${index}`}
                      ask={activeAsk}
                      sessionId={session.current}
                      draft={requestDraft!}
                      disabled={busy || formSubmitting}
                      onDraft={next => {
                        setRequestDraft(next);
                        setReview(null);
                      }}
                      onOpenForm={openForm}
                    />
                  )}
              </div>
            </article>
          ))}
          {busy && (
            <div className="platform-ai-thinking" role="status">
              <span className="platform-ai-thinking-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>{' '}
              {pendingQuestion ||
                copy('Waiting for a result…', 'ממתין לתוצאה…')}
            </div>
          )}
          {requestDraft &&
            session.current &&
            !submission &&
            !closed &&
            !busy &&
            !activeAsk && (
              <GuidedNextStep
                draft={requestDraft}
                sessionId={session.current}
                disabled={busy || formSubmitting}
                onOpenDraft={() => setActivePanel('draft')}
                onOpenForm={openForm}
                onChange={next => {
                  setRequestDraft(next);
                  setReview(null);
                }}
              />
            )}
        </section>
        <section
          className={`platform-ai-draft${
            activePanel === 'draft' ? ' is-active' : ''
          }`}
          role="tabpanel"
          aria-label={copy('Request draft', 'טיוטת בקשה')}
          aria-live="polite"
        >
          <div className="platform-ai-draft-head">
            <div>
              <span className="platform-ai-draft-eyebrow">
                {copy('Request details', 'פרטי הבקשה')}
              </span>
              <h2>{copy('Request draft', 'טיוטת הבקשה')}</h2>
            </div>
            <span
              className={`platform-ai-draft-state${
                requestDraft?.readyForReview ? ' ready' : ''
              }`}
            >
              {requestDraft?.readyForReview
                ? copy('Ready for review', 'מוכנה לסקירה')
                : copy('In progress', 'בעבודה')}
            </span>
          </div>
          {!requestDraft ? (
            <div className="platform-ai-draft-empty">
              <div className="platform-ai-draft-empty-icon" aria-hidden="true">
                ▤
              </div>
              <strong>{copy('No draft yet', 'עדיין אין טיוטה')}</strong>
              <p>
                {copy(
                  'Request details appear here after choosing a template and verifying its fields.',
                  'פרטי הבקשה יופיעו לאחר בחירת תבנית ואימות השדות מול Backstage.',
                )}
              </p>
              <button type="button" onClick={() => setActivePanel('chat')}>
                {copy('Back to chat', 'חזור לשיחה') + ' '}
              </button>
            </div>
          ) : formMode && session.current && !submission ? (
            <DraftFullForm
              key={session.current + ':' + formMode}
              draft={requestDraft}
              sessionId={session.current}
              mode={formMode}
              onDraft={next => {
                setRequestDraft(next);
                setReview(null);
              }}
              onClose={() => setFormMode(null)}
              onBusy={setFormBusy}
              onSubmitted={receipt => {
                if (receipt.unrecorded && session.current)
                  keepUnrecorded(session.current, receipt);
                setSubmission(receipt);
                setFormMode(null);
              }}
            />
          ) : (
            <>
              <DraftWorkspaceV302
                key={(session.current ?? '') + ':' + requestDraft.templateRef}
                draft={requestDraft}
                review={review}
                sessionId={session.current}
                disabled={busy || !!submission}
                onChange={(next, nextReview) => {
                  setRequestDraft(next);
                  setReview(nextReview);
                }}
                onSubmission={setSubmission}
                onOpenForm={openForm}
                request={operationRequestV300}
                enabled={submissionEnabled}
                receipt={submission}
                onBusy={setBusy}
              />
            </>
          )}
          <div className="platform-ai-draft-privacy">
            {copy(
              'Submission requires human confirmation.',
              'העוזר לא מגיש בקשות בעצמו. פעולות הגשה דורשות אישור שלך.',
            ) + ' '}
          </div>
        </section>
        <ChatHistory
          active={activePanel === 'history'}
          currentId={session.current}
          onOpen={id => {
            if (!formBusy) void open(id);
          }}
          onDeleted={id => {
            if (id === session.current) reset();
          }}
        />
      </div>
      {error && (
        <div className="platform-ai-error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => setError('')}
            aria-label={copy('Dismiss error', 'סגור שגיאה')}
          >
            ×
          </button>
        </div>
      )}
      {activePanel === 'chat' && (
        <form
          className="platform-ai-composer"
          onSubmit={event => {
            event.preventDefault();
            void send();
          }}
        >
          <label
            className="platform-ai-composer-label"
            htmlFor="platform-ai-input"
          >
            {copy('New message', 'הודעה חדשה') + ' '}
          </label>
          <div className="platform-ai-input-shell">
            <textarea
              id="platform-ai-input"
              ref={composer}
              rows={2}
              maxLength={2000}
              placeholder={copy(
                'Request a service or ask a question…',
                'בקש שירות או שאל שאלה…',
              )}
              aria-label={copy('Write a message', 'כתוב הודעה')}
              value={draft}
              disabled={busy || !!submission || closed || formSubmitting}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button
              type="submit"
              className="platform-ai-submit"
              aria-label={copy('Send message', 'שלח הודעה')}
              disabled={
                busy ||
                !!submission ||
                closed ||
                formSubmitting ||
                !draft.trim()
              }
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 19V5m0 0L6 11m6-6 6 6" />
              </svg>
            </button>
          </div>
          <div className="platform-ai-composer-foot">
            <span>
              {copy(
                'Enter to send · Shift + Enter for a new line',
                'Enter לשליחה · Shift + Enter לשורה',
              )}
            </span>
            <span>
              {closed
                ? copy(
                    'This chat ended with a submission. Start a new chat to continue.',
                    'השיחה הסתיימה בהגשה. כדי להמשיך יש להתחיל שיחה חדשה.',
                  )
                : copy('Saved in your History', 'נשמרת בהיסטוריה שלך')}
            </span>
          </div>
        </form>
      )}
      <div className="platform-ai-bottom-notice">
        {copy(
          'Do not enter secrets or internal infrastructure data into a public model.',
          'לא להזין סודות או מידע תשתיתי פנימי למודל ציבורי.',
        ) + ' '}
      </div>
    </div>
  );
}

// platform-ai-v290-action-ui
// platform-ai-v300-operational-intelligence
// platform-ai-v301-conversation-cleanup
// platform-ai-v302-draft-experience
