"use client";

import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import {useState} from "react";
import {useTranslations,useLocale} from "next-intl";
import {useRouter} from "next/navigation";
import {useToast} from "@/components/ui/toast";
import type {CanonicalMakeupCredit} from "@/lib/server/canonical-makeup-service";
import {formatLessonDate} from "@/lib/schedule";

type Workplace={id:string;name:string;localToday:string};
const field="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm";
export function CanonicalMakeupPanel({
 credits,workplaces,timezone,personalToday,selectedWorkplaceId,
}:{credits:CanonicalMakeupCredit[];workplaces:Workplace[];timezone:string;personalToday:string;selectedWorkplaceId:string|null}){
 const router=useRouter(),{showToast}=useToast();
 const t=useTranslations("scheduling"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const [selected,setSelected]=useState<CanonicalMakeupCredit|null>(null);
 const [date,setDate]=useState(personalToday);
 const [dateEdited,setDateEdited]=useState(false);
 const [time,setTime]=useState("16:00");
 const [workplaceId,setWorkplaceId]=useState("");
 const [homeVisit,setHomeVisit]=useState(false);
 const [requestId,setRequestId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 function choose(credit:CanonicalMakeupCredit){
  const venue=workplaces.find(w=>w.id===credit.workplaceId)??workplaces.find(w=>w.id===selectedWorkplaceId);
  setSelected(credit);setDate(venue?.localToday??personalToday);setDateEdited(false);setTime("16:00");
  setWorkplaceId(venue?.id??"");setHomeVisit(false);setRequestId(null);
 }
 async function save(){
  if(!selected)return;
  if(!date||!time){showToast(t("makeupDateError"),"error");return;}
  setBusy(true);
  const idempotencyKey=requestId??crypto.randomUUID();
  setRequestId(idempotencyKey);
  try{
   const res=await fetch("/api/coaching/calendar/private-sessions",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
     studentId:selected.studentId,workplaceId:workplaceId||null,
     makeupForSessionId:selected.sourceSessionId,
     date,time,durationMinutes:selected.durationMinutes,
     isHomeVisit:homeVisit,idempotencyKey,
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
      onChange={e=>{setDate(e.target.value);setDateEdited(true);setRequestId(null)}}/>
    </label>
    <label className="text-sm">{t("localTime")}
     <ArkInput type="time" className={field} value={time}
      onChange={e=>{setTime(e.target.value);setRequestId(null)}}/>
    </label>
    <label className="text-sm">{t("teachingWorkplace")}
     <ArkSelect className={field} value={workplaceId}
      onChange={e=>{const id=e.target.value;setWorkplaceId(id);setRequestId(null);
       if(!dateEdited)setDate(workplaces.find(w=>w.id===id)?.localToday??personalToday);}}>
      <option value="">{t("personal")}</option>
      {workplaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
     </ArkSelect>
    </label>
    <label className="flex gap-2 items-center text-sm">
     <ArkInput type="checkbox" checked={homeVisit}
      onChange={e=>{setHomeVisit(e.target.checked);setRequestId(null)}}/>
     {t("homeVisit")}
    </label>
   </div>
   <div className="flex gap-3">
    <ArkButton disabled={busy} onClick={save}
     className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm">
     {busy?t("booking"):t("confirmMakeup")}
    </ArkButton>
    <ArkButton className="rounded-lg border border-border px-4 py-2 text-sm"
     onClick={()=>setSelected(null)}>{t("cancel")}</ArkButton>
   </div>
  </div>}
 </section>;
}
