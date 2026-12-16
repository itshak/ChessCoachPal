"use client";

import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {CoachingLocationFields} from "@/components/teacher/CoachingLocationFields";
import {coachingLocationSchema,type CoachingLocation} from "@/lib/coaching-location";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import {useState} from "react";
import {useTranslations,useLocale} from "next-intl";
import {useRouter} from "next/navigation";
import {useToast} from "@/components/ui/toast";
import type {CanonicalMakeupCredit} from "@/lib/server/canonical-makeup-service";
import {formatLessonDate,zonedTimeToUtc} from "@/lib/schedule";

type Workplace={id:string;name:string;localToday:string;timezone:string};
const field="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm";
export function CanonicalMakeupPanel({
 credits,workplaces,timezone,personalToday,
}:{credits:CanonicalMakeupCredit[];workplaces:Workplace[];timezone:string;personalToday:string}){
 const router=useRouter(),{showToast}=useToast();
 const t=useTranslations("scheduling"),d=useTranslations("nativeDefaults"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const [selected,setSelected]=useState<CanonicalMakeupCredit|null>(null);
 const targetVenue=selected?workplaces.find(w=>w.id===selected.workplaceId):undefined;
 const [date,setDate]=useState(personalToday);
 const [time,setTime]=useState("16:00");
 const [location,setLocation]=useState<CoachingLocation|null>(null);
 const [durationResolution,setDurationResolution]=useState<"inherit"|"specified"|"unspecified">("specified");
 const [duration,setDuration]=useState("45");
 const [requestId,setRequestId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 function choose(credit:CanonicalMakeupCredit){
  const venue=workplaces.find(w=>w.id===credit.workplaceId);
  setSelected(credit);setDate(venue?.localToday??personalToday);setTime("16:00");setLocation(null);setDurationResolution("specified");setDuration(String(credit.durationMinutes));setRequestId(null);
 }
 const validDuration=durationResolution!=="specified"||(duration.trim()!==""&&Number.isInteger(Number(duration))&&Number(duration)>=15&&Number(duration)<=480);
 const validLocation=location===null||coachingLocationSchema.safeParse(location).success;
 async function save(){
  if(!selected||!validDuration||!validLocation)return;
  if(!targetVenue||!date||!time){showToast(t("makeupDateError"),"error");return;}
  setBusy(true);
  const idempotencyKey=requestId??crypto.randomUUID();
  setRequestId(idempotencyKey);
  try{
   const res=await fetch("/api/coaching/makeup.create",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
     studentId:selected.studentId,sourceSessionId:selected.sourceSessionId,
     expectedSourceRevision:selected.sourceRevision,expectedAttendanceRevision:selected.attendanceRevision,
     startsAt:zonedTimeToUtc(date,time,targetVenue.timezone,"reject").toISOString(),
     durationResolution,durationMinutes:durationResolution==="specified"?Number(duration):null,
     location,
     idempotencyKey,confirmed:true,
    }),
   });
   const result=await res.json().catch(()=>({}));
   if(!res.ok)throw new Error(result.error??t("makeupError"));
   setSelected(null);setRequestId(null);
   showToast(result.replayed?t("bookingConfirmed"):t("booked"));
   router.refresh();
  }catch(error){
   showToast(toUserError(error, t("cannotSchedule")),"error");
  }finally{setBusy(false)}
 }
 return <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
  <h2 className="font-semibold">{t("makeupTitle")}</h2>
  <p className="text-xs text-muted">
   {t("makeupIntro")}
  </p>
  {credits.length===0?<p className="text-sm text-muted">{t("noCredits")}</p>:
   <div className="space-y-2">{credits.map(c=><div
     className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm"
     key={c.sourceSessionId+":"+c.studentId}>
     <div>
      <strong><bdi dir="auto">{c.studentName}</bdi></strong>
      <div className="text-xs text-muted">
       {locale==="en"?formatLessonDate(c.missedAt,c.sourceTimezone||timezone,"short"):
        new Intl.DateTimeFormat(locale,{dateStyle:"short",timeZone:c.sourceTimezone||timezone}).format(new Date(c.missedAt))}
       {" · "}{t("minutes",{count:c.durationMinutes})} · {
        c.status==="teacher_cancelled"?t("teacherCancelled"):
        c.status==="student_cancelled"?t("studentCancelled"):t("absence")}
      </div>
     </div>
     <ArkButton className="text-primary hover:underline" onClick={()=>choose(c)}>{t("bookMakeup")}</ArkButton>
    </div>)}</div>}
  {selected&&<div className="space-y-3 border-t border-border pt-3">
   <h3 className="font-medium text-sm">{t("makeupLessonFor",{name:selected.studentName})}</h3>
   <div className="grid sm:grid-cols-2 gap-3">
    <label className="text-sm">{t("date")}
     <ArkInput type="date" className={field} value={date}
      onChange={e=>{setDate(e.target.value);setRequestId(null)}}/>
    </label>
    <label className="text-sm">{t("localTime")}
     <ArkInput type="time" className={field} value={time}
      onChange={e=>{setTime(e.target.value);setRequestId(null)}}/>
    </label>
    <div className="text-sm">{t("teachingWorkplace")}: {targetVenue?.name??selected.sourceTimezone}{targetVenue&&" · "+targetVenue.timezone}</div>
    <label className="text-sm">{d("duration")}
     <ArkSelect className={field} aria-label={d("duration")} value={durationResolution}
      onValueChange={selectedValue=>{setDurationResolution(selectedValue as typeof durationResolution);setRequestId(null)}}>
      {(["specified","inherit","unspecified"] as const).map(mode=><option key={mode} value={mode}>{d(mode)}</option>)}
     </ArkSelect>
    </label>
    {durationResolution==="specified"&&<label className="text-sm">{d("minutes")}
     <ArkInput className={field} type="number" min={15} max={480} step={1} required value={duration}
      aria-invalid={!validDuration} onChange={e=>{setDuration(e.target.value);setRequestId(null)}}/>
    </label>}
   </div>
   <CoachingLocationFields value={location} onChange={next=>{setLocation(next);setRequestId(null)}} nullLabel="inherit"/>
   <div className="flex gap-3">
    <ArkButton disabled={busy||!targetVenue||!validDuration||!validLocation} onClick={save}
     className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm">
     {busy?t("booking"):t("confirmMakeup")}
    </ArkButton>
    <ArkButton className="rounded-lg border border-border px-4 py-2 text-sm"
     onClick={()=>setSelected(null)}>{t("cancel")}</ArkButton>
   </div>
  </div>}
 </section>;
}
