import { useAiLanguage } from './language';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import './chat.css';
import { Button } from '@internal/plugin-platform-ui';
import {
  PlatformEvidenceCard,
  type PlatformCard,
} from './PlatformEvidenceCardV260';
import { ChatMessageContent, VerifiedSource } from './ChatMessageContent';
import { FieldAskForm, formOnly } from './FieldAskForm';
import { openCreateForm } from './createForm';
import type {
  DraftTab,
  FieldAsk,
  RequestDraft,
  SubmissionReceipt,
} from './types';
import { GuidedNextStep } from './GuidedNextStep';
import { RequestTracker } from './OperationsV300';
import { SubmitDraft } from './SubmitDraft';
import { PlatformBrandTile } from './PlatformBrandTile';
import { ChatHistory } from './ChatHistory';

type ChatMessage = {
  ask?: FieldAsk;
  role: 'user' | 'assistant';
  content: string;
  tools?: string[];

  view?: PlatformCard;
  /** The model did not finish it: its text says so and must be seen. */
  degraded?: boolean;
  /** A submitted request whose live status shows at this point. */
  submitted?: SubmissionReceipt;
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
 * The draft being finished on the creation page, in this tab: the task that
 * page ends in is then this draft, submitted.
 */
const HANDOFF_KEY = 'platform-ai-handoff';
const readHandoff = (): { sessionId: string; slot: number } | undefined => {
  try {
    const h = JSON.parse(sessionStorage.getItem(HANDOFF_KEY) ?? 'null');
    return typeof h?.sessionId === 'string' && Number.isInteger(h.slot)
      ? h
      : undefined;
  } catch {
    return undefined;
  }
};
/**
 * A form submission the assistant's server could not record. Kept in this
 * browser so a reload still shows it and the draft isn't submitted again.
 * Holds only the task id and template ref, never a value.
 */
const unrecordedKey = (id: string) => `platform-ai-unrecorded:${id}`;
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
  degraded?: boolean;
  ask?: FieldAsk;
  reply: string;
  sessionId: string;
  toolsUsed: string[];
  draft?: RequestDraft | null;
  drafts?: DraftTab[];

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
      'Start a request draft from one of my templates. Which fields are missing?',
      'התחלת טיוטת בקשה מאחת התבניות שלי. אילו שדות חסרים?',
    ),
  },
  {
    name: copy('Dependent fields', 'שדות תלויים'),
    text: copy(
      'Find a template with dependent choices and show its first selection field.',
      'מציאת תבנית עם בחירות תלויות והצגת שדה הבחירה הראשון.',
    ),
  },
];

