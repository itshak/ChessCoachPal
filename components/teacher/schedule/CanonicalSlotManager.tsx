"use client";
import {useState,useRef} from "react";
import {useRouter} from "next/navigation";
import {useTranslations,useLocale} from "next-intl";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useToast} from "@/components/ui/toast";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {addDays,zonedTimeToUtc} from "@/lib/schedule";
import {ScopedSeriesEditor} from "./ScopedSeriesEditor";
import {OriginalOccurrenceMove} from "./OriginalOccurrenceMove";
import {OriginalOccurrenceCancellation} from "./OriginalOccurrenceCancellation";

type Location={kind:string;delivery_mode:string;label:string|null;address:string|null;remote_platform:string|null;meeting_url:string|null};
export type Slot={
 id:string;series_id:string;student_id:string|null;group_id:string|null;workplace_id:string;
 day_of_week:number;start_time:string;duration_resolution:"inherit"|"specified"|"unspecified";duration_minutes:number|null;
 start_date:string;end_date:string|null;default_location:Location|null;active:boolean;updated_at:string;
 exceptions?:{id:string;original_occurrence_on:string;action:string;revision:number;revoked_at:string|null}[];
};
type Student={id:string;name:string};
type Group={id:string;name:string;workplace_id:string};
type Workplace={id:string;name:string;localToday:string;timezone:string};
type Action="create"|"split"|"retire"|"move"|"cancel"|"revoke";
type Draft={workplaceId:string;studentId:string;groupId:string;weekday:number;time:string;from:string;to:string;
 durationResolution:"inherit"|"specified"|"unspecified";minutes:number;locationKind:string;label:string;address:string;platform:string;url:string;
 original:string;reason:string;newDate:string;newTime:string;exceptionId:string;};
