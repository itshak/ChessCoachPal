"use client";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {Disclosure} from "@/components/ui/disclosure";
import {useRef,useState,type FormEvent} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {CoachingLocationFields} from "@/components/teacher/CoachingLocationFields";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {coachingLocationSchema,type CoachingLocation} from "@/lib/coaching-location";
import {zonedTimeToUtc,toLocalDateString} from "@/lib/schedule";
import type {CanonicalCalendarRow} from "@/lib/server/canonical-calendar-read";
type Mode="keep"|"unknown"|"observed"|"planned";
const modes=["keep","unknown","observed","planned"] as const;
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
function localTime(instant:string,zone:string){
 const date=new Date(instant);
 return toLocalDateString(date,zone)+"T"+new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date);
}
function locationOf(input:unknown){const p=coachingLocationSchema.safeParse(input);return p.success?p.data:null;}
export function SessionObservationsEditor({session,onSaved,children}:{children?:React.ReactNode;session:CanonicalCalendarRow;onSaved:()=>void}){
 const t=useTranslations("calendar"),confirm=useConfirm(),toError=useLocalizedApiError();
 const zone=session.local_timezone||"UTC";
 const locale=useLocale();
 const words=locale.startsWith("he")?{outcome:"עבודת המורה",worked:"בוצעה עבודה",available:"זמינות / ביטול",not_performed:"לא בוצעה עבודה",unknown:"לא ידוע",keep:"ללא שינוי",note:"תיעוד עבודת המורה",date:"בסיס תאריך לחיוב",planned:"תאריך מתוכנן",actual:"תאריך בפועל",unreviewed:"טרם נבדק"}:
 locale.startsWith("ru")?{outcome:"Работа тренера",worked:"Работа выполнена",available:"Доступность / отмена",not_performed:"Работа не выполнена",unknown:"Неизвестно",keep:"Без изменений",note:"Подтверждение работы",date:"Дата для расчёта",planned:"Плановая дата",actual:"Фактическая дата",unreviewed:"Не проверено"}:
 {outcome:"Instructor service",worked:"Work performed",available:"Availability / cancellation",not_performed:"Not performed",unknown:"Unknown",keep:"Keep recorded value",note:"Instructor service evidence",date:"Financial service date basis",planned:"Planned date",actual:"Actual date",unreviewed:"Not reviewed"};
 const [outcome,setOutcome]=useState<"keep"|"unknown"|"worked"|"available"|"not_performed">("keep");
 const [outcomeNote,setOutcomeNote]=useState(session.instructor_outcome_note??"");
 const [dateBasis,setDateBasis]=useState<"keep"|"planned"|"actual"|"unreviewed">("keep");
 const [startMode,setStartMode]=useState<Mode>("keep"),[durationMode,setDurationMode]=useState<Mode>("keep"),[locationMode,setLocationMode]=useState<Mode>("keep");
 const [start,setStart]=useState(session.actual_starts_at?localTime(session.actual_starts_at,zone):"");
 const [duration,setDuration]=useState(session.actual_duration_minutes==null?"":String(session.actual_duration_minutes));
 const [location,setLocation]=useState<CoachingLocation|null>(locationOf(session.actual_location));
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const retry=useRef<{signature:string;id:string}|null>(null),lock=useRef(false);
 const changed=[startMode,durationMode,locationMode,outcome,dateBasis].some(m=>m!=="keep");
 const origin=(mode:Mode)=>mode==="unknown"?"unknown":mode==="planned"?"teacher_confirmed_planned":"teacher_observed";
 function chooser(label:string,value:Mode,onChange:(m:Mode)=>void){
  return <label className="block text-sm">{label}<ArkSelect className={field} value={value} onChange={e=>onChange(e.target.value as Mode)}>
   {modes.map(m=><option key={m} value={m}>{t(m==="keep"?"keepObservation":m==="unknown"?"unknownObservation":m==="planned"?"confirmedPlanned":"enterObservation")}</option>)}
  </ArkSelect></label>;
 }
 async function save(e:FormEvent){
  e.preventDefault();if(!changed||lock.current)return;
  lock.current=true;setBusy(true);setError("");
  try{
   const changes:Record<string,unknown>={};
   if(startMode!=="keep"){
    const actual=startMode==="unknown"?null:startMode==="planned"?session.starts_at:zonedTimeToUtc(start.slice(0,10),start.slice(11,16),zone,"reject").toISOString();
    changes.actualStart=actual;changes.actualStartOrigin=origin(startMode);
   }
   if(durationMode!=="keep"){
    const actual=durationMode==="unknown"?null:durationMode==="planned"?session.duration_minutes:Number(duration);
    if(actual!==null&&(!Number.isInteger(actual)||actual<1||actual>480))throw Error(t("invalidObservation"));
    changes.actualDuration=actual;changes.actualDurationOrigin=origin(durationMode);
   }
   if(locationMode!=="keep"){
    const actual=locationMode==="unknown"?null:locationMode==="planned"?locationOf(session.planned_location):locationOf(location);
    if(actual===null&&locationMode!=="unknown")throw Error(t("invalidObservation"));
    changes.actualLocation=actual;changes.actualLocationOrigin=origin(locationMode);
   }
   if(outcome!=="keep"){
    changes.instructorOutcome=outcome;changes.instructorOutcomeNote=outcome==="unknown"?"":outcomeNote;
   }
   if(dateBasis!=="keep")changes.financialServiceDateBasis=dateBasis==="unreviewed"?null:dateBasis;
   if(!await confirm({message:t("confirmObservations")}))return;
   const review={sessionId:session.id,expectedUpdatedAt:session.updated_at,changes,attendance:[],confirmed:true};
   const signature=JSON.stringify(review);if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};
   const r=await fetch("/api/coaching/lesson.observe",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...review,idempotencyKey:retry.current.id})});
   const result=await r.json().catch(()=>null);
   if(!r.ok)throw Object.assign(Error(result?.error??t("saveError")),{code:result?.code});
   onSaved();
  }catch(e){setError(toError(e,t("saveError")));}finally{lock.current=false;setBusy(false);}
 }
 return <Disclosure className="cal-observations" triggerClassName="font-medium" label={<><LibraryIcon name="pencil"/>{t("editObservations")}</>}>
 {children}
 <form className="space-y-3 mt-3" onSubmit={save}>
 <p className="text-xs text-muted">{t("observationsHint")}</p>
 {error&&<p role="alert" className="text-error text-sm">{error}</p>}
 <fieldset disabled={busy} className="space-y-3">
 <label className="block text-sm">{words.outcome}: {words[session.instructor_outcome??"unknown"]}
  <ArkSelect className={field} value={outcome} onChange={e=>setOutcome(e.target.value as typeof outcome)}>
   {(["keep","unknown","worked","available","not_performed"] as const).filter(x=>x!=="worked"||session.status==="completed").map(x=><option key={x} value={x}>{words[x]}</option>)}
  </ArkSelect></label>
 {outcome!=="keep"&&outcome!=="unknown"&&<label className="block text-sm">{words.note}<ArkTextarea className={field} rows={2} maxLength={1000} value={outcomeNote} onChange={e=>setOutcomeNote(e.target.value)}/></label>}
 <label className="block text-sm">{words.date}: {words[session.financial_service_date_basis??"unreviewed"]}
  <ArkSelect className={field} value={dateBasis} onChange={e=>setDateBasis(e.target.value as typeof dateBasis)}>
   {(["keep","unreviewed","planned","actual"] as const).map(x=><option key={x} value={x}>{words[x]}</option>)}
  </ArkSelect></label>
 {chooser(t("observedStart"),startMode,setStartMode)}
 {startMode==="observed"&&<label className="block text-sm">{t("localTimeZone",{zone})}<ArkInput className={field} type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)}/></label>}
 {chooser(t("observedDuration"),durationMode,setDurationMode)}
 {durationMode==="observed"&&<label className="block text-sm">{t("observedDuration")}<ArkInput className={field} type="number" min={1} max={480} step={1} required value={duration} onChange={e=>setDuration(e.target.value)}/></label>}
 {chooser(t("observedContext"),locationMode,setLocationMode)}
 {locationMode==="observed"&&<CoachingLocationFields value={location} onChange={setLocation} nullLabel="unknown"/>}
 <ArkButton className="cal-action" disabled={busy||!changed}>{t("saveSessionChanges")}</ArkButton>
 </fieldset></form></Disclosure>;
}
