/** Local, authorized request metadata and card presentation. No remote provider calls. */
const safeText=(s:unknown,n=90):string=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,n):'';
const labels:Record<string,string>={
  PENDING_APPROVAL:'ממתינה לאישור',APPROVED:'אושרה',IN_PROGRESS:'האוטומציה רצה',
  AWAITING_INPUT:'ממתינה לקלט נוסף',SUCCEEDED:'הסתיימה בהצלחה',FAILED:'נכשלה',
  REJECTED:'נדחתה',EXPIRED:'פג תוקף',
};
export const reasons:Record<string,string>={
  TIMEOUT:'חריגה מזמן ההמתנה',PERMISSION:'הרשאות',CONNECTIVITY:'תקשורת',
  CAPACITY:'עומס או מגבלת משאבים',VALIDATION:'נתוני קלט לא תקינים',
  NOT_FOUND:'רכיב שלא נמצא',UNKNOWN:'סיבה שאינה מסווגת',
};
const rec=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const arr=(v:unknown)=>Array.isArray(v)?v:[];
export type RequestMeta = {createdAt?:string;updatedAt?:string;ownerGroup?:string;workflowPhase?:string;hasWorkflow?:boolean;internalAction?:boolean;approvalScope?:string;approval?:{mode:string;granted:number;required:number;remaining:number;rejected:boolean};gates?:{count:number;steps:{group?:string;scope:string;requiredInputs?:number}[]}};
export type RequestRow = {id:number;state:string;resource:string} & RequestMeta;
export type RequestPage = {matched?:number;countExact?:boolean;counts?:Record<string,number>;scope?:'mine'|'actionable';offset?:number;nextOffset?:number|null;dateFilter?:string};
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:undefined;
export function requestMetadata(r:Record<string,unknown>):RequestMeta{
  const a=rec(r.approval),g=rec(r.gates);
  const granted=count(a.granted),required=count(a.required),remaining=count(a.remaining),gateCount=count(g.count);
  const group=(v:unknown)=>typeof v==='string'&&/^group:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(v)&&v.length<=190?v:undefined;
  const date=(v:unknown)=>typeof v==='string'&&v.length<=35&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))?v:undefined;
  return {createdAt:date(r.createdAt),updatedAt:date(r.updatedAt),ownerGroup:group(r.ownerGroup),
    workflowPhase:typeof r.workflowPhase==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(r.workflowPhase)?r.workflowPhase:undefined,
    hasWorkflow:typeof r.hasWorkflow==='boolean'?r.hasWorkflow:undefined,internalAction:typeof r.internalAction==='boolean'?r.internalAction:undefined,
    approvalScope:['admin_only','parent_cleanup','owner_group_or_admin'].includes(String(r.approvalScope))?String(r.approvalScope):undefined,
    approval:granted!==undefined&&required!==undefined&&required>0&&remaining!==undefined&&remaining===Math.max(0,required-granted)&&['SINGLE','N_OF_M'].includes(String(a.mode))?{mode:String(a.mode),granted,required,remaining,rejected:a.rejected===true}:undefined,
    gates:gateCount!==undefined?{count:gateCount,steps:arr(g.steps).slice(0,20).map(rec).filter(x=>['step_group','owner_group','admin_only'].includes(String(x.scope))).map(x=>({group:group(x.group),scope:String(x.scope),requiredInputs:count(x.requiredInputs)}))}:undefined};
}
export function requestPage(payload:Record<string,unknown>):RequestPage{
  const raw=rec(payload.counts),counts:Record<string,number>={};
  for(const state of Object.keys(labels)){const n=count(raw[state]);if(n!==undefined)counts[state]=n;}
  const matched=count(payload.matched);
  const f=rec(payload.filter);
  const day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:undefined;
  return {matched,countExact:payload.countExact===true,counts:Object.keys(counts).length===8&&Object.values(counts).reduce((a,b)=>a+b,0)===matched?counts:undefined,
    scope:payload.scope==='actionable'?'actionable':'mine',offset:count(payload.offset),nextOffset:payload.nextOffset===null?null:count(payload.nextOffset),
    dateFilter:count(f.lastDays)?`אחרונים: ${f.lastDays} ימים (UTC)`:day(f.from)||day(f.to)?`${day(f.from)??'…'} — ${day(f.to)??'…'} (UTC)`:undefined};
}
export type PlatformCard =
  | {kind:'diagnosis';requestId:number;state:string;resource:string;category:string;status:string;nextSteps:string[];confidence:'high'|'medium'|'low';evidence:{source:string;kind:string;value:string}[];limits:string[];sources:{pluto:string;argo:string;scaffolder:string}}
  | ({kind:'request';requestId:number;state:string;resource:string;category?:string;source:'Pluto'} & RequestMeta)
  | ({kind:'request-list';items:RequestRow[];source:'Pluto'} & RequestPage)
  | {kind:'resource-list';items:{ref:string;type:string;owner?:string}[];source:'Catalog'};
