"use client";

import Link from "next/link";
import {LibraryIcon} from "./LibraryIcon";
import "./lesson-recording.css";
import {matchesLessonReview} from "@/lib/lesson-review";
import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {formatLocalizedInstantDate} from "@/i18n/date-time";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import {recordingDraftPayloadSchema,recordingDraftSnapshotSchema,recordingDraftReceiptSchema,type RecordingDraftSnapshot} from "@/lib/lesson-recording-draft-contract";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {useLessonDrafts,type LessonDecision as Decision,type InstructorServiceChoice,type RecordingMaterial} from "./LessonDraftProvider";
import {useLocale,useTranslations} from "next-intl";
import type {MultiMaterialCommitInput} from "@/lib/server/lesson-multiple-materials-contract";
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
type MultiReview={materials:{id:string;title:string;contentRevision:string}[];proposed:Omit<MultiMaterialCommitInput,"requestId"|"confirmed">};
type CombinedReview={material:MaterialOption;proposed:Omit<DailyCombinedCommitInput,"requestId"|"confirmed">};
async function combinedRequest<T>(action:"preview"|"commit"|"previewMaterials"|"commitMaterials",payload:object):Promise<T>{
 const result=await fetch(action==="previewMaterials"||action==="commitMaterials"?"/api/coaching/lesson-completion/materials":"/api/coaching/lesson-completion",{method:"POST",cache:"no-store",
  headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});
 const body=await result.json();
 if(!result.ok)throw new CombinedResponseError(result.status,typeof body?.code==="string"?body.code:"DATABASE_ERROR");
 return body as T;
}
async function durableRequest(action:"read"|"save"|"discard",input:object){
 const response=await fetch("/api/coaching/lesson-recording-draft",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input})});
 const body=await response.json();if(!response.ok)throw new CombinedResponseError(response.status,body?.code??"DRAFT_UNAVAILABLE");
 return body;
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
export function LessonCompletionPanel({workplaceId=null,pinned,guidedStart=false,durableDrafts=false}:{workplaceId?:string|null;pinned?:Pin;guidedStart?:boolean;durableDrafts?:boolean}={}){
 const nav=useTranslations("nav"),t=useTranslations("lessonCompletion"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const [showHelp,setShowHelp]=useState(false);
 const statusName=(status:string)=>status==="scheduled"?t("scheduled"):status==="completed"?t("completed"):status==="cancelled"?t("cancelled"):status;
 const [sessions,setSessions]=useState<Session[]>([]);
 const [sessionId,setSessionId]=useState(pinned?.sessionId??"");
 const [roster,setRoster]=useState<Roster|null>(null);
 const [guideIndex,setGuideIndex]=useState<number|null>(guidedStart?0:null);
 const list=useRef<HTMLDivElement>(null);
 const guideHeading=useRef<HTMLHeadingElement>(null),reviewHeading=useRef<HTMLParagraphElement>(null);
 const guiding=guideIndex!==null&&roster!==null&&guideIndex<roster.participants.length;
 function guideTo(index:number|null){
  setGuideIndex(index);if(durableDrafts)setDirty(true);clearApproval();
  requestAnimationFrame(()=>{
   if(index!==null&&roster&&index<roster.participants.length){
    list.current?.children[index]?.scrollIntoView({block:"nearest",inline:"nearest"});
    guideHeading.current?.focus();
   }else reviewHeading.current?.focus();
  });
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
 const [multiMaterials,setMultiMaterials]=useState<RecordingMaterial[]>([]);
 const [multiReview,setMultiReview]=useState<MultiReview|null>(null);
 const hasReview=durableDrafts?!!multiReview:!!review;
 const [combinedKey,setCombinedKey]=useState<string|null>(null);
 const getDrafts=useLessonDrafts((pinned?"exact:":"general:")+(pinned?.workplaceId??workplaceId??"all"));
 const [dirty,setDirty]=useState(false);
 const [draftNotice,setDraftNotice]=useState("");
 const [durableSnapshot,setDurableSnapshot]=useState<RecordingDraftSnapshot|null>(null);
 const [durableResumed,setDurableResumed]=useState(false);
 const durableKey=useRef<{signature:string;key:string}|null>(null);
 // Keep uncommitted edits in the owner-scoped layout, not persistent storage.
 // Never store a reviewed payload, replay key or confirmation.
 useEffect(()=>{
  if(!dirty||busy||!roster||roster.sessionId!==sessionId)return;
  getDrafts().set(sessionId,{revision:revisionOf(roster,decisions),decisions,lessonNote,instructor:{outcome:instructorOutcome,note:instructorNote},
   ...(pinned?{material:{enabled:withMaterial,query:materialQuery,choices:materialChoices,id:materialId,taught},multiMaterials,guideIndex}:{})});
 },[dirty,busy,roster,sessionId,decisions,lessonNote,instructorOutcome,instructorNote,pinned,withMaterial,materialQuery,materialChoices,materialId,taught,multiMaterials,guideIndex,getDrafts]);
 const clearApproval=useCallback(()=>{setConfirmed(false);setReview(null);setMultiReview(null);setCombinedKey(null);},[]);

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
  clearApproval();setDurableSnapshot(null);setDurableResumed(false);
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
   setMaterialChoices(draft.material?.choices??null);setMaterialId(draft.material?.id??"");setTaught(draft.material?.taught??[]);setMultiMaterials(draft.multiMaterials??[]);if(draft.guideIndex!==undefined)setGuideIndex(draft.guideIndex);
  }else{
   if(draft)drafts.delete(id);
   setDecisions(savedDecisions);setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");setDirty(false);setDraftNotice(draft?t("draftChanged"):"");
   setWithMaterial(false);setMaterialQuery("");setMaterialChoices(null);setMaterialId("");setTaught([]);setMultiMaterials([]);
  }
  setConfirmed(false);
  if(durableDrafts&&details.status==="scheduled"){
   try{
    const snapshot=recordingDraftSnapshotSchema.parse(await durableRequest("read",{sessionId:id,confirmedPrivate:true}));
    if(generation===rosterLoad.current)setDurableSnapshot(snapshot);
   }catch{if(generation===rosterLoad.current)setDraftNotice(t("durableFailed"));}
  }
 },[pinned,readExact,t,toUserError,clearApproval,getDrafts,durableDrafts]);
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
  if(patch.status==="absent"||patch.status==="excused"||patch.status===""){
   setTaught(old=>old.filter(id=>id!==studentId));
   setMultiMaterials(old=>old.map(m=>({...m,learners:m.learners.filter(l=>l.studentId!==studentId)})));
  }
  clearApproval();
 }

 async function refreshSavedDraft(){
  if(!durableDrafts||!roster||busy)return;
  setBusy(true);setDraftNotice("");setError("");
  try{
   const snapshot=recordingDraftSnapshotSchema.parse(await durableRequest("read",{sessionId:roster.sessionId,confirmedPrivate:true}));
   setDurableSnapshot(snapshot);setDurableResumed(false);durableKey.current=null;
  }catch{setError(t("durableFailed"));}finally{setBusy(false);}
 }
 function updateMultiLearner(materialId:string,studentId:string,note:string|null){
  setMultiMaterials(old=>old.map(m=>m.materialId===materialId?{...m,learners:note===null?m.learners.filter(l=>l.studentId!==studentId):m.learners.some(l=>l.studentId===studentId)?m.learners.map(l=>l.studentId===studentId?{studentId,note}:l):[...m.learners,{studentId,note}]}:m));
  setDirty(true);clearApproval();
 }
 function resumeSavedDraft(){
  const snapshot=durableSnapshot,p=snapshot?.privatePayload;
  if(!roster||busy||snapshot?.state!=="ready"||!p)return;
  const next=Object.fromEntries(p.attendance.map(x=>[x.studentId,x]));
  if(snapshot.sessionId!==roster.sessionId||snapshot.currentSessionUpdatedAt!==roster.updatedAt||revisionOf(roster,next)!==revisionOf(roster,decisions)){
   setDraftNotice(t("durableStale"));return;
  }
  clearApproval();setDecisions(next);setLessonNote(p.lessonNote);setInstructorOutcome(p.instructor.outcome);setInstructorNote(p.instructor.note);
  setWithMaterial(p.materials.length>0);setMaterialId("");setTaught([]);setMaterialQuery("");setMaterialChoices(null);
  setMultiMaterials(p.materials.map(m=>({...m,title:snapshot.materialTitles.find(t=>t.id===m.materialId)?.title??m.materialId})));
  setGuideIndex(p.guideIndex);setDurableResumed(true);getDrafts().delete(roster.sessionId);setDirty(false);setDraftNotice(t("durableResumed"));
 }
 async function persistSavedDraft(discard=false){
  if(!durableDrafts||!roster||!durableSnapshot||busy||durableSnapshot.sessionId!==roster.sessionId)return;
  if(!discard&&durableSnapshot.state!=="empty"&&!durableResumed)return;
  const payload=discard?null:recordingDraftPayloadSchema.safeParse({
   attendance:roster.participants.map(p=>decisions[p.studentId]),lessonNote,instructor:{outcome:instructorOutcome,note:instructorNote},
   materials:multiMaterials.map(({materialId,learners})=>({materialId,learners})),guideIndex,
  });
  if(payload&&!payload.success){setError(t("durableFailed"));return;}
  const input={sessionId:roster.sessionId,expectedRevision:durableSnapshot.revision,confirmed:true,
   ...(payload?.success?{sourceUpdatedAt:roster.updatedAt,privatePayload:payload.data}:{})};
  const signature=JSON.stringify(input);
  if(durableKey.current?.signature!==signature)durableKey.current={signature,key:crypto.randomUUID()};
  setBusy(true);setError("");setDraftNotice("");clearApproval();
  try{
   const receipt=recordingDraftReceiptSchema.parse(await durableRequest(discard?"discard":"save",{...input,requestId:durableKey.current.key}));
   const snapshot=recordingDraftSnapshotSchema.parse(await durableRequest("read",{sessionId:roster.sessionId,confirmedPrivate:true}));
   setDurableSnapshot(snapshot);setDurableResumed(!discard&&snapshot.state==="ready"&&snapshot.revision===receipt.revision);durableKey.current=null;
   if(!discard&&snapshot.state==="ready"&&snapshot.revision===receipt.revision){
    getDrafts().delete(roster.sessionId);setDirty(false);setDraftNotice(t("durableSaved"));
   }else if(discard)setDraftNotice(t("durableDiscarded"));
   else setDraftNotice(t("durableStale"));
  }catch(e){setError(t(e instanceof CombinedResponseError&&e.status===409?"durableConflict":"durableFailed"))}
  finally{setBusy(false);}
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
  if(!pinned||!withMaterial||!roster||busy||(durableDrafts?(!multiMaterials.length||multiMaterials.some(m=>!m.learners.length)):(!materialId||!taught.length)))return;
  const attendance=roster.participants.map(p=>decisions[p.studentId]);
  if(attendance.some(d=>!d?.status)){setError(t("attendanceRequired"));return;}
  setBusy(true);setError("");clearApproval();
  try{
   const common={sessionId:roster.sessionId,dailyWorkplaceId:pinned.workplaceId,expectedUpdatedAt:roster.updatedAt,attendance,
    ...(lessonNote.trim()?{lessonNote}:{}),
    instructorObservation:instructorOutcome==="keep"?{}:{instructorOutcome,instructorOutcomeNote:instructorOutcome==="unknown"?"":instructorNote}};
   if(durableDrafts){
    const result=await combinedRequest<MultiReview>("previewMaterials",{...common,materials:multiMaterials.map(({materialId,learners})=>({materialId,learners}))});
    setMultiReview(result);
   }else{
    const result=await combinedRequest<CombinedReview>("preview",{...common,materialId,taughtStudentIds:taught});
    setReview(result);
   }
   setCombinedKey(crypto.randomUUID());
  }catch(e){
   setError(e instanceof CombinedResponseError&&e.status===409?t("combinedChanged"):t("combinedPreviewFailed"));
  }finally{setBusy(false);}
 }

 async function saveCombined(){
  if(!withMaterial||!hasReview||!combinedKey||!confirmed||busy)return;
  setBusy(true);setError("");setNotice("");
  try{
   if(durableDrafts&&multiReview)await combinedRequest("commitMaterials",{...multiReview.proposed,requestId:combinedKey,confirmed:true});
   else if(review)await combinedRequest("commit",{...review.proposed,requestId:combinedKey,confirmed:true});
   else return;
   setNotice(t("combinedSaved"));setRoster(null);setLessonNote("");setInstructorOutcome("keep");setInstructorNote("");setTaught([]);setMultiMaterials([]);setDirty(false);getDrafts().delete(roster?.sessionId??"");clearApproval();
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
    if(!matchesLessonReview(current,roster,attendance)){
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
    const payload={sessionId:roster.sessionId,expectedUpdatedAt:roster.updatedAt,attendance,confirmed:true};
    await api("attendance.bulkRecord",{...payload,idempotencyKey:requestKey(["attendance.bulkRecord",payload])},t("attendanceFailed"));
    requestReview.current=null;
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

 const titleClass=pinned?"lr-title":"sr-only";
 return <section aria-label={t("aria")} className="lr">
  <header className="lr-tools">
   {pinned&&<Link className="lr-back" href="/coaching" aria-label={nav("lessons")} title={nav("lessons")}><LibraryIcon name="previous"/></Link>}
   <h2 className={titleClass}>{pinned&&roster?<bdi dir="auto">{roster.title}</bdi>:t("title")}</h2>
  {pinned? showHelp&&roster&&<p>{t("exactMode")} <bdi dir="auto">{roster.title}</bdi></p>: <label className="lr-picker"><span className="sr-only">{t("lesson")}</span>
   <ArkSelect className={select} aria-label={t("lessonToComplete")} value={sessionId}
     disabled={busy} onChange={e=>switchLesson(e.target.value)}>
    {!sessions.length&&<option value="">{t("noSessions")}</option>}
    {sessions.map(s=><option value={s.id} key={s.id}>
     {s.title} · {formatLocalizedInstantDate(s.starts_at,locale,s.sessionTimeZone)} · {statusName(s.status)}
    </option>)}
   </ArkSelect>
  </label>}
   {!pinned&&<ArkButton type="button" disabled={busy} className="ccp-student-symbol-button" aria-label={t("refresh")} title={t("refresh")}
    onClick={()=>void refreshSessions().catch(e=>setError(String(e)))}><LibraryIcon name="lesson"/></ArkButton>}
   <ArkButton type="button" className="ccp-student-symbol-button" aria-label={t("recordingHelp")}
    title={t("recordingHelp")} aria-expanded={showHelp} onClick={()=>setShowHelp(value=>!value)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round">
     <circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>
    </svg>
   </ArkButton>
   <ArkButton type="button" className="ccp-student-symbol-button" disabled={!sessionId||busy}
    aria-label={t("reloadRoster")} title={t("reloadRoster")} onClick={()=>void refresh(sessionId)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
     <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>
    </svg>
   </ArkButton>
  </header>
  {showHelp&&<p className="text-sm text-muted">{t("description")}</p>}
  {error&&<p role="alert" className="text-error">{error}</p>}
  {notice&&<p role="status" className="text-success">{notice}</p>}
  {draftNotice&&<p role="status" className="text-muted">{draftNotice}</p>}
  {showHelp&&<p className="text-sm text-muted">{t(durableDrafts?"durableHelp":"draftLocal")}</p>}
  {roster&&<form onSubmit={submit} data-session-id={roster.sessionId} className="lr-form" data-guided={guiding}>
   <p ref={reviewHeading} tabIndex={-1} className="lr-summary">{t("frozenRoster",{count:roster.participants.length,status:statusName(roster.status)})}</p>
   {durableDrafts&&<section aria-label={t("durableTitle")} className="space-y-2 border-b border-border pb-3">
    <div className="flex flex-wrap items-center gap-2">
     <ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>void refreshSavedDraft()}>{t("durableRefresh")}</ArkButton>
     {durableSnapshot?.state==="ready"&&!durableResumed&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={resumeSavedDraft}>{t(dirty?"durableReplace":"durableResume")}</ArkButton>}
     {durableSnapshot&&(durableSnapshot.state==="empty"||durableResumed)&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy||roster.status!=="scheduled"||!roster.participants.length} onClick={()=>void persistSavedDraft()}>{t("durableSave")}</ArkButton>}
     {durableSnapshot&&durableSnapshot.state!=="empty"&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>void persistSavedDraft(true)}>{t("durableDiscard")}</ArkButton>}
    </div>
    {durableSnapshot?.state==="ready"&&!durableResumed&&<p role="status" className="text-sm text-muted">{t("durableAvailable")}</p>}
    {durableSnapshot?.state==="stale"&&<div className="space-y-2">
     <p role="status" className="text-sm text-muted">{t("durableStale")}</p>
     <Disclosure label={t("durableReviewStale")}>
      <p className="whitespace-pre-wrap break-words" dir="auto">{durableSnapshot.privatePayload?.lessonNote}</p>
      {durableSnapshot.privatePayload?.attendance.map(x=><div key={x.studentId} className="text-sm"><bdi>{roster.participants.find(p=>p.studentId===x.studentId)?.name??x.studentId}</bdi>{" · "}{x.status?t(x.status):t("chooseAttendance")}<p dir="auto" className="whitespace-pre-wrap break-words">{x.note}</p></div>)}
      <p className="whitespace-pre-wrap break-words" dir="auto">{durableSnapshot.privatePayload?.instructor.note}</p>
      {durableSnapshot.privatePayload?.materials.map(m=><div key={m.materialId}><bdi>{m.materialId}</bdi>{m.learners.map(l=><p key={l.studentId} dir="auto">{roster.participants.find(p=>p.studentId===l.studentId)?.name??l.studentId}: {l.note}</p>)}</div>)}
     </Disclosure>
    </div>}
   </section>}
   <div className="lr-grid">
   <div className="lr-roster lr-card">
    {roster.participants.length>0&&<div className="lr-mode">
     <LibraryIcon name="people"/>
     <strong dir="ltr" aria-live="polite" aria-atomic="true">{t("guidedProgress",{current:guiding?guideIndex!+1:roster.participants.filter(p=>decisions[p.studentId]?.status).length,total:roster.participants.length})}</strong>
     <ArkButton type="button" disabled={busy} onClick={()=>guideTo(guiding?null:0)}>{t(guiding?"allLearners":"guidedRecording")}</ArkButton>
    </div>}
    {guiding&&<div className="lr-list" ref={list} onKeyDown={e=>{
     if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented)return;
     const items=Array.from(e.currentTarget.querySelectorAll("button"));
     const i=items.indexOf(e.target as HTMLButtonElement);
     if(i<0)return;
     const rtl=e.currentTarget.matches(":dir(rtl)");
     const step=e.key==="ArrowLeft"?(rtl?1:-1):e.key==="ArrowRight"?(rtl?-1:1):e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0;
     const next=e.key==="Home"?0:e.key==="End"?items.length-1:step?i+step:null;
     if(next!==null){e.preventDefault();items[next]?.focus();}
    }}>{roster.participants.map((p,index)=>{
     const status=decisions[p.studentId]?.status;
     return <ArkButton key={p.studentId} type="button" disabled={busy} aria-current={index===guideIndex} onClick={()=>guideTo(index)}>
      <span className="lr-avatar" aria-hidden="true">{Array.from(p.name.trim())[0]}</span><bdi>{p.name}</bdi>
      {status&&<span className="lr-mark" data-status={status}>{t(status)}</span>}
     </ArkButton>;
    })}</div>}
    </div>
    <div className="lr-card lr-active">
   {roster.participants.filter((_,index)=>!guiding||index===guideIndex).map(person=>{
    const decision=decisions[person.studentId];
    return <div key={person.studentId} data-roster-student-id={person.studentId} className="lr-learner">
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
     </div>:<label className="lr-name"><bdi dir="auto">{person.name}</bdi>
      <ArkSelect className={select} aria-label={t("attendanceFor",{name:person.name})} data-student-id={person.studentId}
       disabled={busy} value={decision?.status??""} required onChange={e=>change(person.studentId,{
         status:e.target.value as Decision["status"],
       })}>
       <option value="">{t("chooseAttendance")}</option>
       {statuses.map(key=><option key={key} value={key}>{t(key)}</option>)}
      </ArkSelect>
     </label>}
     <label className="lr-note"><span className="sr-only">{t("attendanceNote")}</span>
      <LibraryIcon name="pencil"/><ArkInput placeholder={t("noteShort")} className={select} maxLength={5000} disabled={busy} value={decision?.note??""}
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
   </div>
   {!guiding&&<div className="lr-details lr-card">
   <label className="block"><strong><LibraryIcon name="pencil"/>{t("sharedShort")}</strong>
    <ArkTextarea aria-label={t("sharedNote")} title={t("sharedNote")} className={select} maxLength={10000} rows={3} disabled={busy} value={lessonNote}
     onChange={e=>{setLessonNote(e.target.value);setDirty(true);clearApproval();}}/>
   </label>
   {<fieldset className="rounded-lg border border-border p-3 space-y-2" disabled={busy}>
    <legend className="font-medium">{t("instructorService")}</legend>
    {showHelp&&<p className="text-sm text-muted">{t("instructorServiceHelp")}</p>}
    <label className="block">
     <ArkSelect className={select} aria-label={t("instructorService")} value={instructorOutcome} onChange={e=>{setInstructorOutcome(e.target.value as InstructorServiceChoice);setDirty(true);clearApproval();}}>
      {(["keep","unknown","worked","available","not_performed"] as const).map(outcome=><option key={outcome} value={outcome}>{t(`instructor_${outcome}` as const)}</option>)}
     </ArkSelect>
    </label>
    {instructorOutcome!=="keep"&&instructorOutcome!=="unknown"&&<label className="block">{t("instructorEvidence")}
     <ArkTextarea className={select} rows={2} maxLength={1000} value={instructorNote} onChange={e=>{setInstructorNote(e.target.value);setDirty(true);clearApproval();}}/>
    </label>}
   </fieldset>}
   {pinned&&durableDrafts&&<fieldset className="rounded-lg border border-border p-3 space-y-3" disabled={busy}>
    <legend className="font-medium">{t("multiHeading")}</legend>
    <p className="text-sm text-muted">{t("combinedContentAttestation")}</p>
    <label className="block">{t("combinedSearchLabel")}
     <ArkInput className={select} maxLength={120} value={materialQuery} onChange={e=>setMaterialQuery(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void searchMaterial();}}}/>
    </label>
    <ArkButton type="button" className="underline" onClick={()=>void searchMaterial()}>{t("combinedSearch")}</ArkButton>
    {materialChoices&&<div className="space-y-2">
     {!materialChoices.materials.length?<p role="status">{t("combinedNoMaterial")}</p>:<label className="block">{t("combinedMaterial")}
      <ArkSelect className={select} value={materialId} onChange={e=>setMaterialId(e.target.value)}>
       <option value="">{t("combinedChooseMaterial")}</option>
       {materialChoices.materials.map(m=><option key={m.id} value={m.id} disabled={multiMaterials.some(x=>x.materialId===m.id)}>{m.title}</option>)}
      </ArkSelect></label>}
     {materialChoices.total>materialChoices.materials.length&&<p>{t("combinedRefine")}</p>}
     <ArkButton type="button" className="ccp-quiet-action" disabled={!materialId||multiMaterials.length>=10||multiMaterials.some(m=>m.materialId===materialId)}
      onClick={()=>{const m=materialChoices.materials.find(m=>m.id===materialId);if(m){setMultiMaterials(old=>[...old,{materialId:m.id,title:m.title,learners:[]}]);setWithMaterial(true);setMaterialId("");setDirty(true);clearApproval()}}}>
       {t("multiAdd")}
     </ArkButton>
    </div>}
    {multiMaterials.map(m=><section key={m.materialId} aria-label={m.title} data-recording-material={m.materialId} className="rounded-lg border border-border p-3 space-y-3">
     <div className="flex justify-between items-center gap-2"><h3 className="font-semibold min-w-0 break-words"><bdi>{m.title}</bdi></h3>
      <ArkButton type="button" className="ccp-quiet-action" aria-label={t("multiRemove",{name:m.title})} onClick={()=>{const next=multiMaterials.filter(x=>x.materialId!==m.materialId);setMultiMaterials(next);setWithMaterial(next.length>0);setDirty(true);clearApproval()}}>
       <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2" fill="none"><path d="m6 6 12 12M6 18 18 6"/></svg>
      </ArkButton>
     </div>
     {roster.participants.map(p=>{
      const learner=m.learners.find(x=>x.studentId===p.studentId),eligible=["present","late"].includes(decisions[p.studentId]?.status??"");
      return <div key={p.studentId} className="space-y-1">
       <label className="flex items-center gap-2"><ArkInput type="checkbox" disabled={!eligible} checked={!!learner} onChange={e=>updateMultiLearner(m.materialId,p.studentId,e.target.checked?"":null)}/><bdi>{p.name}</bdi></label>
       {learner&&<label className="block text-sm">{t("multiObservation",{name:p.name})}<ArkTextarea className={select} rows={2} maxLength={2000} dir="auto" value={learner.note} onChange={e=>updateMultiLearner(m.materialId,p.studentId,e.target.value)}/></label>}
      </div>
     })}
    </section>)}
    {multiMaterials.length>0&&<ArkButton type="button" className="underline" disabled={multiMaterials.some(m=>!m.learners.length)||roster.participants.some(p=>!decisions[p.studentId]?.status)} onClick={()=>void reviewCombined()}>{t("multiReview")}</ArkButton>}
    {multiReview&&<div role="status" className="rounded border border-border p-3 space-y-1">
     <p>{t("multiReviewed",{count:multiReview.materials.length})}</p>
     {multiReview.materials.map(m=><p key={m.id}><bdi>{m.title}</bdi>{" · "}{t("combinedContentRevision",{revision:m.contentRevision})}</p>)}
    </div>}
   </fieldset>}
   {pinned&&!durableDrafts&&<fieldset className="rounded-lg border border-border p-3 space-y-3" disabled={busy}>
    <legend className="sr-only">{t("combinedHeading")}</legend>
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
   <div className="lr-confirm">
   <label className="flex gap-2 items-center">
    <ArkInput type="checkbox" disabled={busy||!roster.participants.length||roster.participants.some(p=>!decisions[p.studentId]?.status)||(withMaterial&&!hasReview)} checked={confirmed}
     onChange={e=>setConfirmed(e.target.checked)}/>
    {t(withMaterial?(durableDrafts?"multiApproval":"combinedApproval"):"approval")}
   </label>
   <ArkButton type="submit" disabled={busy||!confirmed||withMaterial&&!hasReview||roster.sessionId!==sessionId||!roster.participants.length||
      roster.participants.some(p=>!decisions[p.studentId]?.status)}
    className="rounded-lg bg-primary px-4 py-2 text-on-primary font-semibold disabled:opacity-50">
     {busy?t("recording"):t(withMaterial?(durableDrafts?"multiComplete":"combinedComplete"):"complete")}
   </ArkButton>
   {!pinned&&<ArkButton type="button" disabled={busy||!confirmed||roster.sessionId!==sessionId||
      roster.participants.some(p=>!decisions[p.studentId]?.status)}
    onClick={()=>void commit(false)}
    className="rounded-lg border border-border px-4 py-2 font-semibold disabled:opacity-50">
     {t("saveAttendance")}
   </ArkButton>}
   </div>
   </div>}
   </div>
  </form>}
  {!showHelp&&dirty&&<p className="text-sm text-muted" title={t(durableDrafts?"durableHelp":"draftLocal")}>{t(durableDrafts?"durableHelp":"unsavedShort")}</p>}
 </section>;
}