const field="w-full rounded-lg border border-border bg-background text-foreground px-3 py-2 text-sm";
const kinds=["inherit","unspecified","physical_venue","student_home","coach_home","online","telephone","other"] as const;
function locationOf(d:Draft):Location|null{
 if(d.locationKind==="inherit")return null;
 const remote=d.locationKind==="online",physical=["physical_venue","student_home","coach_home","other"].includes(d.locationKind);
 return {kind:d.locationKind,delivery_mode:remote?"video":d.locationKind==="telephone"?"telephone":d.locationKind==="unspecified"?"unspecified":d.locationKind==="other"?"other":"in_person",
 label:d.locationKind==="unspecified"?null:d.label.trim()||null,address:physical?d.address.trim()||null:null,
 remote_platform:remote?d.platform.trim()||null:null,meeting_url:remote?d.url.trim()||null:null};
}
function firstDate(slot:Slot,today:string){
 let d=slot.start_date>today?slot.start_date:today;
 while(new Date(d+"T12:00:00Z").getUTCDay()!==slot.day_of_week)d=addDays(d,1);
 return d;
}
export function CanonicalSlotManager({slots,students,groups=[],workplaces,today,personalToday,selectedWorkplaceId,durationOptions}:{
 slots:Slot[];students:Student[];groups?:Group[];workplaces:Workplace[];today:string;personalToday:string;selectedWorkplaceId:string|null;durationOptions:number[];
}){
 const t=useTranslations("scheduling"),n=useTranslations("nativeSeries"),locale=useLocale();
 const router=useRouter(),{showToast}=useToast(),confirm=useConfirm(),apiError=useLocalizedApiError();
 const [active,setActive]=useState<{action:Action;slot?:Slot}|null>(null);
 const [reviewPanel,setReviewPanel]=useState<{kind:"scoped"|"move"|"cancel";slot:Slot}|null>(null);
 const scopedLabel=useTranslations("scopedRecurrence"),moveLabel=useTranslations("occurrenceMove"),cancelLabel=useTranslations("occurrenceCancellation");
 const learnerLabel=(slot:Slot)=>slot.student_id?names.get(slot.student_id)??t("studentFallback"):groups.find(g=>g.id===slot.group_id)?.name??slot.group_id??t("studentFallback");
 const openReview=(kind:"scoped"|"move"|"cancel",slot:Slot)=>{setActive(null);setDraft(null);retry.current=null;setReviewPanel({kind,slot});};
 const closeReview=()=>{setReviewPanel(null);router.refresh();};
 const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false);
 const retry=useRef<{payload:string;id:string}|null>(null);
 const names=new Map(students.map(x=>[x.id,x.name]));
 const dayLabel=(day:number)=>new Intl.DateTimeFormat(locale,{weekday:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2023,0,1+day)));
 function open(action:Action,slot?:Slot){
  const wp=workplaces.find(w=>w.id===(slot?.workplace_id??selectedWorkplaceId))??(slot?undefined:workplaces[0]);
  const base=wp?.localToday??personalToday??today;
  // A new series begins on the selected venue's civil date; only changes
  // to existing series default to the next occurrence after today.
  const d=slot?firstDate(slot,addDays(base,1)):base;
  const loc=slot?.default_location;
  setDraft({workplaceId:wp?.id??"",studentId:slot?.student_id??"",groupId:slot?.group_id??"",
   weekday:slot?.day_of_week??new Date(d+"T12:00:00Z").getUTCDay(),time:slot?.start_time.slice(0,5)??"16:00",
   from:d,to:slot?.end_date??"",durationResolution:slot?.duration_resolution??"inherit",minutes:slot?.duration_minutes??60,
   locationKind:loc?.kind??"inherit",label:loc?.label??"",address:loc?.address??"",platform:loc?.remote_platform??"",url:loc?.meeting_url??"",
   original:d,reason:"",newDate:d,newTime:slot?.start_time.slice(0,5)??"16:00",exceptionId:""});
  setActive({action,slot});retry.current=null;
 }
 function edit(patch:Partial<Draft>){setDraft(d=>d?{...d,...patch}:null);retry.current=null;}
 const duration=(d:Draft)=>({durationResolution:d.durationResolution,durationMinutes:d.durationResolution==="specified"?d.minutes:null});
 async function submit(){
  if(!active||!draft)return;
  const d=draft,{action,slot}=active,wp=workplaces.find(w=>w.id===d.workplaceId);
  if(!wp){showToast(n("chooseWorkplace"),"error");return;}
  let path:string,method="POST",payload:Record<string,unknown>,reviewDate=action==="create"?d.from:d.original;
  const old=slot?.default_location;
  const sameLocation=old&&d.locationKind===old.kind&&d.label===(old.label??"")&&d.address===(old.address??"")&&d.platform===(old.remote_platform??"")&&d.url===(old.meeting_url??"");
  const reviewedLocation=sameLocation?old:locationOf(d);
  try{
   if(action==="create"){
    if(Boolean(d.studentId)===Boolean(d.groupId))throw Error(n("chooseScope"));
    path="/api/coaching/calendar/slots";
    payload={workplaceId:wp.id,studentId:d.studentId||null,groupId:d.groupId||null,weekday:d.weekday,localTime:d.time,from:d.from,to:d.to||null,location:reviewedLocation,...duration(d)};
   }else{
    if(!slot)throw Error(n("chooseScope"));
    if(action==="split"||action==="retire"){
     path="/api/coaching/calendar/slots/"+slot.id;method=action==="split"?"PATCH":"DELETE";
     payload={cutoff:d.original,expectedUpdatedAt:slot.updated_at,...(action==="split"?{localTime:d.time,location:reviewedLocation,...duration(d)}:{})};
    }else if(action==="revoke"){
     const ex=slot.exceptions?.find(e=>e.id===d.exceptionId&&e.action==="cancel"&&!e.revoked_at);
     if(!ex)throw Error(n("chooseException"));
     reviewDate=ex.original_occurrence_on;
     path="/api/coaching/series.revokeCancellation";payload={exceptionId:ex.id,expectedRevision:ex.revision};
    }else{
     path="/api/coaching/series.changeOccurrence";
     payload={seriesId:slot.series_id,on:d.original,expectedUpdatedAt:slot.updated_at,action:action==="move"?"reschedule":"cancel",
      newStart:action==="move"?zonedTimeToUtc(d.newDate,d.newTime,wp.timezone,"reject").toISOString():null,
      location:action==="move"?reviewedLocation:null,...(action==="move"?duration(d):{durationResolution:"inherit",durationMinutes:null}),reason:d.reason.trim()};
    }
   }
   const review=JSON.stringify({path,method,payload});
   if(!(await confirm({message:n("confirm",{action:n(`action.${action}` as const),date:reviewDate})})))return;
   if(retry.current?.payload!==review)retry.current={payload:review,id:crypto.randomUUID()};
   setBusy(true);
   const response=await fetch(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,idempotencyKey:retry.current.id,confirmed:true})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw Object.assign(Error(result.error??n("failed")),{code:result.code});
   setActive(null);setDraft(null);retry.current=null;showToast(n("saved"));router.refresh();
  }catch(error){showToast(apiError(error,n("failed")),"error");}
  finally{setBusy(false);}
 }
 const editDefaults=active?.action==="create"||active?.action==="split"||active?.action==="move";
 return <section className="rounded-xl border border-border bg-surface p-4 space-y-4">
  <div className="flex justify-between gap-3"><div><h2 className="font-semibold">{t("recurringTitle")}</h2><p className="text-xs text-muted">{n("intro")}</p></div>
   <ArkButton className="border border-primary px-3 py-2 rounded-lg text-primary text-sm" disabled={busy||!!reviewPanel} onClick={()=>open("create")}>{t("addWeekly")}</ArkButton>
  </div>
  {slots.length===0?<p className="text-sm text-muted">{t("noneRecurring")}</p>:slots.map(s=><div key={s.id} data-recurring-slot-id={s.id} className="border border-border rounded-lg px-3 py-2 space-y-2">
   <div className="text-sm font-medium">{s.student_id?names.get(s.student_id)??t("studentFallback"):groups.find(g=>g.id===s.group_id)?.name??s.group_id}</div>
   <div className="text-xs text-muted">{workplaces.find(w=>w.id===s.workplace_id)?.name??s.workplace_id} · {dayLabel(s.day_of_week)} {s.start_time.slice(0,5)} · {s.duration_minutes===null?n(`duration.${s.duration_resolution}` as const):t("minutes",{count:s.duration_minutes})} · {s.start_date} – {s.end_date??"∞"}</div>
   <div className="flex flex-wrap gap-3 text-sm">{s.active&&<>
    {(["split","retire","move"] as const).map(action=><ArkButton key={action} disabled={busy||!!reviewPanel} className="text-primary hover:underline" onClick={()=>open(action,s)}>{action==="move"?n("moveWithOverride"):n(`action.${action}` as const)}</ArkButton>)}
    <ArkButton disabled={busy||!!reviewPanel} className="text-primary hover:underline" onClick={()=>openReview("scoped",s)}>{scopedLabel("heading")}</ArkButton>
    <ArkButton disabled={busy||!!reviewPanel} className="text-primary hover:underline" onClick={()=>openReview("move",s)}>{moveLabel("heading")}</ArkButton>
    <ArkButton disabled={busy||!!reviewPanel} className="text-primary hover:underline" onClick={()=>openReview("cancel",s)}>{cancelLabel("heading")}</ArkButton>
   </>}</div>
   {!!s.exceptions?.length&&<div className="text-xs text-muted">{s.exceptions.filter(e=>!e.revoked_at).map(e=><div key={e.id}>{e.original_occurrence_on} · {e.action}</div>)}</div>}
  </div>)}
  {reviewPanel&&<div key={reviewPanel.kind+reviewPanel.slot.id}>
   {reviewPanel.kind==="scoped"?<ScopedSeriesEditor slot={reviewPanel.slot} learner={learnerLabel(reviewPanel.slot)} onClose={closeReview}/>:
    reviewPanel.kind==="move"?<OriginalOccurrenceMove slot={reviewPanel.slot} learner={learnerLabel(reviewPanel.slot)} onClose={closeReview}/>:
     <OriginalOccurrenceCancellation slot={reviewPanel.slot} learner={learnerLabel(reviewPanel.slot)} onClose={closeReview}/>}
  </div>}
  {active&&draft&&<div className="border-t border-border pt-4 space-y-3">
   <h3 className="font-semibold">{n(`action.${active.action}` as const)}</h3>
   <p className="text-sm text-muted">{n("reviewHint")}</p>
   {active.action==="create"&&<div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm">{t("workplace")}<ArkSelect className={field} value={draft.workplaceId} onChange={e=>edit({workplaceId:e.target.value,studentId:"",groupId:""})}><option value="">{n("chooseWorkplace")}</option>{workplaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</ArkSelect></label>
    <label className="text-sm">{t("student")}<ArkSelect className={field} value={draft.studentId} onChange={e=>edit({studentId:e.target.value,groupId:""})}><option value="">{t("chooseStudent")}</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</ArkSelect></label>
    <label className="text-sm">{n("group")}<ArkSelect className={field} value={draft.groupId} onChange={e=>edit({groupId:e.target.value,studentId:""})}><option value="">—</option>{groups.filter(g=>g.workplace_id===draft.workplaceId).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</ArkSelect></label>
    <label className="text-sm">{t("weekday")}<ArkSelect className={field} value={draft.weekday} onChange={e=>edit({weekday:Number(e.target.value)})}>{Array.from({length:7},(_,i)=><option key={i} value={i}>{dayLabel(i)}</option>)}</ArkSelect></label>
    <label className="text-sm">{t("starts")}<ArkInput className={field} type="date" value={draft.from} onChange={e=>edit({from:e.target.value})}/></label>
    <label className="text-sm">{t("ends")}<ArkInput className={field} type="date" value={draft.to} onChange={e=>edit({to:e.target.value})}/></label>
   </div>}
   {active.action!=="create"&&active.action!=="revoke"&&<label className="block text-sm">{n("originalDate")}<ArkInput className={field} type="date" value={draft.original} onChange={e=>edit({original:e.target.value})}/></label>}
   {active.action==="revoke"&&<label className="block text-sm">{n("chooseException")}<ArkSelect className={field} value={draft.exceptionId} onChange={e=>edit({exceptionId:e.target.value})}><option value="">—</option>{active.slot?.exceptions?.filter(e=>e.action==="cancel"&&!e.revoked_at).map(e=><option key={e.id} value={e.id}>{e.original_occurrence_on}</option>)}</ArkSelect></label>}
   {(active.action==="create"||active.action==="split")&&<label className="block text-sm">{t("localStart")}<ArkInput className={field} type="time" value={draft.time} onChange={e=>edit({time:e.target.value})}/></label>}
   {active.action==="move"&&<div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{n("newDate")}<ArkInput type="date" className={field} value={draft.newDate} onChange={e=>edit({newDate:e.target.value})}/></label><label className="text-sm">{t("localTime")}<ArkInput type="time" className={field} value={draft.newTime} onChange={e=>edit({newTime:e.target.value})}/></label></div>}
   {(active.action==="move"||active.action==="cancel")&&<label className="block text-sm">{n("reason")}<ArkTextarea className={field} value={draft.reason} maxLength={500} onChange={e=>edit({reason:e.target.value})}/></label>}
   {editDefaults&&<div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm">{t("duration")}<ArkSelect className={field} value={draft.durationResolution} onChange={e=>edit({durationResolution:e.target.value as Draft["durationResolution"]})}>{(["inherit","specified","unspecified"] as const).map(k=><option key={k} value={k}>{n(`duration.${k}` as const)}</option>)}</ArkSelect></label>
    {draft.durationResolution==="specified"&&<label className="text-sm">{t("duration")}<ArkSelect className={field} value={draft.minutes} onChange={e=>edit({minutes:Number(e.target.value)})}>{[...new Set([...durationOptions,30,45,60,90,draft.minutes])].filter(x=>x>=15&&x<=480).sort((a,b)=>a-b).map(m=><option key={m} value={m}>{t("minutes",{count:m})}</option>)}</ArkSelect></label>}
    <label className="text-sm">{n("location")}<ArkSelect className={field} value={draft.locationKind} onChange={e=>edit({locationKind:e.target.value,label:"",address:"",platform:"",url:""})}>{kinds.map(k=><option key={k} value={k}>{n(`locationKind.${k}` as const)}</option>)}</ArkSelect></label>
    {!["inherit","unspecified"].includes(draft.locationKind)&&<label className="text-sm">{n("label")}<ArkInput className={field} value={draft.label} onChange={e=>edit({label:e.target.value})}/></label>}
    {["physical_venue","student_home","coach_home","other"].includes(draft.locationKind)&&<label className="text-sm">{n("address")}<ArkInput className={field} value={draft.address} onChange={e=>edit({address:e.target.value})}/></label>}
    {draft.locationKind==="online"&&<><label className="text-sm">{n("platform")}<ArkInput className={field} value={draft.platform} onChange={e=>edit({platform:e.target.value})}/></label><label className="text-sm">{n("meetingUrl")}<ArkInput type="url" className={field} value={draft.url} onChange={e=>edit({url:e.target.value})}/></label></>}
   </div>}
   <div className="flex gap-3"><ArkButton disabled={busy} className="bg-primary text-primary-foreground px-4 py-2 rounded-lg" onClick={submit}>{busy?t("saving"):n("review")}</ArkButton><ArkButton disabled={busy} className="px-4 py-2" onClick={()=>{setActive(null);setDraft(null)}}>{t("cancel")}</ArkButton></div>
  </div>}
 </section>;
}
