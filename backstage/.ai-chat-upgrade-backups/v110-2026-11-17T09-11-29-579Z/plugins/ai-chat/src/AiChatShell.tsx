import {useCallback,useEffect,useState} from 'react';
import {discoveryApiRef,fetchApiRef,useApi} from '@backstage/core-plugin-api';
import ChatBubbleOutlineIcon from '@material-ui/icons/ChatBubbleOutline';
import CloseIcon from '@material-ui/icons/Close';
import {AiChatPage} from './AiChatPage';
import './chat.css';

export interface ChatAvailability {enabled:boolean;configured:boolean;canManage:boolean}

/** Global app-root element: survives client-side page and tab navigation. */
export function AiChatShell(){
  const discovery=useApi(discoveryApiRef),fetchApi=useApi(fetchApiRef);
  const [enabled,setEnabled]=useState(false);
  const [open,setOpen]=useState(false);
  const refresh=useCallback(async()=>{
    try{
      const base=await discovery.getBaseUrl('ai-chat');
      const response=await fetchApi.fetch(`${base}/availability`,{cache:'no-store'});
      if(!response.ok) throw new Error('Availability not accessible');
      const data=await response.json() as ChatAvailability;
      setEnabled(data.enabled===true);
      if(data.enabled!==true) setOpen(false);
    }catch{
      // Fail closed: never expose the control when the server is unreachable.
      setEnabled(false);setOpen(false);
    }
  },[discovery,fetchApi]);
  useEffect(()=>{
    void refresh();
    const interval=window.setInterval(()=>void refresh(),10000);
    const onFocus=()=>void refresh();
    const onVisibility=()=>{if(document.visibilityState==='visible')void refresh();};
    const onSettingsChange=()=>void refresh();
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('platform-ai-availability-changed',onSettingsChange);
    return()=>{
      window.clearInterval(interval);
      window.removeEventListener('focus',onFocus);
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('platform-ai-availability-changed',onSettingsChange);
    };
  },[refresh]);
  useEffect(()=>{
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open]);
  if(!enabled)return null;
  return <div className="platform-ai-widget">
    {!open&&<button type="button" className="platform-ai-launcher" aria-label="פתח עוזר פלטפורמה" title="Platform AI" onClick={()=>{void refresh();setOpen(true);}}>
      <ChatBubbleOutlineIcon fontSize="medium"/>
      <span>AI</span>
    </button>}
    <aside className={`platform-ai-drawer${open?' is-open':''}`} aria-label="עוזר הפלטפורמה" aria-hidden={!open}>
      <div className="platform-ai-drawer-top" dir="rtl">
        <div><span className="platform-ai-drawer-kicker">PLATFORM ASSISTANT</span><strong>עוזר הפלטפורמה</strong></div>
        <button type="button" aria-label="סגור צ'אט" title="סגור" onClick={()=>setOpen(false)}><CloseIcon/></button>
      </div>
      {/* Always mounted while enabled: closing or navigating does not reset the chat/draft. */}
      <AiChatPage compact/>
    </aside>
  </div>;
}
