"use client";
import {useRef,useState} from "react";
import {useTranslations} from "next-intl";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {toLocalDateString,formatLessonTime} from "@/lib/schedule";
import {combinationPreviewResultSchema,type CombinationPreview,type OccurrenceRosterRequest} from "@/lib/occurrence-roster-contract";
import type {CanonicalCalendarRow} from "@/lib/server/canonical-calendar-read";
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
export function OccurrenceCombinationEditor({anchor,sessions,nowIso,onSaved}:{anchor:CanonicalCalendarRow;sessions:CanonicalCalendarRow[];nowIso:string;onSaved:(targetId:string)=>void}){
 const t=useTranslations("calendar"),localize=useLocalizedApiError();
 const [active,setActive]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState<string[]>([]),[title,setTitle]=useState(anchor.title),[reason,setReason]=useState(""),[review,setReview]=useState<CombinationPreview|null>(null);
 const retry=useRef<{signature:string;id:string}|null>(null);
 const day=toLocalDateString(new Date(anchor.starts_at),anchor.local_timezone);
 const candidates=sessions.filter(s=>s.id!==anchor.id&&!s.projection&&s.status==="scheduled"&&s.starts_at>nowIso&&s.workplace_id===anchor.workplace_id&&s.local_timezone===anchor.local_timezone&&s.duration_minutes===anchor.duration_minutes&&toLocalDateString(new Date(s.starts_at),s.local_timezone)===day);
 const names=new Map([anchor,...candidates].flatMap(s=>s.participants.map(p=>[p.studentId,p.name] as const)));
 if(anchor.projection||anchor.status!=="scheduled"||anchor.starts_at<=nowIso||!candidates.length)return null;
 function invalidate(){setReview(null);setError("");retry.current=null;}
 function change(id:string){invalidate();setSelected(current=>current.includes(id)?current.filter(s=>s!==id):[...current,id]);}
 async function post(payload:OccurrenceRosterRequest){const response=await fetch("/api/coaching/occurrence-rosters",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const body=await response.json().catch(()=>null);if(!response.ok)throw Object.assign(new Error(body?.error??t("saveError")),{code:body?.code});return body;}
 function selection(){return {bookings:[anchor,...candidates.filter(s=>selected.includes(s.id))].map(s=>({sessionId:s.id,expectedUpdatedAt:s.updated_at})).sort((a,b)=>a.sessionId.localeCompare(b.sessionId)),anchorSessionId:anchor.id,title:title.trim()};}
 async function preview(){if(!title.trim()||!selected.length)return;setBusy(true);setError("");setReview(null);try{setReview(combinationPreviewResultSchema.parse(await post({action:"combinePreview",input:selection()})));}catch(e){setError(localize(e,t("saveError")));}finally{setBusy(false);}}
 async function confirm(){if(!review||reason.trim().length<8)return;const input={...selection(),expectedHash:review.previewHash,reason:reason.trim(),confirmed:true as const};const signature=JSON.stringify(input);if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};setBusy(true);setError("");try{const result=await post({action:"combineCommit",input:{...input,idempotencyKey:retry.current.id}});if(typeof result?.session?.id!=="string")throw Error(t("saveError"));retry.current=null;onSaved(result.session.id);}catch(e){setError(localize(e,t("saveError")));}finally{setBusy(false);}}
 return <section className="space-y-3" aria-label={t("combineAppointments")}>
  <ArkButton className="cal-action" aria-expanded={active} disabled={busy} onClick={()=>setActive(v=>!v)}><LibraryIcon name="people"/>{t("combineAppointments")}</ArkButton>
  {active&&<><p>{t("combineInstructions")}</p><p><strong>{t("combineAnchor")}</strong> · <bdi>{anchor.title}</bdi> · {formatLessonTime(anchor.starts_at,anchor.local_timezone)}</p>
   <div className="space-y-1">{candidates.map(s=><label className="flex items-center gap-2" key={s.id}><ArkInput type="checkbox" disabled={busy||!selected.includes(s.id)&&selected.length>=9} checked={selected.includes(s.id)} onChange={()=>change(s.id)}/><span><bdi>{s.title}</bdi> · {formatLessonTime(s.starts_at,s.local_timezone)} · <bdi>{s.participants.map(p=>p.name).join(", ")}</bdi></span></label>)}</div>
   <label>{t("lessonTitle")}<ArkInput className={field} maxLength={160} value={title} onChange={e=>{invalidate();setTitle(e.target.value);}}/></label>
   <ArkButton className="cal-action" disabled={busy||selected.length<1||!title.trim()} onClick={preview}>{t("reviewCombination")}</ArkButton>
   {busy&&<p role="status">{t("reviewingRoster")}</p>}{error&&<p role="alert">{error}</p>}
   {review&&<div className="space-y-2" role="region" aria-label={t("combinedLessonPreview")}><h4>{t("combinedLessonPreview")}</h4>
    <p><bdi>{review.title}</bdi> · {formatLessonTime(review.startsAt,anchor.local_timezone)} · {t("minutes",{count:review.durationMinutes})}</p>
    <ul>{review.studentIds.map(id=><li key={id}><bdi>{names.get(id)??id}</bdi>{review.guestIds.includes(id)?" · "+t("lessonGuest"):""}</li>)}</ul>
    <p>{t(review.retainGroupHost?"combineGroupRetained":"combineNewBooking")}</p><p>{t("combineNoFinancialEffects")}</p>
    <label>{t("rosterChangeReason")}<ArkInput className={field} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <ArkButton className="cal-action" disabled={busy||reason.trim().length<8} onClick={confirm}>{t("confirmCombination")}</ArkButton>
   </div>}
  </>}
 </section>;
}
