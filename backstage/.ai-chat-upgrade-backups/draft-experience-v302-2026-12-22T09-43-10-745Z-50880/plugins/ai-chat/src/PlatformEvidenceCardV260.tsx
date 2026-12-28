import { Fragment,useRef,useState } from 'react';
import { cleanTemplateRefs, templateCardTitle } from './templateDisplay';

/** UI-only schema; server creates values from strictly sanitized MCP output. */
export type RequestMeta = {createdAt?:string;updatedAt?:string;ownerGroup?:string;workflowPhase?:string;hasWorkflow?:boolean;internalAction?:boolean;approvalScope?:string;approval?:{mode:string;granted:number;required:number;remaining:number;rejected:boolean};gates?:{count:number;steps:{index?:number;name?:string;group?:string;scope:string;requiredInputs?:number}[]}};
export type RequestRow = {id:number;state:string;resource:string} & RequestMeta;
export type RequestPage = {matched?:number;countExact?:boolean;counts?:Record<string,number>;scope?:'mine'|'actionable'|'visible'|'admin';offset?:number;nextOffset?:number|null;dateFilter?:string};

export type AdminOverview = {kind:'admin-overview';source:'Pluto';matched?:number;countExact:boolean;counts:Record<string,number>;maintenance:boolean;cleanup:{enabled:boolean;counts:Record<string,number>;countExact:boolean;lastSync?:string;syncError:boolean}};
export type OperatorReport={kind:'operator-report';title:string;source:'Pluto'|'Catalog';metrics:{label:string;value:string}[];rows:{label:string;details:string[]}[];note:string;href:'/quota'|'/catalog'|'/admin'|'/requests';more:boolean};
export type ActionPreview={kind:'action-preview';challengeId:string;expiresAt:string;title:string;details:string[];fields:{name:string;required:boolean;options?:string[]}[];requestIds:number[];warning?:string};
type ActionResult={kind:'action-result';title:string;outcomes:{label:string;status:'completed'|'rejected'|'unknown'|'unchanged';detail:string}[]};
type ActionHandler=(challengeId:string,values:Record<string,string>,cancel?:boolean)=>Promise<unknown>;
export type PlatformCard =
  | ActionPreview
  | OperatorReport
  | AdminOverview
  | {kind:'diagnosis';requestId:number;state:string;resource:string;category:string;status:string;nextSteps:string[];confidence:'high'|'medium'|'low';evidence:{source:string;kind:string;value:string}[];limits:string[];sources:{pluto:string;argo:string;scaffolder:string}}
  | ({kind:'request';requestId:number;state:string;resource:string;category?:string;source:'Pluto'} & RequestMeta)
  | ({kind:'request-list';items:RequestRow[];source:'Pluto'} & RequestPage)
  | {kind:'resource-list';items:{ref:string;type:string;owner?:string;linkedRequests?:{id:number;createdAt?:string}[];linkageAvailable?:boolean}[];source:'Catalog'}
  | {kind:'template-list';items:{ref:string;title:string;description:string;owner?:string}[];source:'Catalog';matched?:number;more?:boolean};

