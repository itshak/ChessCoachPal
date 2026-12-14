"use client";

import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {formatLocalizedInstantDate} from "@/i18n/date-time";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {useLessonDrafts,type LessonDecision as Decision,type InstructorServiceChoice} from "./LessonDraftProvider";
import {useLocale,useTranslations} from "next-intl";
import type { DailyCombinedCommitInput } from "@/lib/server/daily-lesson-combined";

type Session={id:string;title:string;status:string;starts_at:string;sessionTimeZone:string};
type Person={studentId:string;name:string};
type Roster={sessionId:string;title:string;status:string;updatedAt:string;
 participants:Person[];studentIds:string[]};
class ExactReviewError extends Error {}
class CombinedResponseError extends Error {
 constructor(readonly status:number,readonly code:string){super(code)}
}
type MaterialOption={id:string;title:string};
type CombinedReview={material:MaterialOption;proposed:Omit<DailyCombinedCommitInput,"requestId"|"confirmed">};
async function combinedRequest<T>(action:"preview"|"commit",payload:object):Promise<T>{
 const result=await fetch("/api/coaching/lesson-completion",{method:"POST",cache:"no-store",
  headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});
 const body=await result.json();
 if(!result.ok)throw new CombinedResponseError(result.status,typeof body?.code==="string"?body.code:"DATABASE_ERROR");
 return body as T;
}
type Pin={sessionId:string;workplaceId:string|null};
type Register={student_id:string;status:string;note:string;updated_at:string|null};
const select="w-full min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-2 min-h-11 text-base text-foreground";
const statuses=["present","absent","late","excused"] as const;
function revisionOf(roster:Roster,decisions:Record<string,Decision>){
 return JSON.stringify([roster.updatedAt,roster.participants.map(p=>[p.studentId,decisions[p.studentId]?.expectedUpdatedAt??null]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
}

async function api<T>(action:string,args:Record<string,unknown>={},fallback="Unable to load lesson"):Promise<T>{
 const res=await fetch("/api/agent/v1",{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({action,...args}),cache:"no-store",
 });
 const value=await res.json() as {ok?:boolean;data?:T;error?:{message?:string;code:string}};
 if(!res.ok||!value.ok)
   throw new Error(value.error?.message??value.error?.code??fallback);
 return value.data as T;
}

/** A completion records the WHOLE immutable roster in one SQL transaction.
 * No unmarked learner is silently treated as present, and a completed
 * lesson never implies material mastery or homework completion.
 */
export function LessonCompletionPanel({workplaceId=null,pinned,guidedStart=false}:{workplaceId?:string|null;pinned?:Pin;guidedStart?:boolean}={}){
 const t=useTranslations("lessonCompletion"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const statusName=(status:string)=>status==="scheduled"?t("scheduled"):status==="completed"?t("completed"):status==="cancelled"?t("cancelled"):status;
 const [sessions,setSessions]=useState<Session[]>([]);
 const [sessionId,setSessionId]=useState(pinned?.sessionId??"");
 const [roster,setRoster]=useState<Roster|null>(null);
 const [guideIndex,setGuideIndex]=useState<number|null>(guidedStart?0:null);
 const guideHeading=useRef<HTMLHeadingElement>(null),reviewHeading=useRef<HTMLParagraphElement>(null);
 const guiding=guideIndex!==null&&roster!==null&&guideIndex<roster.participants.length;
 function guideTo(index:number|null){
  setGuideIndex(index);clearApproval();
  requestAnimationFrame(()=>{if(index!==null&&roster&&index<roster.participants.length)guideHeading.current?.focus({preventScroll:true});else reviewHeading.current?.focus({preventScroll:true});});
 }
 const [decisions,setDecisions]=useState<Record<string,Decision>>({});
 const [lessonNote,setLessonNote]=useState("");
 const [instructorOutcome,setInstructorOutcome]=useState<InstructorServiceChoice>("keep");
 const [instructorNote,setInstructorNote]=useState("");
 const requestReview=useRef<{signature:string;key:string}|null>(null);
 function requestKey(payload:unknown){
  const signature=JSON.stringify(payload);
  if(requestReview.current?.signature!==signature)requestReview.current={signature,key:crypto.randomUUID()};
  return requestReview.current.key;
 }
 const [confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [withMaterial,setWithMaterial]=useState(false);
 const [materialQuery,setMaterialQuery]=useState("");
 const [materialChoices,setMaterialChoices]=useState<{materials:MaterialOption[];total:number}|null>(null);
 const [materialId,setMaterialId]=useState("");
 const [taught,setTaught]=useState<string[]>([]);
 const [review,setReview]=useState<CombinedReview|null>(null);
 const [combinedKey,setCombinedKey]=useState<string|null>(null);
 const getDrafts=useLessonDrafts((pinned?"exact:":"general:")+(pinned?.workplaceId??workplaceId??"all"));
 const [dirty,setDirty]=useState(false);
 const [draftNotice,setDraftNotice]=useState("");
 // Keep uncommitted edits in the owner-scoped layout, not persistent storage.
 // Never store a reviewed payload, replay key or confirmation.
 useEffect(()=>{
  if(!dirty||busy||!roster||roster.sessionId!==sessionId)return;
  getDrafts().set(sessionId,{revision:revisionOf(roster,decisions),decisions,lessonNote,instructor:{outcome:instructorOutcome,note:instructorNote},
   ...(pinned?{material:{enabled:withMaterial,query:materialQuery,choices:materialChoices,id:materialId,taught}}:{})});
 },[dirty,busy,roster,sessionId,decisions,lessonNote,instructorOutcome,instructorNote,pinned,withMaterial,materialQuery,materialChoices,materialId,taught,getDrafts]);
 const clearApproval=useCallback(()=>{setConfirmed(false);setReview(null);setCombinedKey(null);},[]);

 // A slow roster read must never replace the learner decisions for a newer
 // selected session. The transaction also verifies all revisions in SQL.
 const rosterLoad=useRef(0);

 const readExact=useCallback(async(id:string)=>{
  if(!pinned||id!==pinned.sessionId)throw new ExactReviewError(t("exactUnavailable"));
  const res=await fetch("/api/coaching/sessions/"+encodeURIComponent(id)+"/roster?dailyWorkplaceId="+
    encodeURIComponent(pinned.workplaceId??"all"),{cache:"no-store"});
  const value=await res.json() as Roster & {attendance:Register[];code?:string};
  if(!res.ok){
    switch(value.code){
      case "STALE_WORKPLACE_CONTEXT":throw new ExactReviewError(t("exactWorkplaceChanged"));
      case "LESSON_NOT_ENDED":throw new ExactReviewError(t("exactNotEnded"));
      case "LESSON_CANCELLATION_REVIEW_REQUIRED":throw new ExactReviewError(t("exactCancellationReview"));
      case "LESSON_ROSTER_UNAVAILABLE":throw new ExactReviewError(t("exactRosterUnavailable"));
      default:throw new ExactReviewError(t("exactUnavailable"));
    }
  }
  if(value.sessionId!==id)throw new ExactReviewError(t("exactUnavailable"));
  return value;
 },[pinned,t]);

 const refresh=useCallback(async(id:string)=>{
  const generation=++rosterLoad.current;
  clearApproval();
  if(!id){setRoster(null);setDecisions({});return;}
  let details:Roster,register:Register[];
  try{
   if(pinned){
    details=await readExact(id);
    register=(details as Roster & {attendance:Register[]}).attendance;
   }else [details,register]=await Promise.all([
    fetch("/api/coaching/sessions/"+encodeURIComponent(id)+"/roster",{cache:"no-store"}).then(async response=>{
     if(!response.ok)throw new Error(t("rosterReadFailed"));
     return response.json() as Promise<Roster>;
    }),
    api<Register[]>("attendance.list",{sessionId:id},t("loadFailed")),
   ]);
  }catch(e){
   // A superseded request must never blank a newer selected lesson.
   if(generation===rosterLoad.current){
    setRoster(null);setError(e instanceof ExactReviewError?e.message:toUserError(e, t("rosterLoadFailed")));
   }
   return;
  }
  if(generation!==rosterLoad.current)return;
  setError("");
  const current=new Map(register.map(x=>[x.student_id,x]));
  setRoster(details);
  setGuideIndex(old=>old===null?null:0);
  const savedDecisions=Object.fromEntries(details.participants.map(p=>{
    const r=current.get(p.studentId);
    return [p.studentId,{
     studentId:p.studentId,
     status:(r?.status==="present"||r?.status==="absent"||
      r?.status==="late"||r?.status==="excused"?r.status:"") as Decision["status"],
     note:r?.note??"",
     expectedUpdatedAt:r?.updated_at??null,
    }];
  }));
  const drafts=getDrafts(),draft=drafts.get(id);
  const valid=draft&&draft.revision===revisionOf(details,savedDecisions);
  if(valid){
   setDecisions(draft.decisions);setLessonNote(draft.lessonNote);setInstructorOutcome(draft.instructor?.outcome??"keep");setInstructorNote(draft.instructor?.note??"");setDirty(true);setDraftNotice(t("draftRestored"));
   setWithMaterial(draft.material?.enabled??false);setMaterialQuery(draft.material?.query??"");
   setMaterialChoices(draft.material?.choices??null);setMaterialId(draft.material?.id??"");setTaught(draft.material?.taught??[]);
  }else{
   if(draft)drafts.delete(id);
   setDecisions(savedDecisions);setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");setDirty(false);setDraftNotice(draft?t("draftChanged"):"");
   setWithMaterial(false);setMaterialQuery("");setMaterialChoices(null);setMaterialId("");setTaught([]);
  }
  setConfirmed(false);
 },[pinned,readExact,t,toUserError,clearApproval,getDrafts]);
 const refreshSessions=useCallback(async()=>{
  const items=await api<Session[]>("sessions.list",{workplaceId},t("loadFailed"));
  setSessions(items);
  setSessionId(old=>old&&items.some(s=>s.id===old)?old:items[0]?.id??"");
 },[t,workplaceId]);
 useEffect(()=>{
  if(!pinned)void refreshSessions().catch(e=>setError(String(e)));
 },[pinned,refreshSessions]);
 useEffect(()=>{
  void refresh(sessionId);
 },[sessionId,refresh]);

 function switchLesson(id:string){
  if(id===sessionId||busy)return;
  if(roster&&dirty&&roster.sessionId===sessionId){
   getDrafts().set(sessionId,{revision:revisionOf(roster,decisions),decisions,lessonNote,instructor:{outcome:instructorOutcome,note:instructorNote}});
  }
  rosterLoad.current++;setGuideIndex(guidedStart?0:null);setRoster(null);setDecisions({});setSessionId(id);
  setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");setDirty(false);setDraftNotice("");clearApproval();setNotice("");setError("");
 }

 function change(studentId:string,patch:Partial<Decision>){
  setDirty(true);
  setDecisions(old=>({...old,[studentId]:{...old[studentId],...patch}}));
  if(patch.status==="absent"||patch.status==="excused"||patch.status==="")
   setTaught(old=>old.filter(id=>id!==studentId));
  clearApproval();
 }

 async function searchMaterial(){
  if(busy)return;
  setBusy(true);setError("");setMaterialChoices(null);setMaterialId("");clearApproval();
  try{
   const query=new URLSearchParams({limit:"16",...(materialQuery.trim()?{query:materialQuery.trim()}:{})});
   const response=await fetch("/api/training/materials?"+query,{cache:"no-store"});
   if(!response.ok)throw new Error("MATERIAL_SEARCH");
   const data=await response.json() as {materials:MaterialOption[];total:number};
   setMaterialChoices({materials:data.materials.map(({id,title})=>({id,title})),total:data.total});
  }catch{setError(t("combinedMaterialLoadFailed"));}finally{setBusy(false);}
 }

 async function reviewCombined(){
  if(!pinned||!withMaterial||!roster||busy||!materialId||!taught.length)return;
  const attendance=roster.participants.map(p=>decisions[p.studentId]);
  if(attendance.some(d=>!d?.status)){setError(t("attendanceRequired"));return;}
  setBusy(true);setError("");clearApproval();
  try{
   const result=await combinedRequest<CombinedReview>("preview",{
    sessionId:roster.sessionId,dailyWorkplaceId:pinned.workplaceId,expectedUpdatedAt:roster.updatedAt,
    materialId,taughtStudentIds:taught,attendance,...(lessonNote.trim()?{lessonNote}:{}),
    instructorObservation:instructorOutcome==="keep"?{}:{instructorOutcome,instructorOutcomeNote:instructorOutcome==="unknown"?"":instructorNote},
   });
   setReview(result);setCombinedKey(crypto.randomUUID());
  }catch(e){
   setError(e instanceof CombinedResponseError&&e.status===409?t("combinedChanged"):t("combinedPreviewFailed"));
  }finally{setBusy(false);}
 }

 async function saveCombined(){
  if(!withMaterial||!review||!combinedKey||!confirmed||busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   await combinedRequest("commit",{...review.proposed,requestId:combinedKey,confirmed:true});
   setNotice(t("combinedSaved"));setRoster(null);setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");setTaught([]);setDirty(false);getDrafts().delete(roster?.sessionId??"");clearApproval();
  }catch(e){
   // Unknown connection/result keeps the identical reviewed payload and key
   // for replay. A typed refusal requires a separate review.
   if(e instanceof CombinedResponseError&&[400,401,404,409].includes(e.status)){
    clearApproval();
    setError(t("combinedChanged"));
   }else setError(t("combinedRetrySame"));
  }finally{setBusy(false);}
 }

 async function commit(complete:boolean){
  if(!roster||roster.sessionId!==sessionId||busy||!confirmed)return;
  if(roster.participants.some(p=>!decisions[p.studentId]?.status)){
   setError(t("attendanceRequired"));return;
  }
  setBusy(true);setError("");setNotice("");
  try{
   const attendance=roster.participants.map(p=>{
    const d=decisions[p.studentId];
    return {studentId:p.studentId,status:d.status,note:d.note,
      expectedUpdatedAt:d.expectedUpdatedAt};
   });
   if(pinned){
    const current=await readExact(roster.sessionId);
    if(current.updatedAt!==roster.updatedAt||current.participants.length!==attendance.length||
       current.attendance.some(row=>!attendance.some(d=>d.studentId===row.student_id&&d.expectedUpdatedAt===row.updated_at))){
     setRoster(null);setConfirmed(false);
     setError(t("exactChanged"));return;
    }
   }
   if(complete){
    const payload={sessionId:roster.sessionId,expectedUpdatedAt:roster.updatedAt,attendance,
     ...(lessonNote.trim()?{lessonNote}:{}),
     ...(instructorOutcome==="keep"?{}:{observations:{instructorOutcome,instructorOutcomeNote:instructorOutcome==="unknown"?"":instructorNote}}),
     confirmed:true};
    await api("sessions.complete",{...payload,idempotencyKey:requestKey(payload)},t("completionFailed"));
    requestReview.current=null;
    setSessions(old=>old.map(x=>x.id===roster.sessionId?{...x,status:"completed"}:x));
   }else{
    await api("attendance.bulkRecord",{
     sessionId:roster.sessionId,expectedUpdatedAt:roster.updatedAt,idempotencyKey:crypto.randomUUID(),attendance,confirmed:true,
    },t("attendanceFailed"));
   }
   setNotice(complete?t("committed"):t("attendanceSaved"));
   setConfirmed(false);
   getDrafts().delete(roster.sessionId);setDirty(false);setDraftNotice("");
   if(complete){setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");}
   if(pinned&&complete)setRoster(null);
   else {await refresh(roster.sessionId);if(!complete&&(lessonNote.trim()||instructorOutcome!=="keep")){setLessonNote(lessonNote);setInstructorOutcome(instructorOutcome);setInstructorNote(instructorNote);setDirty(true);}}
  }catch(e){if(pinned){setRoster(null);setConfirmed(false);}
   setError(e instanceof ExactReviewError?e.message:toUserError(e, t("attendanceFailed")));}
  finally{setBusy(false);}
 }

 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(guiding)return;
  if(withMaterial)await saveCombined();
  else await commit(true);
 }

 return <section aria-label={t("aria")} className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-5 text-[15px] leading-relaxed">
  <header>
   <h2 className="text-lg font-semibold">{t("title")}</h2>
   <p className="text-sm text-muted">{t("description")}</p>
  </header>
  {error&&<p role="alert" className="text-error">{error}</p>}
  {notice&&<p role="status" className="text-success">{notice}</p>}
  {draftNotice&&<p role="status" className="text-muted">{draftNotice}</p>}
  <p className="text-sm text-muted">{t("draftLocal")}</p>
  {!pinned&&<ArkButton type="button" disabled={busy} className="text-sm underline"
   onClick={()=>void refreshSessions().catch(e=>setError(String(e)))}>
   {t("refresh")}
  </ArkButton>}
  <ArkButton type="button" disabled={!sessionId||busy} className="text-sm underline"
   onClick={()=>void refresh(sessionId)}>
   {t("reloadRoster")}
  </ArkButton>
  {pinned? <p>{t("exactMode")}{roster&&<>{" "}<bdi dir="auto">{roster.title}</bdi></>}</p>: <label className="block">{t("lesson")}
   <ArkSelect className={select} aria-label={t("lessonToComplete")} value={sessionId}
     disabled={busy} onChange={e=>switchLesson(e.target.value)}>
    {!sessions.length&&<option value="">{t("noSessions")}</option>}
    {sessions.map(s=><option value={s.id} key={s.id}>
     {s.title} · {formatLocalizedInstantDate(s.starts_at,locale,s.sessionTimeZone)} · {statusName(s.status)}
    </option>)}
   </ArkSelect>
  </label>}
  {roster&&<form onSubmit={submit} data-session-id={roster.sessionId} className="space-y-3">
   <p ref={reviewHeading} tabIndex={-1} className="text-sm font-medium">{t("frozenRoster",{count:roster.participants.length,status:statusName(roster.status)})}</p>
   {roster.participants.length>0&&<div className="flex flex-wrap items-center justify-between gap-2">
    <ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>guideTo(guiding?null:0)}>{t(guiding?"allLearners":"guidedRecording")}</ArkButton>
    {guiding&&<span className="text-sm tabular-nums" role="status">{t("guidedProgress",{current:guideIndex!+1,total:roster.participants.length})}</span>}
   </div>}
   {roster.participants.filter((_,index)=>!guiding||index===guideIndex).map(person=>{
    const decision=decisions[person.studentId];
    return <div key={person.studentId} data-roster-student-id={person.studentId} className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-border bg-background p-4 sm:grid-cols-2">
     {guiding?<div className="space-y-3">
      <h3 ref={guideHeading} tabIndex={-1} className="text-xl font-semibold"><bdi dir="auto">{person.name}</bdi></h3>
      <div role="group" aria-label={t("attendanceFor",{name:person.name})} className="ccp-guided-attendance">
       {statuses.map(key=><ArkButton key={key} type="button" disabled={busy} aria-pressed={decision?.status===key} data-attendance-choice={key}
        className="ccp-guided-choice" onClick={()=>change(person.studentId,{status:key})}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/><path d={key==="present"?"m7 12 3 3 7-7":key==="late"?"M12 7v5l3 2":key==="absent"?"m9 9 6 6m0-6-6 6":"M8 12h8"}/></svg>
        <span>{t(key)}</span>
       </ArkButton>)}
      </div>
     </div>:<label><bdi dir="auto">{person.name}</bdi>: {t("attendance")}
      <ArkSelect className={select} aria-label={t("attendanceFor",{name:person.name})} data-student-id={person.studentId}
       disabled={Boolean(pinned)&&busy} value={decision?.status??""} required onChange={e=>change(person.studentId,{
         status:e.target.value as Decision["status"],
       })}>
       <option value="">{t("chooseAttendance")}</option>
       {statuses.map(key=><option key={key} value={key}>{t(key)}</option>)}
      </ArkSelect>
     </label>}
     <label>{t("attendanceNote")}
      <ArkInput className={select} maxLength={5000} disabled={Boolean(pinned)&&busy} value={decision?.note??""}
       onChange={e=>change(person.studentId,{note:e.target.value})}/>
     </label>
    </div>;
   })}
   {guiding&&<div className="flex justify-between gap-3">
    <ArkButton type="button" className="ccp-guided-nav" aria-label={t("previousLearner")} title={t("previousLearner")} disabled={busy||guideIndex===0} onClick={()=>guideTo(Math.max(0,guideIndex!-1))}>
     <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2"><path d="M19 12H5m7-7-7 7 7 7"/></svg></ArkButton>
    <ArkButton type="button" className="ccp-guided-nav" aria-label={t(guideIndex===roster.participants.length-1?"reviewRecording":"nextLearner")} title={t(guideIndex===roster.participants.length-1?"reviewRecording":"nextLearner")} disabled={busy||!decisions[roster.participants[guideIndex!].studentId]?.status} onClick={()=>guideTo(guideIndex!+1)}>
     <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2"><path d="M5 12h14m-7-7 7 7-7 7"/></svg></ArkButton>
   </div>}
   {!guiding&&<>
   <label className="block">{t("sharedNote")}
    <ArkTextarea className={select} maxLength={10000} rows={4} disabled={Boolean(pinned)&&busy} value={lessonNote}
     onChange={e=>{setLessonNote(e.target.value);setDirty(true);clearApproval();}}/>
   </label>
   {<fieldset className="rounded-lg border border-border p-3 space-y-2" disabled={busy}>
    <legend className="font-medium">{t("instructorService")}</legend>
    <p className="text-sm text-muted">{t("instructorServiceHelp")}</p>
    <label className="block">{t("instructorService")}
     <ArkSelect className={select} aria-label={t("instructorService")} value={instructorOutcome} onChange={e=>{setInstructorOutcome(e.target.value as InstructorServiceChoice);setDirty(true);clearApproval();}}>
      {(["keep","unknown","worked","available","not_performed"] as const).map(outcome=><option key={outcome} value={outcome}>{t(`instructor_${outcome}` as const)}</option>)}
     </ArkSelect>
    </label>
    {instructorOutcome!=="keep"&&instructorOutcome!=="unknown"&&<label className="block">{t("instructorEvidence")}
     <ArkTextarea className={select} rows={2} maxLength={1000} value={instructorNote} onChange={e=>{setInstructorNote(e.target.value);setDirty(true);clearApproval();}}/>
    </label>}
   </fieldset>}
   {pinned&&<fieldset className="rounded-lg border border-border p-3 space-y-3" disabled={busy}>
    <legend className="font-medium">{t("combinedHeading")}</legend>
    <label className="flex gap-2 items-center">
     <ArkInput type="checkbox" checked={withMaterial} onChange={e=>{setDirty(true);setWithMaterial(e.target.checked);clearApproval();}}/>
     {t("combinedUseMaterial")}
    </label>
    {withMaterial&&<>
     <p className="text-sm text-muted">{t("combinedContentAttestation")}</p>
     <label className="block">{t("combinedSearchLabel")}
      <ArkInput className={select} maxLength={120} value={materialQuery}
       onChange={e=>{setDirty(true);setMaterialQuery(e.target.value);}}
       onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void searchMaterial();}}}/>
     </label>
     <ArkButton type="button" className="underline" onClick={()=>void searchMaterial()}>{t("combinedSearch")}</ArkButton>
     {materialChoices&&<>
      {!materialChoices.materials.length?<p role="status">{t("combinedNoMaterial")}</p>:
       <label className="block">{t("combinedMaterial")}
        <ArkSelect className={select} value={materialId} onChange={e=>{setDirty(true);setMaterialId(e.target.value);clearApproval();}}>
         <option value="">{t("combinedChooseMaterial")}</option>
         {materialChoices.materials.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}
        </ArkSelect>
       </label>}
      {materialChoices.total>materialChoices.materials.length&&<p>{t("combinedRefine")}</p>}
     </>}
     <fieldset className="space-y-2">
      <legend>{t("combinedTaughtLearners")}</legend>
      {roster.participants.map(p=><label className="flex gap-2 items-center" key={p.studentId}>
       <ArkInput type="checkbox" checked={taught.includes(p.studentId)}
        disabled={!["present","late"].includes(decisions[p.studentId]?.status??"")}
        onChange={e=>{setDirty(true);setTaught(old=>e.target.checked?[...old,p.studentId]:old.filter(id=>id!==p.studentId));clearApproval();}}/>
       <bdi dir="auto">{p.name}</bdi>
      </label>)}
     </fieldset>
     <ArkButton type="button" className="underline" disabled={!materialId||!taught.length||
       roster.participants.some(p=>!decisions[p.studentId]?.status)} onClick={()=>void reviewCombined()}>
      {t("combinedReview")}
     </ArkButton>
     {review&&<div role="status" className="rounded border border-border p-3">
      <p>{t("combinedReviewReady",{date:review.proposed.occurredOn,count:review.proposed.taughtStudentIds.length})}
       {" "}<bdi dir="auto">{review.material.title}</bdi> · {t("combinedContentRevision",{revision:review.proposed.contentRevision})}</p>
     </div>}
    </>}
   </fieldset>}
   <label className="flex gap-2 items-center">
    <ArkInput type="checkbox" disabled={Boolean(pinned)&&busy||(withMaterial&&!review)} checked={confirmed}
     onChange={e=>setConfirmed(e.target.checked)}/>
    {t(withMaterial?"combinedApproval":"approval")}
   </label>
   <ArkButton type="submit" disabled={busy||!confirmed||withMaterial&&!review||roster.sessionId!==sessionId||!roster.participants.length||
      roster.participants.some(p=>!decisions[p.studentId]?.status)}
    className="rounded-lg bg-primary px-4 py-2 text-white font-semibold disabled:opacity-50">
     {busy?t("recording"):t(withMaterial?"combinedComplete":"complete")}
   </ArkButton>
   {!pinned&&<ArkButton type="button" disabled={busy||!confirmed||roster.sessionId!==sessionId||
      roster.participants.some(p=>!decisions[p.studentId]?.status)}
    onClick={()=>void commit(false)}
    className="rounded-lg border border-border px-4 py-2 font-semibold disabled:opacity-50">
     {t("saveAttendance")}
   </ArkButton>}
   </>}
  </form>}
 </section>;
}
