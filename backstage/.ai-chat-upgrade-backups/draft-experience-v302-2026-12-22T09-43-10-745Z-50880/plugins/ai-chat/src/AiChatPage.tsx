import {OperationsV300,SubmissionV300} from './OperationsV300';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import './chat.css';
import {PlatformEvidenceCard,type PlatformCard} from './PlatformEvidenceCardV260';
import {ChatMessageContent,ChatChoices,VerifiedSource,type VerifiedChoice} from './ChatMessageContent';
import {
  DraftControls,
  type RequestDraft,
  type DraftReview,
  type SubmissionReceipt,
} from './DraftControls';
import { GuidedNextStep } from './GuidedNextStep';
import { PlatformBrandTile } from './PlatformBrandTile';

type ChatMessage = {choices?:VerifiedChoice;
  role: 'user' | 'assistant';
  content: string;
  tools?: string[];

  view?:PlatformCard;
};
type Reply = {choices?:VerifiedChoice;
  reply: string;
  sessionId: string;
  toolsUsed: string[];
  draft?: RequestDraft | null;
  review?: DraftReview | null;

  view?:PlatformCard;
};

// A minimal, safe formatter. Text stays escaped by React; no HTML injection,
// Markdown libraries or dangerouslySetInnerHTML required.

function contextPrompt(path:string):{label:string;text:string}|null {
  const request=path.match(/\/requests\/(\d{1,10})(?:\/|$)/);
  if(request){const id=Number(request[1]);if(id>0&&id<2147483648)return {label:'אבחן את הבקשה',text:`למה בקשה ${id} נכשלה?`};}
  const entity=path.match(/\/catalog\/([a-z0-9._-]+)\/resource\/([a-z0-9._-]+)(?:\/|$)/i);
  if(entity)return {label:'מה מצב המשאב?',text:`תן לי פרטים על resource:${entity[1]}/${entity[2]}`};
  return null;
}
function MessageBody({text}:{text:string}){return <ChatMessageContent text={text}/>;} // platform-ai-v260-ui

const suggestions = [
  {name:'בקשות שנכשלו',text:'תציג לי את הבקשות שלי שנכשלו'},
  { name: 'גילוי שירותים', text: 'אילו Templates זמינים לי כרגע? הצג בקצרה.' },
  {
    name: 'טיוטת בקשה',
    text: 'אני רוצה Demo Resource בשם test-123. אילו שדות חסרים?',
  },
  {
    name: 'טופס תלוי',
    text: 'אני רוצה טיוטה של coordinate-demo. הצג לי את שדה הבחירה הראשון.',
  },
];

