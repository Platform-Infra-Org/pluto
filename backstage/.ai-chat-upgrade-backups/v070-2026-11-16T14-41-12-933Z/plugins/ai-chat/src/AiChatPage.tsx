import {useCallback,useEffect,useRef,useState} from 'react';
import {discoveryApiRef,fetchApiRef,useApi} from '@backstage/core-plugin-api';
import './chat.css';
type ChatMessage={role:'user'|'assistant';content:string;tools?:string[]};
type DraftField={path:string;title:string;type:string;required:boolean;uiField?:string;dependsOn?:string[];state:'filled'|'missing'|'optional'|'unsupported'};
type RequestDraft={templateRef:string;title:string;values:Record<string,string|number|boolean>;fields:DraftField[];missingFields:string[];issues:string[];readyForReview:boolean;checkedAt:string};
type Reply={reply:string;sessionId:string;toolsUsed:string[];draft?:RequestDraft|null};
export function AiChatPage(){
  const discovery=useApi(discoveryApiRef),api=useApi(fetchApiRef);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [requestDraft,setRequestDraft]=useState<RequestDraft|null>(null);
  const [draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const session=useRef<string|undefined>(undefined),bottom=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'});},[messages,busy]);
  const reset=useCallback(()=>{if(busy)return;session.current=undefined;setMessages([]);setDraft('');setError('');setRequestDraft(null);},[busy]);
  const send=useCallback(async()=>{
    const message=draft.trim();if(!message||busy||message.length>2000)return;
    setBusy(true);setError('');setDraft('');setMessages(prev=>[...prev,{role:'user',content:message}]);
    try{
      const endpoint=await discovery.getBaseUrl('ai-chat');
      const response=await api.fetch(`${endpoint}/chat`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,sessionId:session.current})});
      if(!response.ok)throw new Error(response.status===410?'פג תוקף השיחה. לחץ על שיחה חדשה.':`HTTP ${response.status}`);
      const payload:Reply=await response.json();
      if(!payload||typeof payload.reply!=='string'||typeof payload.sessionId!=='string')throw new Error('Invalid chat response');
      session.current=payload.sessionId;
      setRequestDraft(payload.draft??null);
      setMessages(prev=>[...prev,{role:'assistant',content:payload.reply,tools:Array.isArray(payload.toolsUsed)?payload.toolsUsed:[]}]);
    }catch(err){setError(err instanceof Error?err.message:'Could not send message');}
    finally{setBusy(false);}
  },[draft,busy,discovery,api]);
  return <div className="platform-ai" dir="rtl">
    <header className="platform-ai-head">
      <div><p className="platform-ai-eyebrow">PLATFORM / SELF-SERVICE</p><h1>עוזר הפלטפורמה</h1><p>שוחח עם Backstage בשפה טבעית. נבין את הבקשה לפני שנבצע פעולה.</p></div>
      <button type="button" className="platform-ai-secondary" disabled={busy} onClick={reset}>שיחה חדשה</button>
    </header>
    <div className="platform-ai-notice" role="note">מצב הדגמה לקריאה בלבד · תבניות Demo בלבד · אין יצירת Requests · אין להזין מידע פנימי רגיש או סודות למודל ציבורי</div>
    <div className="platform-ai-workspace">
    <section className="platform-ai-transcript" aria-label="היסטוריית שיחה">
      {messages.length===0&&<div className="platform-ai-empty"><div className="platform-ai-orb">✦</div><h2>מה תרצה להקים היום?</h2><p>לדוגמה: ״אני רוצה Demo Resource בשם test-123 באזור אירלנד.״</p></div>}
      {messages.map((item,index)=><article key={index} className={`platform-ai-message platform-ai-${item.role}`}>
        <div className="platform-ai-avatar">{item.role==='user'?'אתה':'✦'}</div>
        <div><div className="platform-ai-bubble">{item.content}</div>{Boolean(item.tools?.length)&&<p className="platform-ai-tools">נבדק מול Backstage: {item.tools?.join(' · ')}</p>}</div>
      </article>)}
      {busy&&<div className="platform-ai-status" aria-live="polite">בודק את הנתונים מול Backstage…</div>}
      <div ref={bottom}/>
    </section>
    <aside className="platform-ai-draft" aria-label="טיוטת הבקשה" aria-live="polite">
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
        <div className="platform-ai-draft-fields">
          {requestDraft.fields.map(field=><div className="platform-ai-draft-field" key={field.path}>
            <div className="platform-ai-draft-field-head"><strong>{field.title}</strong><span>{field.state==='filled'?'✓':field.state==='missing'?'נדרש':field.state==='unsupported'?'ממשק נפרד':'לא חובה'}</span></div>
            <div className="platform-ai-draft-value" dir="auto">{Object.prototype.hasOwnProperty.call(requestDraft.values,field.path)?String(requestDraft.values[field.path]):'—'}</div>
            <small dir="ltr">{field.path}</small>
          </div>)}
        </div>
        {requestDraft.missingFields.length>0&&<div className="platform-ai-draft-summary"><b>מה עוד חסר?</b><p>{requestDraft.missingFields.join(' · ')}</p></div>}
        {requestDraft.issues.length>0&&<div className="platform-ai-draft-warning"><b>דורש טיפול נוסף</b><p>{requestDraft.issues.join(' · ')}</p></div>}
        {requestDraft.readyForReview&&<div className="platform-ai-draft-summary"><b>כל שדות החובה הנתמכים מולאו.</b><p>הטיוטה מוכנה לסקירה בלבד. זו לא בדיקת הרשאה או אישור סופי להגשה.</p></div>}
      </>}
      <p className="platform-ai-draft-no-submit">אין כפתור שליחה · לא נוצר Request · ללא Provisioning</p>
    </aside>
    </div>
    {error&&<div className="platform-ai-error" role="alert">{error}</div>}
    <form className="platform-ai-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      <textarea rows={2} maxLength={2000} placeholder="כתוב בקשה או שאלה…" aria-label="כתוב הודעה" value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
      <button type="submit" className="platform-ai-submit" disabled={busy||!draft.trim()}>שלח</button>
    </form>
    <footer className="platform-ai-footer">Model API / MCP · Read-only demo · הודעות אינן נשמרות בדפדפן</footer>
  </div>;
}
