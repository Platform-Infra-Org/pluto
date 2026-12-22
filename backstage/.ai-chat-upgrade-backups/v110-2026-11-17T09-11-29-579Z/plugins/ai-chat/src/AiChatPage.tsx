import {useCallback,useEffect,useRef,useState} from 'react';
import {discoveryApiRef,fetchApiRef,useApi} from '@backstage/core-plugin-api';
import './chat.css';
import {DraftControls,type RequestDraft,type DraftReview,type SubmissionReceipt} from './DraftControls';
type ChatMessage={role:'user'|'assistant';content:string;tools?:string[]};
type Reply={reply:string;sessionId:string;toolsUsed:string[];draft?:RequestDraft|null;review?:DraftReview|null};
export function AiChatPage({compact=false}:{compact?:boolean}={}){
  const discovery=useApi(discoveryApiRef),api=useApi(fetchApiRef);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [activePanel,setActivePanel]=useState<'chat'|'draft'>('chat');
  const [requestDraft,setRequestDraft]=useState<RequestDraft|null>(null);
  const [review,setReview]=useState<DraftReview|null>(null);
  const [submissionEnabled,setSubmissionEnabled]=useState(false);
  const [submission,setSubmission]=useState<SubmissionReceipt|null>(null);
  const [draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const session=useRef<string|undefined>(undefined),bottom=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'});},[messages,busy]);
  useEffect(()=>{let active=true;
    void (async()=>{try{
      const endpoint=await discovery.getBaseUrl('ai-chat');
      const response=await api.fetch(`${endpoint}/capabilities`);
      if(response.ok){const json=await response.json() as {submissionEnabled?:boolean};if(active)setSubmissionEnabled(json.submissionEnabled===true);}
    }catch{/* fail closed */}})();
    return()=>{active=false;};
  },[api,discovery]);
  const reset=useCallback(()=>{if(busy)return;setActivePanel('chat');session.current=undefined;setMessages([]);setDraft('');setError('');setRequestDraft(null);setReview(null);setSubmission(null);},[busy]);
  const send=useCallback(async()=>{
    const message=draft.trim();if(!message||busy||submission||message.length>2000)return;
    setBusy(true);setError('');setDraft('');setMessages(prev=>[...prev,{role:'user',content:message}]);
    try{
      const endpoint=await discovery.getBaseUrl('ai-chat');
      const response=await api.fetch(`${endpoint}/chat`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,sessionId:session.current})});
      if(!response.ok)throw new Error(response.status===410?'פג תוקף השיחה. לחץ על שיחה חדשה.':`HTTP ${response.status}`);
      const payload:Reply=await response.json();
      if(!payload||typeof payload.reply!=='string'||typeof payload.sessionId!=='string')throw new Error('Invalid chat response');
      session.current=payload.sessionId;
      setRequestDraft(payload.draft??null);setReview(payload.review??null);
      setMessages(prev=>[...prev,{role:'assistant',content:payload.reply,tools:Array.isArray(payload.toolsUsed)?payload.toolsUsed:[]}]);
    }catch(err){setError(err instanceof Error?err.message:'Could not send message');}
    finally{setBusy(false);}
  },[draft,busy,submission,discovery,api]);
  return <div className={`platform-ai${compact?' platform-ai-compact':''}`} dir="rtl">
    {!compact&&<header className="platform-ai-head">
      <div><p className="platform-ai-eyebrow">PLATFORM / SELF-SERVICE</p><h1>עוזר הפלטפורמה</h1><p>שוחח עם Backstage בשפה טבעית. נבין את הבקשה לפני שנבצע פעולה.</p></div>
      <button type="button" className="platform-ai-secondary" disabled={busy} onClick={reset}>שיחה חדשה</button>
    </header>}
    {compact&&<div className="platform-ai-view-tabs" role="tablist" aria-label="תצוגת עוזר">
      <button role="tab" type="button" aria-selected={activePanel==='chat'} className={activePanel==='chat'?'active':''} onClick={()=>setActivePanel('chat')}>שיחה</button>
      <button role="tab" type="button" aria-selected={activePanel==='draft'} className={activePanel==='draft'?'active':''} onClick={()=>setActivePanel('draft')}>טיוטה {requestDraft?'•':''}</button>
      <button type="button" className="platform-ai-new-chat" onClick={reset} disabled={busy}>שיחה חדשה</button>
    </div>}
    <div className="platform-ai-notice" role="note">מצב הדגמה · תבניות Demo בלבד · {submissionEnabled?'הגשה מפורשת למנגנון האישורים זמינה':'שליחת בקשות כבויה'} · אין להזין סודות או מידע תשתיתי פנימי למודל ציבורי</div>
    <div className="platform-ai-workspace">
    <section className={`platform-ai-transcript${activePanel==='chat'?' is-active':''}`} aria-label="היסטוריית שיחה">
      {messages.length===0&&<div className="platform-ai-empty"><div className="platform-ai-orb">✦</div><h2>מה תרצה להקים היום?</h2><p>לדוגמה: ״אני רוצה Demo Resource בשם test-123 באזור אירלנד.״</p></div>}
      {messages.map((item,index)=><article key={index} className={`platform-ai-message platform-ai-${item.role}`}>
        <div className="platform-ai-avatar">{item.role==='user'?'אתה':'✦'}</div>
        <div><div className="platform-ai-bubble">{item.content}</div>{Boolean(item.tools?.length)&&<p className="platform-ai-tools">נבדק מול Backstage: {item.tools?.join(' · ')}</p>}</div>
      </article>)}
      {busy&&<div className="platform-ai-status" aria-live="polite">בודק את הנתונים מול Backstage…</div>}
      <div ref={bottom}/>
    </section>
    <aside className={`platform-ai-draft${activePanel==='draft'?' is-active':''}`} aria-label="טיוטת הבקשה" aria-live="polite">
      <div className="platform-ai-draft-head">
        <span className="platform-ai-draft-eyebrow">REQUEST DRAFT</span>
        <span className={`platform-ai-draft-state ${requestDraft?.readyForReview?'ready':''}`}>
          {requestDraft?.readyForReview?'מוכנה לסקירה':'טיוטה בלבד'}
        </span>
      </div>
      <h2>פרטי הבקשה</h2>
      {!requestDraft ? <p className="platform-ai-draft-empty">הטיוטה תופיע כאן אחרי שהעוזר יבחר Template וישמור נתונים מאומתים.</p> : <>
        <p className="platform-ai-draft-template">{requestDraft.title}</p>
        <p className="platform-ai-draft-ref" dir="ltr">{requestDraft.templateRef}</p>
        <DraftControls key={`${requestDraft.templateRef}:${review?.fingerprint??''}:${review?.confirmedAt??''}`} draft={requestDraft} review={review} sessionId={session.current}
          disabled={busy||!!submission} submissionEnabled={submissionEnabled} submission={submission}
          onSubmission={setSubmission} onChange={(next,nextReview)=>{setRequestDraft(next);setReview(nextReview);}} />
      </>}
      <p className="platform-ai-draft-no-submit">ה-AI אינו יכול לשלוח בעצמו. רק אישור אנושי מפורש יפתח משימה למנגנון האישורים.</p>
    </aside>
    </div>
    {error&&<div className="platform-ai-error" role="alert">{error}</div>}
    {(!compact||activePanel==='chat')&&<form className="platform-ai-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      <textarea rows={2} maxLength={2000} placeholder="כתוב בקשה או שאלה…" aria-label="כתוב הודעה" value={draft} disabled={busy||!!submission} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
      <button type="submit" className="platform-ai-submit" disabled={busy||!!submission||!draft.trim()}>שלח</button>
    </form>}
    <footer className="platform-ai-footer">Model API / MCP · Demo · אחרי הגשה התחל שיחה חדשה · הודעות אינן נשמרות בדפדפן</footer>
  </div>;
}