/** Ephemeral in-memory chat: never fetches historical sessions or uses browser storage. */
export function AiChatPage({ compact = false }: { compact?: boolean } = {}) {
  const discovery = useApi(discoveryApiRef),
    api = useApi(fetchApiRef);
  const operationRequestV300=useCallback(async(path:string,body?:unknown)=>{
    const endpoint=await discovery.getBaseUrl('ai-chat');
    const response=await api.fetch(endpoint+path,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();
    if(!response.ok)throw Error(data?.error==='official_form_required'?'official_form_required':'operation_unavailable');
    return data;
  },[api,discovery]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [locationPath,setLocationPath]=useState(()=>typeof window==='undefined'?'/':window.location.pathname);
  const [pendingQuestion,setPendingQuestion]=useState('');
  const currentContext=contextPrompt(locationPath);
  const [activePanel, setActivePanel] = useState<'chat' | 'draft'>('chat');
  const [requestDraft, setRequestDraft] = useState<RequestDraft | null>(null);
  const [review, setReview] = useState<DraftReview | null>(null);
  const [submissionEnabled, setSubmissionEnabled] = useState(false);
  const [submission, setSubmission] = useState<SubmissionReceipt | null>(null);
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const session = useRef<string | undefined>(undefined);
  const transcript = useRef<HTMLElement | null>(null);
  const composer = useRef<HTMLTextAreaElement | null>(null);
  useEffect(()=>{const update=()=>setLocationPath(window.location.pathname);window.addEventListener('popstate',update);window.addEventListener('hashchange',update);const interval=window.setInterval(update,1500);return()=>{window.clearInterval(interval);window.removeEventListener('popstate',update);window.removeEventListener('hashchange',update);};},[]);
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
  const reset = useCallback(() => {
    if (busy) return;
    const oldId = session.current;
    session.current = undefined;
    setMessages([]);
    setActivePanel('chat');
    setDraft('');
    setError('');
    setRequestDraft(null);
    setReview(null);
    setSubmission(null);
    composer.current?.focus();
    // Best-effort immediate deletion of the previous volatile backend session.
    // New chat never waits on the network, never restores it, and never stores
    // history in localStorage/sessionStorage/database.
    if (oldId)
      void (async () => {
        try {
          const base = await discovery.getBaseUrl('ai-chat');
          await api.fetch(`${base}/session/clear`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: oldId }),
          });
        } catch {
          /* Previous session also expires automatically after 30 minutes. */
        }
      })();
  }, [busy, api, discovery]);
  const send = useCallback(async () => {
    const message = draft.trim();
    if (!message || busy || submission || message.length > 2000) return;
    setBusy(true);setPendingQuestion(/(?:למה|אבחן|diagnos|why)/i.test(message)?'מבקש אבחון מ־Pluto…':'ממתין לתשובת Backstage…');
    setError('');
    setDraft('');
    setMessages(prev => [...prev, { role: 'user', content: message }]);
    try {
      const endpoint = await discovery.getBaseUrl('ai-chat');
      
      const stream=true;
      const response = await api.fetch(`${endpoint}/${stream?'chat/stream':'chat'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, sessionId: session.current }),
      });
      if (!response.ok)
        throw new Error(
          response.status === 410
            ? 'השיחה הזמנית הסתיימה. התחל שיחה חדשה.'
            : `שגיאת תקשורת (HTTP ${response.status})`,
        );
      let payload:Reply;
      if(stream){
        const reader=response.body?.getReader();
        if(!reader)throw new Error('Streaming unavailable');
        const decode=new TextDecoder();let buffer='';let size=0;let completed:Reply|undefined;
        while(true){
          const {value,done}=await reader.read();if(done)break;
          size+=value.byteLength;if(size>262144)throw new Error('Streaming response exceeded limit');
          buffer+=decode.decode(value,{stream:true});
          let idx=buffer.indexOf('\n');
          while(idx!==-1){
            const line=buffer.slice(0,idx);buffer=buffer.slice(idx+1);
            if(line.trim()){
              const event=JSON.parse(line) as {type:string;label?:string;message?:string;payload?:Reply};
              if(event.type==='progress'&&typeof event.label==='string')setPendingQuestion(event.label.slice(0,100));
              if(event.type==='result'&&event.payload)completed=event.payload;
              if(event.type==='error')throw new Error(event.message||'אבחון לא זמין');
            }
            idx=buffer.indexOf('\n');
          }
        }
        if(!completed)throw new Error('No diagnostic result received');
        payload=completed;
      }else payload=await response.json();
      if (
        !payload ||
        typeof payload.reply !== 'string' ||
        typeof payload.sessionId !== 'string'
      )
        throw new Error('תשובה לא תקינה מהשרת');
      session.current = payload.sessionId;
      setRequestDraft(payload.draft ?? null);
      setReview(payload.review ?? null);
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: payload.reply,
          tools: Array.isArray(payload.toolsUsed) ? payload.toolsUsed : [],view:payload.view,choices:payload.choices,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'לא ניתן לשלוח הודעה');
    } finally {
      setBusy(false);setPendingQuestion('');
    }
  }, [draft, busy, submission, discovery, api]);
  const chooseSuggestion = (value: string) => {
    setActivePanel('chat');
    setDraft(value);
    window.requestAnimationFrame(() => composer.current?.focus());
  };
  const lastChoice=messages[messages.length-1]?.choices;
  const activeChoice=requestDraft&&'checkedAt' in requestDraft&&lastChoice?.checkedAt===requestDraft.checkedAt?lastChoice:undefined;
  return (
    <div
      className={`platform-ai${compact ? ' platform-ai-compact' : ''}`}
      dir="rtl"
    >
      <div
        className="platform-ai-view-tabs"
        role="tablist"
        aria-label="תצוגת עוזר"
      >
        <div className="platform-ai-tab-list">
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === 'chat'}
            className={activePanel === 'chat' ? 'active' : ''}
            onClick={() => setActivePanel('chat')}
          >
            <span>שיחה</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePanel === 'draft'}
            className={activePanel === 'draft' ? 'active' : ''}
            onClick={() => setActivePanel('draft')}
          >
            <span>טיוטה</span>
            {requestDraft && (
              <span className="platform-ai-tab-dot" aria-label="קיימת טיוטה" />
            )}
          </button>
        </div>
        <button
          type="button"
          className="platform-ai-new-chat"
          aria-label="התחל שיחה חדשה"
          title="שיחה חדשה (מוחקת את השיחה הזמנית)"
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
          חדשה
        </button>
      </div>
      <div className="platform-ai-context-strip" role="note">
        <span className="platform-ai-context-label">DEMO</span> מידע ציבורי
        לדוגמה בלבד <span aria-hidden="true">·</span>{' '}
        {submissionEnabled ? 'הגשה דרך אישור אנושי' : 'ללא הגשה'}
      </div>
    <OperationsV300 request={operationRequestV300}/>
    {currentContext&&<div className="platform-ai-context-actions"><button type="button" className="platform-ai-context-action" onClick={()=>chooseSuggestion(currentContext.text)}>{currentContext.label}</button></div>}
      <div className="platform-ai-workspace">
        <section
          ref={transcript}
          className={`platform-ai-transcript${
            activePanel === 'chat' ? ' is-active' : ''
          }`}
          role="tabpanel"
          aria-label="שיחה"
        >
          {messages.length === 0 && (
            <div className="platform-ai-empty">
              <PlatformBrandTile size="empty" />
              <div className="platform-ai-empty-overline">
                PLATFORM WORKSPACE
              </div>
              <h2>מה בונים היום?</h2>
              <p>
                תאר מה אתה צריך. אמצא את ה־Template המתאים ואעזור לך להשלים את
                הפרטים.
              </p>
              <div
                className="platform-ai-suggestions"
                aria-label="הצעות להתחלה"
              >
                {suggestions.map(x => (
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
                  {item.role === 'assistant' ? 'Platform Assistant' : 'אתה'}
                </div>
                {/* platform-ai-v22-rich-view: model prose and selected verified card are independent */}
            {/* platform-ai-v222-single-card: model text is accessible, verified list card stays primary */}
            {item.view && ['request-list','resource-list','template-list'].includes(item.view.kind) ? (
              <>
                <PlatformEvidenceCard view={item.view} onAction={index===messages.length-1 && !busy ? async (challengeId,values,cancel)=>{
   const sessionId=session.current;
   if(!sessionId)throw Error('action_unavailable');
   setBusy(true);
   try{
     const base=await discovery.getBaseUrl('ai-chat');
     const response=await api.fetch(base+'/actions/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,challengeId,values,cancel:cancel?true:undefined})});
     const payload=await response.json();
     if(!response.ok)throw Error(typeof payload?.error==='string'?payload.error:'action_unavailable');
     return payload;
   }finally{setBusy(false);}
 } : undefined}/>
                {item.content.trim() && <details className="platform-ai-prose-more"><summary>הצג הסבר נוסף</summary><div className="platform-ai-bubble"><MessageBody text={item.content}/></div></details>}
              </>
            ) : (
              <>
                <div className="platform-ai-bubble"><MessageBody text={item.content}/></div>
                {item.view && <PlatformEvidenceCard view={item.view} onAction={index===messages.length-1 && !busy ? async (challengeId,values,cancel)=>{
   const sessionId=session.current;
   if(!sessionId)throw Error('action_unavailable');
   setBusy(true);
   try{
     const base=await discovery.getBaseUrl('ai-chat');
     const response=await api.fetch(base+'/actions/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,challengeId,values,cancel:cancel?true:undefined})});
     const payload=await response.json();
     if(!response.ok)throw Error(typeof payload?.error==='string'?payload.error:'action_unavailable');
     return payload;
   }finally{setBusy(false);}
 } : undefined}/>} 
              </>
            )} 
                {Boolean(item.tools?.length) && (
                  <VerifiedSource tools={item.view?undefined:item.tools}/>
                )}
              
            {item.role==='assistant' && index===messages.length-1 && activeChoice && <ChatChoices choice={activeChoice} onChoose={chooseSuggestion} disabled={busy||!!submission}/>}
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
              {pendingQuestion||'ממתין לתוצאה…'}
            </div>
          )}
          {requestDraft && session.current && !submission && !busy && (
            (!activeChoice && <GuidedNextStep
              draft={requestDraft}
              sessionId={session.current}
              disabled={busy}
              onOpenDraft={() => setActivePanel('draft')}
              onChange={(next, nextReview) => {
                setRequestDraft(next);
                setReview(nextReview);
              }}
            />)
          )}
        </section>
        <section
          className={`platform-ai-draft${
            activePanel === 'draft' ? ' is-active' : ''
          }`}
          role="tabpanel"
          aria-label="טיוטת בקשה"
          aria-live="polite"
        >
          <div className="platform-ai-draft-head">
            <div>
              <span className="platform-ai-draft-eyebrow">REQUEST DETAILS</span>
              <h2>טיוטת הבקשה</h2>
            </div>
            <span
              className={`platform-ai-draft-state${
                requestDraft?.readyForReview ? ' ready' : ''
              }`}
            >
              {requestDraft?.readyForReview ? 'מוכנה לסקירה' : 'בעבודה'}
            </span>
          </div>
          {!requestDraft ? (
            <div className="platform-ai-draft-empty">
              <div className="platform-ai-draft-empty-icon" aria-hidden="true">
                ▤
              </div>
              <strong>עדיין אין טיוטה</strong>
              <p>
                פרטי הבקשה יופיעו כאן אחרי שנבחר Template ונאמת את השדות מול
                Backstage.
              </p>
              <button type="button" onClick={() => setActivePanel('chat')}>
                חזור לשיחה
              </button>
            </div>
          ) : (
            <>
              <div className="platform-ai-template-summary">
                <span>Template</span>
                <strong>{requestDraft.title}</strong>
                <small dir="ltr">{requestDraft.templateRef}</small>
              </div>
              <DraftControls
                key={`${requestDraft.templateRef}:${
                  review?.fingerprint ?? ''
                }:${review?.confirmedAt ?? ''}`}
                draft={requestDraft}
                review={review}
                sessionId={session.current}
                disabled={busy || !!submission}
                submissionEnabled={false}
                submission={null}
                onSubmission={setSubmission}
                onChange={(next, nextReview) => {
                  setRequestDraft(next);
                  setReview(nextReview);
                }}
              />
          <SubmissionV300 key={`${requestDraft.templateRef}:${review?.fingerprint??''}:${review?.confirmedAt??''}`} request={operationRequestV300} draft={requestDraft} review={review} sessionId={session.current} enabled={submissionEnabled} disabled={busy||!!submission} receipt={submission} onSubmission={setSubmission}/>
            </>
          )}
          <div className="platform-ai-draft-privacy">
            העוזר לא מגיש בקשות בעצמו. פעולות הגשה דורשות אישור שלך.
          </div>
        </section>
      </div>
      {error && (
        <div className="platform-ai-error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="סגור שגיאה"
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
            הודעה חדשה
          </label>
          <div className="platform-ai-input-shell">
            <textarea
              id="platform-ai-input"
              ref={composer}
              rows={2}
              maxLength={2000}
              placeholder="בקש שירות או שאל שאלה…"
              aria-label="כתוב הודעה"
              value={draft}
              disabled={busy || !!submission}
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
              aria-label="שלח הודעה"
              disabled={busy || !!submission || !draft.trim()}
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
            <span>Enter לשליחה · Shift + Enter לשורה</span>
            <span>שיחה זמנית בלבד</span>
          </div>
        </form>
      )}
      <div className="platform-ai-bottom-notice">
        לא להזין סודות או מידע תשתיתי פנימי למודל ציבורי.
      </div>
    </div>
  );
}

// platform-ai-v290-action-ui
// platform-ai-v300-operational-intelligence