/** Ephemeral in-memory chat: never fetches historical sessions or uses browser storage. */
export function AiChatPage({ compact = false }: { compact?: boolean } = {}) {
  const { copy } = useAiLanguage();
  const discovery = useApi(discoveryApiRef);
  const api = useApi(fetchApiRef);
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
      // An error page is not JSON: its status still decides below.
      const data = await response.json().catch(() => {
        if (response.ok) throw Error('operation_unavailable');
        return {};
      });
      if (!response.ok && data?.error === 'draft_changed')
        throw Object.assign(Error('draft_changed'), { draft: data.draft });
      if (!response.ok) {
        let code = 'operation_unavailable';
        if (data?.error === 'official_form_required')
          code = 'official_form_required';
        // Refused by the Scaffolder: no task, so not uncertain either.
        else if (
          data?.code === 'submission_blocked' ||
          data?.code === 'submission_refused'
        )
          code = 'submission_blocked';
        else if (data?.code === 'submission_uncertain')
          code = 'submission_uncertain';
        throw Error(code);
      }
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
  const [activePanel, setActivePanel] = useState<'chat' | 'history'>('chat');
  // A saved conversation that ended in a submission attempt cannot take more
  // messages (the server refuses them); New chat starts the next one.
  const [closed, setClosed] = useState(false);
  const [requestDraft, setRequestDraft] = useState<RequestDraft | null>(null);
  // The assistant's question whose fields "Add to draft" has filled.
  const [answeredAsk, setAnsweredAsk] = useState<FieldAsk>();
  const [submission, setSubmission] = useState<SubmissionReceipt | null>(null);
  const [draftTabs, setDraftTabs] = useState<DraftTab[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const session = useRef<string | undefined>(undefined);
  const transcript = useRef<HTMLElement | null>(null);
  const composer = useRef<HTMLTextAreaElement | null>(null);
  // The box is disabled while a reply loads, which drops the cursor: it comes
  // back if it was there when the message was sent.
  const refocus = useRef(false);
  /** The "was submitted" note is in the thread for the message being sent. */
  const noted = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    composer.current?.focus();
  }, [busy]);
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
  // New chat keeps the current conversation: it is saved, under History.
  const reset = useCallback(() => {
    if (busy) return;
    session.current = undefined;
    noted.current = false;
    remember(undefined);
    setMessages([]);
    setActivePanel('chat');
    setDraft('');
    setError('');
    setRequestDraft(null);
    setDraftTabs([]);
    setSubmission(null);
    setClosed(false);
    composer.current?.focus();
  }, [busy]);
  // Show a saved conversation, half-finished draft included, and continue it.
  const open = useCallback(
    async (id: string, quiet = false) => {
      // A reply still on its way would land in the conversation opened now.
      if (busy) return;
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
        noted.current = false;
        remember(id);
        setMessages(
          (Array.isArray(data.transcript) ? data.transcript : []).map(
            (m: ChatMessage) => ({
              role: m.role,
              content: m.content,
              tools: m.tools,
              view: m.view,
              degraded: m.degraded,
              ask: m.ask,
              submitted: m.submitted,
            }),
          ),
        );
        setRequestDraft(data.draft ?? null);
        setDraftTabs(Array.isArray(data.drafts) ? data.drafts : []);
        setSubmission(data.submission ?? readUnrecorded(id));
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
    [api, discovery, copy, busy],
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
    if (!message || busy || message.length > 2000) return;
    // After a submit the chat goes on: the server closes that draft for good.
    const afterSubmit = !!submission || closed;
    // Once: a message sent again after a failure does not repeat it.
    const submittedNote: ChatMessage | undefined =
      afterSubmit && !noted.current
        ? {
            role: 'assistant',
            content: copy(
              `"${
                requestDraft?.title ?? submission?.templateRef ?? 'The request'
              }" was submitted. Its draft is closed and cannot be edited or submitted again. Its status updates here.`,
              `הבקשה "${
                requestDraft?.title ?? submission?.templateRef ?? ''
              }" הוגשה. הטיוטה שלה נסגרה ולא ניתן לערוך או להגיש אותה שוב. מצב הבקשה מתעדכן כאן.`,
            ),
            ...(submission ? { submitted: submission } : {}),
          }
        : undefined;
    refocus.current = document.activeElement === composer.current;
    setBusy(true);
    setPendingQuestion(
      /(?:למה|אבחן|diagnos|why)/i.test(message)
        ? copy('Requesting diagnosis from Pluto…', 'מבקש אבחון מ־Pluto…')
        : copy('Waiting for Backstage…', 'ממתין לתשובת Backstage…'),
    );
    setError('');
    setDraft('');
    // The submitted request's status goes into the thread first, so this
    // message and its reply come under it, not above it.
    setMessages(prev => [
      ...prev,
      ...(submittedNote ? [submittedNote] : []),
      { role: 'user', content: message },
    ]);
    if (afterSubmit) {
      noted.current = true;
      setSubmission(null);
      // Still sends closeDraft if this message fails and is sent again.
      setClosed(true);
    }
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
            // So the times in the answer are the user's.
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
            ...(afterSubmit ? { closeDraft: true } : {}),
          }),
        },
      );
      if (!response.ok) {
        let problem = copy(
          `Request failed (HTTP ${response.status})`,
          `שגיאת תקשורת (HTTP ${response.status})`,
        );
        if (response.status === 410)
          problem = copy(
            'This conversation is no longer available. Start a new chat.',
            'השיחה כבר לא זמינה. התחילו שיחה חדשה.',
          );
        else if (response.status === 409)
          problem = copy(
            'Still answering your previous message. Try again in a moment.',
            'עדיין עונה להודעה הקודמת. נסו שוב בעוד רגע.',
          );
        throw new Error(problem);
      }
      let payload: Reply;
      if (stream) {
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Streaming unavailable');
        const decode = new TextDecoder();
        let buffer = '';
        let size = 0;
        let completed: Reply | undefined;
        for (;;) {
          const { value, done } = await reader.read();
          if (!done) {
            size += value.byteLength;
            if (size > 262144)
              throw new Error('Streaming response exceeded limit');
            buffer += decode.decode(value, { stream: true });
          } else buffer += '\n'; // the last line may have no newline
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
          if (done) break;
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
      if (afterSubmit) {
        // The server has closed that draft: nothing left to protect locally.
        if (session.current)
          try {
            localStorage.removeItem(unrecordedKey(session.current));
          } catch {
            /* storage blocked */
          }
        setSubmission(null);
        setClosed(false);
        noted.current = false;
      }
      session.current = payload.sessionId;
      remember(payload.sessionId);
      setRequestDraft(payload.draft ?? null);
      setDraftTabs(Array.isArray(payload.drafts) ? payload.drafts : []);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: payload.reply,
          tools: Array.isArray(payload.toolsUsed) ? payload.toolsUsed : [],
          view: payload.view,
          degraded: payload.degraded,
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
  }, [draft, busy, submission, closed, requestDraft, discovery, api, copy]);
  const chooseSuggestion = (value: string) => {
    setActivePanel('chat');
    setDraft(value);
    window.requestAnimationFrame(() => composer.current?.focus());
  };
  // Another draft becomes the one filled in here: one of the chat's (its slot),
  // or one for a template picked from a list.
  const showDraft = async (
    pick: { slot: number } | { templateRef: string },
  ) => {
    if (busy || !session.current) return;
    setBusy(true);
    try {
      const data = (await operationRequestV300('/draft/switch', {
        sessionId: session.current,
        ...pick,
        // A draft submitted in the browser closes here too, even if its receipt was not recorded.
        ...(submission || closed ? { closeDraft: true } : {}),
      })) as { draft: RequestDraft | null; drafts: DraftTab[] };
      setRequestDraft(data.draft);
      setDraftTabs(Array.isArray(data.drafts) ? data.drafts : []);
      setSubmission(null);
      setClosed(false);
      setError('');
    } catch {
      setError(
        copy(
          'Could not open that request. A chat holds up to five at once.',
          'לא ניתן לפתוח את הבקשה הזאת. אפשר לנהל עד חמש בקשות בשיחה אחת.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const openForm = (_path?: string, latest = requestDraft, review = false) => {
    if (!latest || submission || !session.current) return;
    try {
      sessionStorage.setItem(
        HANDOFF_KEY,
        JSON.stringify({
          sessionId: session.current,
          slot: draftTabs.find(t => t.active)?.slot ?? 1,
        }),
      );
    } catch {
      /* storage blocked: the chat will not see the submission */
    }
    openCreateForm(latest, review);
  };
  // Another chat may be open by the time the answer comes.
  const onSubmitted = (id: string) => (receipt: SubmissionReceipt) => {
    sessionStorage.removeItem(HANDOFF_KEY);
    window.dispatchEvent(new Event('pluto:platform-data-changed'));
    if (session.current === id) setSubmission(receipt);
  };
  const onUncertain = (id: string) => () => {
    if (session.current !== id) return;
    setClosed(true);
    setError(
      copy(
        'It is not certain the request was submitted. Check My requests before asking for it again.',
        'לא ודאי שהבקשה הוגשה. יש לבדוק ב״בקשות״ לפני שמבקשים אותה שוב.',
      ),
    );
  };
  // The creation page ends on its task: that draft is submitted, so the chat
  // closes it and follows the request instead.
  useEffect(() => {
    const taskId = /^\/create\/tasks\/([a-zA-Z0-9-]{8,100})$/.exec(
      locationPath,
    )?.[1];
    const handoff = readHandoff();
    if (!taskId || !handoff || busy) return;
    const record = async () => {
      try {
        const data = (await operationRequestV300('/draft/submitted', {
          ...handoff,
          taskId,
        })) as {
          draft: RequestDraft | null;
          drafts: DraftTab[];
          submission: SubmissionReceipt | null;
        };
        sessionStorage.removeItem(HANDOFF_KEY);
        if (session.current !== handoff.sessionId) return;
        setRequestDraft(data.draft);
        setDraftTabs(Array.isArray(data.drafts) ? data.drafts : []);
        setSubmission(data.submission);
        setActivePanel('chat');
      } catch {
        /* another task, or the server is busy: tried again on the next page */
      }
    };
    void record();
  }, [locationPath, busy, operationRequestV300]);
  const lastAsk = messages[messages.length - 1]?.ask;
  const activeAsk =
    requestDraft &&
    !submission &&
    !closed &&
    lastAsk !== answeredAsk &&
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
            aria-selected={activePanel === 'history'}
            className={activePanel === 'history' ? 'active' : ''}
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
          disabled={busy}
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
          {`${copy('New chat', 'חדשה')} `}
        </button>
      </div>
      <div className="platform-ai-context-strip" role="note">
        {copy('Human confirmation required', 'הגשה דרך אישור אנושי')}
      </div>

      {currentContext && (
        <div className="platform-ai-context-actions">
          <Button
            variant="outline"
            size="sm"
            onClick={() => chooseSuggestion(currentContext.text)}
          >
            {currentContext.label}
          </Button>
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
                      disabled={busy}
                      onChooseTemplate={ref =>
                        void showDraft({ templateRef: ref })
                      }
                      onAction={
                        index === messages.length - 1 && !busy
                          ? async (challengeId, values, cancel) => {
                              const sessionId = session.current;
                              if (!sessionId) throw Error('action_unavailable');
                              setBusy(true);
                              try {
                                const base = await discovery.getBaseUrl(
                                  'ai-chat',
                                );
                                const response = await api.fetch(
                                  `${base}/actions/confirm`,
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
                    {item.degraded && (
                      <div className="platform-ai-bubble" role="status">
                        <MessageBody text={item.content} />
                      </div>
                    )}
                    {!item.degraded && item.content.trim() && (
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
                          index === messages.length - 1 && !busy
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
                                    `${base}/actions/confirm`,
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
                {item.submitted && (
                  <RequestTracker
                    request={operationRequestV300}
                    taskId={item.submitted.taskId}
                  />
                )}

                {index === messages.length - 1 &&
                  activeAsk &&
                  session.current && (
                    <FieldAskForm
                      key={`${session.current}:${index}`}
                      ask={activeAsk}
                      sessionId={session.current}
                      draft={requestDraft!}
                      disabled={busy}
                      onDraft={next => {
                        setRequestDraft(next);
                        // All asked fields done: hand over to the next missing one.
                        const asked = activeAsk.fields.filter(
                          f => !formOnly(f.kind),
                        );
                        const done = (path: string) =>
                          ['filled', 'optional'].includes(
                            next.fields.find(f => f.path === path)?.state ?? '',
                          );
                        if (asked.length && asked.every(f => done(f.path)))
                          setAnsweredAsk(activeAsk);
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
          {/* Just submitted: its live status, until the next message files it in the thread. */}
          {submission && (
            <section
              className="platform-ai-guide"
              aria-label={copy('Submitted request', 'בקשה שהוגשה')}
            >
              <strong>{copy('Request submitted', 'הבקשה הוגשה')}</strong>
              <RequestTracker
                request={operationRequestV300}
                taskId={submission.taskId}
              />
            </section>
          )}
          {!submission && !closed && draftTabs.length > 1 && (
            <div
              className="platform-ai-tab-list platform-ai-draft-tabs"
              role="tablist"
              aria-label={copy('Requests in this chat', 'הבקשות בשיחה')}
            >
              {draftTabs.map(tab => (
                <button
                  key={tab.slot}
                  type="button"
                  role="tab"
                  aria-selected={tab.active}
                  className={tab.active ? 'active' : ''}
                  disabled={busy}
                  onClick={() => void showDraft({ slot: tab.slot })}
                >
                  <span>{`${tab.slot}. ${tab.title}`}</span>
                </button>
              ))}
            </div>
          )}
          {activeAsk && !busy && (
            <div className="platform-ai-guide-actions">
              <button type="button" onClick={() => openForm()}>
                {copy('Continue in the full form', 'המשך בטופס המלא')}
              </button>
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
                disabled={busy}
                onOpenForm={openForm}
                onChange={next => {
                  setRequestDraft(next);
                }}
                submit={
                  <SubmitDraft
                    request={operationRequestV300}
                    draft={requestDraft}
                    sessionId={session.current}
                    disabled={busy}
                    onDraft={setRequestDraft}
                    onSubmitted={onSubmitted(session.current)}
                    onUncertain={onUncertain(session.current)}
                  />
                }
              />
            )}
        </section>
        <ChatHistory
          active={activePanel === 'history'}
          currentId={session.current}
          onOpen={id => {
            void open(id);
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
            {`${copy('New message', 'הודעה חדשה')} `}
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
              disabled={busy}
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
              disabled={busy || !draft.trim()}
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
              {closed || submission
                ? copy(
                    'Submitted. Keep chatting here; a new request starts a new draft.',
                    'הבקשה הוגשה. אפשר להמשיך לשוחח כאן; בקשה חדשה תתחיל טיוטה חדשה.',
                  )
                : copy('Saved in your History', 'נשמרת בהיסטוריה שלך')}
            </span>
          </div>
        </form>
      )}
      <div className="platform-ai-bottom-notice">
        {`${copy(
          'Do not enter secrets or internal infrastructure data into a public model.',
          'לא להזין סודות או מידע תשתיתי פנימי למודל ציבורי.',
        )} `}
      </div>
    </div>
  );
}

// platform-ai-v290-action-ui
// platform-ai-v300-operational-intelligence
// platform-ai-v301-conversation-cleanup
// platform-ai-v302-draft-experience
