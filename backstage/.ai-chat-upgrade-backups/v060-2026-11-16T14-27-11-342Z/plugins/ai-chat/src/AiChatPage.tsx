import {useCallback,useEffect,useRef,useState} from 'react';
import {discoveryApiRef,fetchApiRef,useApi} from '@backstage/core-plugin-api';
import './chat.css';
type ChatMessage={role:'user'|'assistant';content:string;tools?:string[]};
type Reply={reply:string;sessionId:string;toolsUsed:string[]};
export function AiChatPage(){
  const discovery=useApi(discoveryApiRef),api=useApi(fetchApiRef);
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const session=useRef<string|undefined>(undefined),bottom=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'});},[messages,busy]);
  const reset=useCallback(()=>{if(busy)return;session.current=undefined;setMessages([]);setDraft('');setError('');},[busy]);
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
    <section className="platform-ai-transcript" aria-label="היסטוריית שיחה">
      {messages.length===0&&<div className="platform-ai-empty"><div className="platform-ai-orb">✦</div><h2>מה תרצה להקים היום?</h2><p>לדוגמה: ״אני רוצה Demo Resource בשם test-123 באזור אירלנד.״</p></div>}
      {messages.map((item,index)=><article key={index} className={`platform-ai-message platform-ai-${item.role}`}>
        <div className="platform-ai-avatar">{item.role==='user'?'אתה':'✦'}</div>
        <div><div className="platform-ai-bubble">{item.content}</div>{Boolean(item.tools?.length)&&<p className="platform-ai-tools">נבדק מול Backstage: {item.tools?.join(' · ')}</p>}</div>
      </article>)}
      {busy&&<div className="platform-ai-status" aria-live="polite">בודק את הנתונים מול Backstage…</div>}
      <div ref={bottom}/>
    </section>
    {error&&<div className="platform-ai-error" role="alert">{error}</div>}
    <form className="platform-ai-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      <textarea rows={2} maxLength={2000} placeholder="כתוב בקשה או שאלה…" aria-label="כתוב הודעה" value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
      <button type="submit" className="platform-ai-submit" disabled={busy||!draft.trim()}>שלח</button>
    </form>
    <footer className="platform-ai-footer">Model API / MCP · Read-only demo · הודעות אינן נשמרות בדפדפן</footer>
  </div>;
}