const states:Record<string,string>={
  PENDING_APPROVAL:'ממתינה לאישור',APPROVED:'אושרה',IN_PROGRESS:'בתהליך',AWAITING_INPUT:'ממתינה לקלט',
  SUCCEEDED:'הצליחה',FAILED:'נכשלה',REJECTED:'נדחתה',EXPIRED:'פג תוקף',UNKNOWN:'לא ידוע',
};
const categories:Record<string,string>={TIMEOUT:'חריגה מזמן',PERMISSION:'הרשאות',CONNECTIVITY:'תקשורת',CAPACITY:'מגבלת משאבים',VALIDATION:'אימות נתונים',NOT_FOUND:'משאב חסר',UNKNOWN:'לא סווג'};
const evidenceLabels:Record<string,string>={request_state:'מצב בקשה',tracked_workflow_phase:'שלב מתועד',sanitized_error_category:'קטגוריית שגיאה',workflow_phase:'שלב Workflow',workflow_state:'מצב Workflow'};
function State({value}:{value:string}){
  const tone=value==='FAILED'||value==='REJECTED'?'is-failed':value==='SUCCEEDED'?'is-done':value==='PENDING_APPROVAL'?'is-pending':'';
  return <span className={`platform-ai-evidence-status ${tone}`}>{states[value]||states.UNKNOWN}</span>;
}
function CatalogRef({value}:{value:string}){
  const matched=/^resource:([a-z0-9._-]+)\/([a-z0-9._-]+)$/i.exec(value);
  if(!matched)return <span dir="ltr" className="platform-ai-ltr">{value}</span>;
  return <a href={`/catalog/${encodeURIComponent(matched[1])}/resource/${encodeURIComponent(matched[2])}`} dir="ltr" className="platform-ai-ltr">{value}</a>;
}
function DateValue({value}:{value?:string}){
  if(!value||!Number.isFinite(Date.parse(value)))return <span>לא ידוע</span>;
  return <bdi dir="ltr">{new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',dateStyle:'medium',timeStyle:'short'}).format(new Date(value))} UTC</bdi>;
}
function RequestDetails({view}:{view:RequestMeta}){
  return <div className="platform-ai-card-meta">
    <p>נוצר: <DateValue value={view.createdAt}/></p><p>עודכן: <DateValue value={view.updatedAt}/></p>
    {view.approvalScope==='admin_only'?<p>אישור התחלתי: מנהלי הפלטפורמה</p>:view.approvalScope==='parent_cleanup'?<p>אישור בירושה מבקשת Cleanup</p>:view.ownerGroup?<p>צוות אישור: <bdi>{view.ownerGroup}</bdi> או מנהל</p>:<p>צוות מאשר: לא הוחזר</p>}
    {view.approval&&<p>אישורים: <bdi>{view.approval.granted}/{view.approval.required}</bdi> <bdi>{view.approval.mode}</bdi>{view.approval.remaining>0&&!view.approval.rejected?` · חסרים ${view.approval.remaining}`:view.approval.rejected?' · קיימת דחייה':''}</p>}
    {view.workflowPhase?<p>מצב Workflow מתועד: <bdi>{view.workflowPhase}</bdi></p>:view.hasWorkflow===false?<p>{view.internalAction?'פעולה פנימית ללא Workflow':'אין Workflow מתועד'}</p>:null}
    {view.gates&&view.gates.count>0&&<div>שלבים ממתינים: {view.gates.count}<ul>{view.gates.steps.map((g,i)=><li key={i}><bdi>{g.index??i+1}. {g.name??'שלב'}</bdi> · <bdi>{g.group??(g.scope==='admin_only'?'מנהל בלבד':'לא ידוע')}</bdi>{g.requiredInputs!==undefined?` · ${g.requiredInputs} שדות חובה`:''}</li>)}</ul><small>נתוני השלב לפי המעקב של Pluto; הרשאה סופית נבדקת בעת פעולה.</small></div>}
  </div>;
}
function Source({value}:{value:'Pluto'|'Catalog'}){
  return <span className="platform-ai-evidence-source">{value}</span>;
}
/** Read-only, React-escaped presentation based on the backend-verified payload. */
function RequestLink({id}:{id:number}){
  return Number.isSafeInteger(id)&&id>0?<a href={`/requests/${id}`} dir="ltr" className="platform-ai-evidence-request-id">#{id}</a>:null;
}
const actionErrors:Record<string,string>={action_unavailable:'האישור אינו זמין או פג תוקף. בקש להכין פעולה חדשה.',action_changed_reprepare:'הנתונים השתנו מאז ההכנה. לא בוצעה פעולה; יש להכין אותה מחדש.',admin_required:'נדרשת הרשאת אדמין.',pluto_retry_admin_only:'Pluto מתיר Retry לאדמינים בלבד כרגע.',pluto_approval_permission_required:'אין הרשאת Pluto הנדרשת לפעולה.',action_busy:'פעולה נוספת על היעד מתבצעת.',missing_gate_field:'מלא את כל שדות החובה.',invalid_gate_field:'ערך שאינו מתאים לשדה.'};
function ActionConfirmation({view,onAction}:{view:ActionPreview;onAction?:ActionHandler}){
  const [values,setValues]=useState<Record<string,string>>({});const [pending,setPending]=useState(false);
  const [result,setResult]=useState<ActionResult>();const [error,setError]=useState('');const [closed,setClosed]=useState(false);
  const lock=useRef(false);
  const missing=view.fields.some(f=>f.required&&!values[f.name]?.trim());
  async function send(cancel=false){
    if(!onAction||pending||closed||result||lock.current||(!cancel&&missing))return;
    lock.current=true;setPending(true);setError('');
    try{
      const data=await onAction(view.challengeId,cancel?{}:values,cancel);
      if(cancel){if(!(data&&typeof data==='object'&&'cancelled' in data&&data.cancelled===true))throw Error('action_unavailable');setClosed(true);return;}
      if(!data||typeof data!=='object'||!('kind' in data)||data.kind!=='action-result'||!('outcomes' in data)||!Array.isArray(data.outcomes))throw Error('action_unavailable');
      setResult(data as ActionResult);setClosed(true);
      // Re-read authoritative state on completed, uncertain or already-applied writes.
      if(data.outcomes.some((outcome: {status?: string} | null) => outcome && ['completed', 'unknown', 'unchanged'].includes(outcome.status ?? ''))) {
        window.dispatchEvent(new Event('pluto:platform-data-changed'));
        if(view.requestIds.length)window.dispatchEvent(new CustomEvent('pluto:ai-watch',{detail:{ids:view.requestIds}}));
      }
    }catch(e){
      const code=e instanceof Error?e.message:'';
      setError(actionErrors[code]||'התוצאה אינה ודאית. בדוק במסך Pluto לפני ניסיון נוסף.');
      if(!['missing_gate_field','invalid_gate_field'].includes(code))setClosed(true);
    }finally{lock.current=false;setPending(false);}
  }
  const status={completed:'התקבל ב־Pluto',rejected:'לא בוצע / נדחה',unknown:'תוצאה לא ודאית',unchanged:'ללא שינוי'};
  return <section dir="rtl" className="platform-ai-evidence" aria-label={view.title}>
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><strong>{view.title}</strong></div><Source value="Pluto"/></header>
    {result?<><ul className="platform-ai-evidence-items">{result.outcomes.map((r,i)=><li key={i}><div className="platform-ai-evidence-item-title"><strong dir="auto">{r.label}</strong><small>{r.detail}</small></div><span className={'platform-ai-evidence-status '+(r.status==='completed'?'is-done':r.status==='rejected'?'is-failed':'is-pending')}>{status[r.status]??'לא ידוע'}</span></li>)}</ul><p className="platform-ai-evidence-caution">התקבלו תוצאות הביצוע. מצב הבקשה עשוי להמשיך להשתנות ב־Pluto.</p></>:<>
      <ul className="platform-ai-evidence-items">{view.details.map((line,i)=><li key={i}><span dir="auto">{line}</span></li>)}</ul>
      {view.warning&&<p className="platform-ai-evidence-caution">{view.warning}</p>}
      {!closed&&view.fields.map(f=><label key={f.name} style={{display:'grid',gap:4,marginBlock:8}}><span dir="auto">{f.name}{f.required?' *':''}</span>{f.options?<select aria-label={f.name} disabled={pending||!onAction} value={values[f.name]??''} onChange={e=>setValues(v=>({...v,[f.name]:e.target.value}))}><option value="">בחר ערך</option>{f.options.map((v,i)=><option key={i} value={v}>{v}</option>)}</select>:<input aria-label={f.name} disabled={pending||!onAction} dir="auto" maxLength={500} value={values[f.name]??''} onChange={e=>setValues(v=>({...v,[f.name]:e.target.value}))}/>}</label>)}
      {error&&<p role="alert" className="platform-ai-evidence-caution">{error}</p>}
      {closed&&!error?<p>הפעולה בוטלה.</p>:!closed&&<><p className="platform-ai-evidence-caution">טרם בוצעה פעולה. האישור תקף לחמש דקות או עד הודעה חדשה. בדוק את היעדים לפני אישור.</p><div className="platform-ai-choice-row"><button type="button" disabled={!onAction||pending} onClick={()=>void send(true)}>ביטול</button><button type="button" disabled={!onAction||pending||missing} onClick={()=>void send()}>{pending?'בודק ומבצע…':'אשר ובצע'}</button></div></>}
    </>}
    <footer className="platform-ai-evidence-footer"><a href={view.title.includes('מכסת')?'/quota':view.title.includes('תחזוקה')?'/admin':'/requests'}>למסך המקור</a></footer>
  </section>;
}
export function PlatformEvidenceCard({view,onAction}:{view:PlatformCard;onAction?:ActionHandler}){
  if(view.kind==='action-preview')return <ActionConfirmation key={view.challengeId} view={view} onAction={onAction}/>;
  if(view.kind==='operator-report')return <section dir="rtl" className="platform-ai-evidence" aria-label={view.title}>
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><strong>{view.title}</strong></div><Source value={view.source}/></header>
    {view.metrics.length>0&&<div className="platform-ai-evidence-metrics">{view.metrics.map((m,i)=><div key={i}><strong><bdi>{m.value}</bdi></strong><span>{m.label}</span></div>)}</div>}
    {view.rows.length>0&&<ul className="platform-ai-evidence-items">{view.rows.map((r,i)=><li key={i}><div className="platform-ai-evidence-item-title"><strong dir="auto">{r.label}</strong>{r.details.map((d,j)=><small key={j} dir="auto">{d}</small>)}</div></li>)}</ul>}
    <p className="platform-ai-evidence-caution">{view.note}{view.more?' · קיימות תוצאות נוספות.':''}</p><footer className="platform-ai-evidence-footer"><a href={view.href}>למסך המקור</a></footer>
  </section>;
  if(view.kind==='admin-overview')return <section dir="rtl" className="platform-ai-evidence" aria-label="סקירת אדמין">
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><strong>סקירת הפלטפורמה</strong></div><Source value="Pluto"/></header>
    <div className="platform-ai-evidence-metrics">
      <div><strong>{view.matched??'—'}</strong><span>{view.countExact?'סה״כ בקשות':'בקשות (חלקי)'}</span></div>
      <div><strong>{view.counts.PENDING_APPROVAL??'—'}</strong><span>ממתינות לאישור</span></div>
      <div><strong>{view.counts.FAILED??'—'}</strong><span>נכשלו</span></div>
    </div>
    <div className="platform-ai-card-meta"><p>Maintenance: <strong>{view.maintenance?'פעיל':'כבוי'}</strong></p><p>Cleanup Registry: <strong>{view.cleanup.enabled?'פעיל':'כבוי'}</strong></p>
    {view.cleanup.enabled&&<><p>ממתינים: {view.cleanup.counts.pending??'—'} · במעקב: {view.cleanup.counts.tracked??'—'} · חסומים: {view.cleanup.counts.blocked??'—'}</p>
      {view.cleanup.lastSync&&<p>סנכרון אחרון: <DateValue value={view.cleanup.lastSync}/></p>}{view.cleanup.syncError&&<p>דווחה שגיאת סנכרון; בדוק במסך Admin.</p>}</>}
      {!view.cleanup.countExact&&<small>נתוני Cleanup חלקיים</small>}
    </div>
    <footer className="platform-ai-evidence-footer"><a href="/admin">למסך Admin</a><a href="/requests">לכל הבקשות</a></footer>
  </section>;
  if(view.kind==='diagnosis')return <section dir="rtl" className="platform-ai-evidence" aria-label={`אבחון בקשה ${view.requestId}`}>
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><span className="platform-ai-evidence-icon" aria-hidden="true">!</span><strong>אבחון בקשה <RequestLink id={view.requestId}/></strong></div><State value={view.state}/></header>
    <p className="platform-ai-evidence-resource" dir="auto">{view.resource}</p>
    <div className="platform-ai-evidence-result"><span>קטגוריית הכשל</span><strong>{view.status==='NOT_FAILED'?'אין כשל פעיל':categories[view.category]||categories.UNKNOWN}</strong></div>
    <p className="platform-ai-evidence-caution">{view.category==='UNKNOWN'?'לא נמצאה סיבת שורש מוכחת בנתונים הזמינים.':'סיווג על בסיס נתוני Pluto, לא אבחנה מוכחת של סיבת השורש.'}</p>
    {view.nextSteps.length>0&&<div className="platform-ai-evidence-steps"><strong>המשך בדיקה מומלץ</strong><ul>{view.nextSteps.map((s,i)=><li key={i}>{s}</li>)}</ul></div>}
    <details className="platform-ai-evidence-details"><summary>ראיות ומקורות ({view.evidence.length})</summary><ul>{view.evidence.map((x,i)=><li key={i}><span>{evidenceLabels[x.kind]||x.kind}</span><strong dir="auto">{x.value}</strong><small>{x.source}</small></li>)}</ul>
      <p className="platform-ai-evidence-caution">Scaffolder: {view.sources.scaffolder==='not_checked'?'לא נבדק':view.sources.scaffolder} · Argo: {view.sources.argo==='not_checked'?'לא נבדק':view.sources.argo==='tracked_via_pluto'?'מעקב דרך Pluto':view.sources.argo}</p>
    </details>
    <footer className="platform-ai-evidence-footer"><Source value="Pluto"/><span>ודאות: {view.confidence==='low'?'נמוכה':view.confidence==='medium'?'בינונית':'גבוהה'}</span></footer>
  </section>;
  if(view.kind==='request')return <section dir="rtl" className="platform-ai-evidence" aria-label={`מצב בקשה ${view.requestId}`}>
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><span className="platform-ai-evidence-icon" aria-hidden="true">#</span><strong>בקשה <RequestLink id={view.requestId}/></strong></div><State value={view.state}/></header>
    <p className="platform-ai-evidence-resource" dir="auto">{view.resource}</p>
    <RequestDetails view={view}/>
    <footer className="platform-ai-evidence-footer"><Source value="Pluto"/></footer>
  </section>;
  if(view.kind==='request-list'){
    const failed=view.counts?.FAILED??view.items.filter(x=>x.state==='FAILED').length;
    const pending=view.counts?.PENDING_APPROVAL??view.items.filter(x=>x.state==='PENDING_APPROVAL').length;
    return <section dir="rtl" className="platform-ai-evidence" aria-label="רשימת בקשות">
      <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><span className="platform-ai-evidence-icon" aria-hidden="true">▤</span><strong>{view.scope==='actionable'?'בקשות הממתינות לפעולה':view.scope==='admin'?'בקשות הפלטפורמה':view.scope==='visible'?'בקשות גלויות':'הבקשות שלי'}</strong></div><Source value="Pluto"/></header>
      <div className="platform-ai-evidence-metrics">
        <div><strong>{view.matched??view.items.length}</strong><span>{view.countExact?'סה״כ תואמות':view.matched!==undefined?'תואמות (חלקי)':'מוצגות'}</span></div>
        <div><strong>{failed}</strong><span>{view.counts?'נכשלו בסינון':'נכשלו בעמוד'}</span></div>
        <div><strong>{pending}</strong><span>{view.counts?'ממתינות לאישור בסינון':'ממתינות בעמוד'}</span></div>
      </div>
      <p className="platform-ai-list-caption">{view.dateFilter&&<bdi>{view.dateFilter} · </bdi>}מוצגות {view.items.length}{view.nextOffset!=null?' · קיימות תוצאות נוספות':''}</p><ul className="platform-ai-evidence-items">{view.items.map(item=><li key={item.id}><div className="platform-ai-evidence-item-title"><RequestLink id={item.id}/><small dir="auto">{item.resource}</small>{item.createdAt&&<small><DateValue value={item.createdAt}/></small>}{item.approval&&<small>אישורים <bdi>{item.approval.granted}/{item.approval.required}</bdi></small>}{item.ownerGroup&&<small>צוות: <bdi>{item.ownerGroup}</bdi></small>}</div><State value={item.state}/></li>)}</ul>
      <footer className="platform-ai-evidence-footer"><span>{view.scope==='actionable'?'תור פעולות לפי Pluto; הפעולה עצמה דורשת אימות נוסף.':'מידע לפי הרשאות המשתמש'}</span></footer>
    </section>;
  }
  if(view.kind==='template-list')return <section dir="rtl" className="platform-ai-evidence" aria-label="תבניות זמינות">
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><span className="platform-ai-evidence-icon" aria-hidden="true">▦</span><strong>Templates זמינים ({view.items.length})</strong></div><Source value="Catalog"/></header>
    <ul className="platform-ai-evidence-items">{view.items.map(item=><li key={item.ref}>
      <div className="platform-ai-evidence-item-title"><strong dir="auto">{templateCardTitle(item)}</strong>{view.items.some(other=>other.ref!==item.ref&&templateCardTitle(other).toLowerCase()===templateCardTitle(item).toLowerCase())&&<small dir="ltr" className="platform-ai-ltr">{cleanTemplateRefs(item.ref)}</small>}{item.description&&<small dir="auto">{cleanTemplateRefs(item.description)}</small>}{item.owner&&<small>בעל השירות: <bdi>{item.owner}</bdi></small>}</div>
    </li>)}</ul>
    <footer className="platform-ai-evidence-footer"><span>הצגה אינה הרשאת יצירה.{view.more?' קיימות תוצאות נוספות.':''}</span></footer>
  </section>;
  return <section dir="rtl" className="platform-ai-evidence" aria-label="משאבים גלויים">
    <header className="platform-ai-evidence-top"><div className="platform-ai-evidence-heading"><span className="platform-ai-evidence-icon" aria-hidden="true">▦</span><strong>משאבים ({view.items.length})</strong></div><Source value="Catalog"/></header>
    <ul className="platform-ai-evidence-items">{view.items.map(item=><li key={item.ref}><CatalogRef value={item.ref}/><div className="platform-ai-evidence-item-title"><small className="platform-ai-evidence-resource-type">{item.type}</small>{item.owner&&<small>בעל המשאב: <bdi>{item.owner}</bdi></small>}{item.linkageAvailable&&item.linkedRequests?.length?<small>בקשות CREATE מקושרות: {item.linkedRequests.map(r=><Fragment key={r.id}><RequestLink id={r.id}/> </Fragment>)}</small>:item.linkageAvailable?<small>לא נמצאה בקשת CREATE מקושרת בנתונים הנגישים</small>:null}</div></li>)}</ul>
    <footer className="platform-ai-evidence-footer"><span>משאבים שגלויים לך ב־Catalog</span></footer>
  </section>;
}
// platform-ai-v291-live-ui-sync
// platform-ai-v300-watch-actions