const stateSafe=(v:unknown):string=>labels[String(v)]?String(v):'UNKNOWN';
const categorySafe=(v:unknown):string=>reasons[String(v)]?String(v):'UNKNOWN';
const requestResource=(value:Record<string,unknown>)=>[safeText(value.resourceType,50),safeText(value.resourceName,70)].filter(Boolean).join('/')||'—';
const suggestedSteps:Record<string,string[]>={
  TIMEOUT:['בדוק את מגבלת הזמן של התהליך.','בקש מצוות הפלטפורמה לבדוק אם מותר לבצע ניסיון נוסף.'],
  PERMISSION:['בדוק לאיזו זהות נדרשות הרשאות.','פנה לבעל המשאב לקבלת הרשאות בדרך המאושרת.'],
  CONNECTIVITY:['בדוק זמינות ותעודות של שירות התשתית.','בקש בדיקת תקשורת מצוות הפלטפורמה.'],
  CAPACITY:['בדוק מגבלות Quota ומשאבים זמינים.','בדוק מול בעל הסביבה האם צריך להגדיל מכסה.'],
  VALIDATION:['בדוק את שדות ה־Template והתנאים הנדרשים.','תקן נתונים דרך הטופס הרגיל לפני ניסיון חוזר.'],
  NOT_FOUND:['בדוק אם המשאב שאליו מפנים קיים.','אמת Namespace ושם עם בעל השירות.'],
  UNKNOWN:['פתח את פרטי הבקשה ב־Pluto.','בקש מצוות הפלטפורמה בדיקה נוספת של נתוני השגיאה המורשים.'],
};
function present(name:string,payload:Record<string,unknown>):PlatformCard|undefined{
  if(name==='diagnose_failed_request'){
    const r=rec(payload.request),d=rec(payload.diagnosis),src=rec(payload.sources);
    if(!Number.isSafeInteger(r.id))return undefined;
    return {kind:'diagnosis',requestId:Number(r.id),state:stateSafe(r.state),resource:requestResource(r),
      category:categorySafe(d.category),status:safeText(d.status,30),nextSteps:d.status==='NOT_FAILED'?[]:suggestedSteps[categorySafe(d.category)]||suggestedSteps.UNKNOWN,confidence:['high','medium','low'].includes(String(d.confidence))?d.confidence as 'high'|'medium'|'low':'low',
      evidence:arr(payload.evidence).slice(0,8).map(rec).map(v=>({source:safeText(v.source,35),kind:safeText(v.kind,40),value:safeText(v.value,80)})),
      limits:arr(payload.limitations).slice(0,5).map(v=>safeText(v,180)),
      sources:{pluto:safeText(src.pluto,24),argo:safeText(src.argo,24),scaffolder:safeText(src.scaffolder,24)}};
  }
  if(name==='get_my_request_status'){
    const r=rec(payload.request);if(!Number.isSafeInteger(r.id))return undefined;
    return {kind:'request',requestId:Number(r.id),state:stateSafe(r.state),resource:requestResource(r),category:categorySafe(r.failureCategory),source:'Pluto',...requestMetadata(r)};
  }
  if(name==='list_my_requests'||name==='list_actionable_requests')return {kind:'request-list',items:arr(payload.requests).slice(0,25).map(rec).filter(r=>Number.isSafeInteger(r.id)).map(r=>({id:Number(r.id),state:stateSafe(r.state),resource:requestResource(r),...requestMetadata(r)})),source:'Pluto',...requestPage(payload),scope:name==='list_actionable_requests'?'actionable':'mine'};
  if(name==='get_resource_summary'){
    const r=rec(payload.resource),ref=safeText(r.ref,190);
    return /^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(ref)?{kind:'resource-list',items:[{ref,type:safeText(r.type,80),owner:safeText(r.owner,140)||undefined}],source:'Catalog'}:undefined;
  }
  if(name==='list_visible_resources'||name==='list_my_resources')return {kind:'resource-list',items:arr(payload.resources).slice(0,25).map(rec).map(r=>({ref:safeText(r.ref,190),type:safeText(r.type,80),owner:safeText(r.owner,140)||undefined})).filter(r=>/^resource:[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(r.ref)),source:'Catalog'};
  return undefined;
}
export {present as presentSelfServiceView};
