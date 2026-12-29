"use client";
import {useRef,useState} from "react";
import {useTranslations} from "next-intl";
import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {occurrenceInspectResultSchema,type OccurrenceInspect,type OccurrenceRosterRequest} from "@/lib/occurrence-roster-contract";
import type {CanonicalCalendarRow} from "@/lib/server/canonical-calendar-read";
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
export function OccurrenceRosterEditor({session,students,onSaved}:{session:CanonicalCalendarRow;students:{id:string;name:string}[];onSaved:()=>void}){
 const t=useTranslations("calendar"),localize=useLocalizedApiError();
 const [review,setReview]=useState<OccurrenceInspect|null>(null),[active,setActive]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [ids,setIds]=useState<string[]>([]),[search,setSearch]=useState(""),[reason,setReason]=useState(""),[policy,setPolicy]=useState<"include"|"exclude"|"">("");
 const [policyReason,setPolicyReason]=useState("");
 const retry=useRef<{signature:string,id:string}|null>(null);
 const all=new Map([...students,...session.participants.map(p=>({id:p.studentId,name:p.name}))].map(p=>[p.id,p.name]));
 function requestId(input:object){const signature=JSON.stringify(input);if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};return retry.current.id;}
 async function post(payload:OccurrenceRosterRequest){const response=await fetch("/api/coaching/occurrence-rosters",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const body=await response.json().catch(()=>null);if(!response.ok)throw Object.assign(new Error(body?.error??t("saveError")),{code:body?.code});return body;}
 async function load(){setActive(true);setBusy(true);setError("");setReview(null);setSearch("");setReason("");setPolicyReason("");try{
  const ref=session.projection?{source:"series" as const,seriesId:session.projection.seriesId,occurrenceDate:session.projection.on,expectedSlotRevision:session.projection.slotRevision}:{source:"session" as const,sessionId:session.id};
  const data=occurrenceInspectResultSchema.parse(await post({action:"inspect",input:ref}));setReview(data);setIds(data.studentIds);setPolicy(data.guestCoachPolicy??"");
 }catch(e){setError(localize(e,t("saveError")));}finally{setBusy(false);}}
 function toggle(id:string){setIds(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);}
 const same=review&&JSON.stringify([...review.studentIds].sort())===JSON.stringify([...ids].sort());
 const memberIds=new Set(review?.memberIds??[]),originalIds=new Set(review?.studentIds??[]),originalGuests=new Set(review?.guestIds??[]);
 function isGuest(id:string){return !!review?.groupId&&(originalGuests.has(id)||(!originalIds.has(id)&&!memberIds.has(id)));}
 async function save(){if(!review||!ids.length||ids.length>50||!review.canEdit||(!session.projection&&(same||reason.trim().length<8)))return;
  setBusy(true);setError("");try{
   const sorted=[...ids].sort();
   if(session.projection){const input={seriesId:session.projection.seriesId,occurrenceDate:session.projection.on,expectedSlotRevision:session.projection.slotRevision,studentIds:sorted,guestIds:sorted.filter(id=>!memberIds.has(id)),rosterDigest:review.rosterDigest!,confirmed:true as const};await post({action:"materialize",input:{...input,idempotencyKey:requestId(input)}});}
   else{const input={sessionId:session.id,studentIds:sorted,addedGuestIds:sorted.filter(id=>!originalIds.has(id)&&isGuest(id)),expectedUpdatedAt:review.expectedUpdatedAt,reason:reason.trim(),confirmed:true as const};await post({action:"correct",input:{...input,idempotencyKey:requestId(input)}});}
   retry.current=null;onSaved();
  }catch(e){setError(localize(e,t("saveError")));}finally{setBusy(false);}}
 async function reviewPolicy(){if(!review||session.projection||!policy||policyReason.trim().length<8||!same)return;setBusy(true);setError("");try{
  const input={sessionId:session.id,expectedUpdatedAt:review.expectedUpdatedAt,policy,reason:policyReason.trim(),confirmed:true as const};await post({action:"reviewCompensation",input:{...input,idempotencyKey:requestId(input)}});retry.current=null;onSaved();
 }catch(e){setError(localize(e,t("saveError")));}finally{setBusy(false);}}
 return <section className="space-y-3" aria-label={t("editOccurrenceRoster")}>
  <ArkButton className="cal-action" aria-expanded={active} disabled={busy} onClick={()=>active?setActive(false):load()}><LibraryIcon name="people"/>{t("editOccurrenceRoster")}</ArkButton>
  {active&&<>{busy&&<p role="status">{t("reviewingRoster")}</p>}{error&&<p role="alert">{error} <ArkButton onClick={load} disabled={busy}>{t("reviewGroupRoster")}</ArkButton></p>}
  {review&&!review.canEdit&&<p role="status">{t("privateRosterFixed")}</p>}
  {review?.canEdit&&<><p>{t("occurrenceOnlyRoster")}</p><p role="status">{t("selectedLearners",{count:ids.length})}</p>
   <div className="flex flex-wrap gap-2">{ids.map(id=><ArkButton key={id} className="coach-pick" disabled={busy} onClick={()=>toggle(id)} aria-label={t("removeLearner",{name:all.get(id)??id})}>{all.get(id)??id}{isGuest(id)?" · "+t("lessonGuest"):""}<LibraryIcon name="close"/></ArkButton>)}</div>
   <label>{t("searchLearners")}<ArkInput className={field} value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <div className="max-h-48 overflow-auto space-y-1">{[...all].filter(([id,name])=>!ids.includes(id)&&name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(([id,name])=><ArkButton key={id} className="coach-pick" disabled={busy||ids.length>=50} onClick={()=>toggle(id)}>{name}<LibraryIcon name="plus"/></ArkButton>)}</div>
   {!session.projection&&<label>{t("rosterChangeReason")}<ArkInput className={field} value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>}
   <ArkButton className="cal-action" disabled={busy||!ids.length||ids.length>50||(!session.projection&&(!!same||reason.trim().length<8))} onClick={save}>{t(session.projection?"bookReviewedRoster":"saveRosterCorrection")}</ArkButton>
   {!session.projection&&review.guestIds.length>0&&<div className="space-y-2"><h4>{t("guestCompensationTitle")}</h4><p>{t("guestCompensationExplanation")}</p>
    <label>{t("guestCompensationPolicy")}<ArkSelect className={field} value={policy} onChange={e=>setPolicy(e.target.value as typeof policy)}><option value="">{t("guestCompensationUnreviewed")}</option><option value="include">{t("guestCompensationInclude")}</option><option value="exclude">{t("guestCompensationExclude")}</option></ArkSelect></label>
    <label>{t("rosterChangeReason")}<ArkInput className={field} value={policyReason} maxLength={1000} onChange={e=>setPolicyReason(e.target.value)}/></label>
    <ArkButton className="cal-action" disabled={busy||!same||!policy||policyReason.trim().length<8} onClick={reviewPolicy}>{t("saveGuestCompensation")}</ArkButton>
   </div>}
  </>}
  </>}
 </section>;
}
