"use client";
import {RecordLink,useStudentIntent} from "@/components/ui/record-link";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {Popover} from "@ark-ui/react/popover";
import {Portal} from "@ark-ui/react/portal";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {DayStamp} from "@/components/teacher/DayStamp";


import {PreparationHandover} from "@/components/teacher/PreparationHandover";
import {OccurrenceCombinationEditor} from "./OccurrenceCombinationEditor";
import {OccurrenceRosterEditor} from "./OccurrenceRosterEditor";
import {SessionObservationsEditor} from "./SessionObservationsEditor";
import {CoachingLocationFields} from "@/components/teacher/CoachingLocationFields";
import type {CoachingLocation} from "@/lib/coaching-location";
import {groupRosterPreviewResultSchema,type GroupRosterPreview} from "@/lib/occurrence-roster-contract";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import {startTransition,useOptimistic,useMemo,useState,useRef,useEffect} from "react";
import {calendarCopy,calendarDates,calendarHref,calendarRange,calendarDetailHash,calendarDetailId,type CalendarView} from "./calendar-view";
import "./calendar-layout.css";
import {useLocale,useTranslations} from "next-intl";
import Link from "next/link";
import type {ComponentProps} from "react";
import {shouldSpeculate} from "@/lib/navigation-performance";
import {useRouter} from "next/navigation";
import {useToast} from "@/components/ui/toast";
import type {CanonicalCalendarRow} from "@/lib/server/canonical-calendar-read";
import {toLocalDateString,formatLessonTime,zonedTimeToUtc} from "@/lib/schedule";

// Never prefetch a whole month of individual days on mount. Arm only the
// link that retains pointer or keyboard intent, using the tab's route cache.
function RangeLink(props:ComponentProps<typeof Link>){
 const [warm,setWarm]=useState(false);
 const timer=useRef<number|undefined>(undefined);
 function cancel(){window.clearTimeout(timer.current);}
 function intent(){
  if(warm||document.visibilityState!=="visible"||!shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection))return;
  cancel();
  timer.current=window.setTimeout(()=>setWarm(true),95);
 }
 useEffect(()=>()=>window.clearTimeout(timer.current),[]);
 return <Link {...props} prefetch={warm} onPointerEnter={intent} onFocus={intent} onBlur={cancel} onPointerLeave={cancel}/>;
}

type Student={id:string;name:string};
type Workplace={id:string;name:string;localToday:string};
type Group={id:string;name:string;workplace_id:string};
type Event={id:string;title:string;startsAt:string;localDate:string};
type AttendanceRow={
 studentId:string;status:string;note:string;noticeAt:string|null;
 cancelReason:string;updatedAt:string|null;sessionUpdatedAt:string;
 actualMode:string|null;attendedMinutes:number|null;provider:string|null;privateLocationNote:string|null;leftEarly:boolean|null;
 deliveryOrigin:string;durationOrigin:string;statusOrigin:string;
};
type NoteRow={
 id:string;student_id:string|null;body:string;private_body?:string;
 shared_with_contacts:boolean;updated_at:string;emailed_at:string|null;
};
type EditorTab="attendance"|"notes"|"schedule";
type DetailTab="overview"|EditorTab;
type Decision="present"|"late"|"absent"|"excused"|"student_cancelled"|"teacher_cancelled";
const DECISIONS:Record<Decision,string>={
 present:"Present",late:"Arrived late",absent:"Absent / no-show",
 excused:"Excused",student_cancelled:"Student cancelled",
 teacher_cancelled:"Teacher cancelled",
};
const EARLY_OPTIONS=["unknown","yes","no"] as const;
const tabIcons={attendance:"people",notes:"report",schedule:"calendar"} as const;
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
async function jsonResponse(res:Response){
 const data=await res.json().catch(()=>null);
 if(!res.ok)throw Object.assign(new Error(
  data&&typeof data.error==="string"?data.error:"Request failed ("+res.status+")"),
  {code:typeof data?.code==="string"?data.code:undefined});
 return data;
}

/** Current-schema week board: every actual teaching card is a canonical
 * teaching_sessions UUID. Attendance and notes always address a frozen
 * participant, and all writes use the exact website/MCP domain operations.
 */
export function CanonicalScheduleBoard({
 rangeLabel,compactRangeLabel,weekStart,rangeEnd,anchorDate,view:serverView,calendarStatus,nowIso,today,timezone,personalToday,selectedWorkplaceId,workplaceTimezones,workplaceNames,sessions,events,students,workplaces,durationOptions,handoverEnabled=false,groups=[],initialCreate=false,
}:{
 rangeLabel:string;compactRangeLabel?:string;weekStart:string;rangeEnd:string;anchorDate:string;view:CalendarView;calendarStatus:"ready"|"partial"|"unavailable";nowIso:string;today:string;timezone:string;personalToday:string;selectedWorkplaceId:string|null;
 workplaceTimezones:Readonly<Record<string,string>>;workplaceNames:Readonly<Record<string,string>>;
 sessions:CanonicalCalendarRow[];events:Event[];
 students:Student[];workplaces:Workplace[];durationOptions:number[];handoverEnabled?:boolean;groups?:Group[];initialCreate?:boolean;
}){
 const confirmAction=useConfirm();
 // Agenda and week are two presentations of the same authorized interval.
 // Other views must wait for their own range and projection status.
 const [view,showView]=useOptimistic(serverView);
 const currentPage="page" as const;
 const router=useRouter(),{showToast}=useToast();
 const t=useTranslations("calendar"),locationText=useTranslations("nativeSeries.locationKind"),durationText=useTranslations("nativeSeries.duration");
 const toUserError=useLocalizedApiError();
 const uiLocale=useLocale();
 const words=calendarCopy(uiLocale);
 const learnerIntent=useStudentIntent();
 const nav=useTranslations("nav");
 const range=calendarRange(anchorDate,view);
 const origin=useRef<{scroll:number;focus:HTMLElement|null}|null>(null);
 const detailRef=useRef<HTMLDivElement>(null);
 const lastDetailId=useRef<string|null>(null);
 const ownsDetailEntry=useRef(false);
 const readSequence=useRef(0);
 const writePending=useRef(false);
 const [open,setOpen]=useState<CanonicalCalendarRow|null>(null);
 const [detailMissing,setDetailMissing]=useState(false);
 const [tab,setTab]=useState<DetailTab>("overview");
 const [moveDate,setMoveDate]=useState(today);
 const [moveTime,setMoveTime]=useState("16:00");
 const [moveDuration,setMoveDuration]=useState(60);
 const [moveReason,setMoveReason]=useState("");
 const [bulkDecision,setBulkDecision]=useState<"present"|"absent"|"teacher_cancelled">("present");
 const [register,setRegister]=useState<AttendanceRow[]>([]);
 const [notes,setNotes]=useState<NoteRow[]>([]);
 const [selectedStudent,setSelectedStudent]=useState("");
 const [draftStatus,setDraftStatus]=useState<Decision|null>(null);
 const [attendanceNote,setAttendanceNote]=useState("");
 const [cancelReason,setCancelReason]=useState("");
 const [notifyFamily,setNotifyFamily]=useState(false),[bulkNotify,setBulkNotify]=useState(false);
 const attendanceRequest=useRef<{signature:string;id:string}|null>(null);
 const [noticeAt,setNoticeAt]=useState("");
 const [actualMode,setActualMode]=useState("unknown");
 const [attendedMinutes,setAttendedMinutes]=useState("");
 const [leftEarly,setLeftEarly]=useState<boolean|null>(null);
 const [body,setBody]=useState("");
 const [privateBody,setPrivateBody]=useState("");
 const [shareWithContacts,setShareWithContacts]=useState(false);
 const [emailContacts,setEmailContacts]=useState(false);
 const [busy,setBusy]=useState(false);
 const [addOpen,setAddOpen]=useState(initialCreate);
 const [choosingDay,setChoosingDay]=useState(false);
 const dayTrigger=useRef<HTMLButtonElement>(null);
 const [addStudent,setAddStudent]=useState("");
 const [addGroup,setAddGroup]=useState("");
 const [addLearners,setAddLearners]=useState<string[]>([]);
 const [learnerSearch,setLearnerSearch]=useState("");
 const [addRoster,setAddRoster]=useState<GroupRosterPreview|null>(null);
 const [addTitle,setAddTitle]=useState("");
 const [rosterLoading,setRosterLoading]=useState(false);
 const rosterSequence=useRef(0);
 const occurrenceRequest=useRef<{signature:string,id:string}|null>(null);
 const [addWorkplace,setAddWorkplace]=useState(selectedWorkplaceId??"");
 const [addDateEdited,setAddDateEdited]=useState(false);
 const [addDate,setAddDate]=useState(today);
 const [addTime,setAddTime]=useState("16:00");
 const [addDuration,setAddDuration]=useState(60);
 const [addResolution,setAddResolution]=useState<"inherit"|"specified"|"unspecified">("inherit");
 const [addLocation,setAddLocation]=useState<CoachingLocation|null>(null);
 const [provider,setProvider]=useState("");
 const [privateLocationNote,setPrivateLocationNote]=useState("");
 const days=useMemo(()=>calendarDates(weekStart,rangeEnd),[weekStart,rangeEnd]);
 const [clock,setClock]=useState(()=>Date.parse(nowIso));
 const nextLesson=useMemo(()=>{
  const date=toLocalDateString(new Date(clock),timezone);
  if(date<weekStart||date>rangeEnd)return null;
  return sessions.reduce<CanonicalCalendarRow|null>((next,row)=>{
   const start=Date.parse(row.starts_at);
   return row.status==="scheduled"&&start>=clock&&(!next||start<Date.parse(next.starts_at))?row:next;
  },null);
 },[sessions,clock,timezone,weekStart,rangeEnd]);
 useEffect(()=>{
  const tick=()=>setClock(Date.now());
  tick();
  const timer=window.setInterval(tick,30000);
  document.addEventListener("visibilitychange",tick);
  return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
 },[nowIso]);
 const [reading,setReading]=useState<number|null>(null);
 const openId=open?.id;
 const {prime}=learnerIntent;
 useEffect(()=>{
  // A touch user has no hover interval. Start with the next occurrence,
  // then at most two other distinct learners visible in the calendar.
  if(openId||addOpen)return;
  const ids=new Set<string>();
  const next=nextLesson?.participants[0]?.studentId;
  if(next)ids.add(next);
  const cards=document.querySelectorAll<HTMLElement>(".ccp-calendar-list [data-calendar-learner]");
  for(const card of cards){
   if(ids.size>=3)break;
   const bounds=card.getBoundingClientRect();
   if(bounds.height&&bounds.bottom>0&&bounds.top<window.innerHeight&&card.dataset.calendarLearner)ids.add(card.dataset.calendarLearner);
  }
  const timers=Array.from(ids,(id,i)=>window.setTimeout(()=>prime(id),180+350*i));
  return ()=>timers.forEach(timer=>window.clearTimeout(timer));
 },[sessions,openId,nextLesson,addOpen,prime,view]);
 useEffect(()=>{
  if(openId){
   if(window.matchMedia("(max-width:799px)").matches)window.scrollTo(0,0);
   else if(window.matchMedia("(max-width:1279px)").matches)detailRef.current?.scrollIntoView({block:"nearest"});
   detailRef.current?.focus({preventScroll:true});
  }
 },[openId]);
 function restoreList(){
  readSequence.current+=1;
  setOpen(null);setDetailMissing(false);if(!writePending.current)setBusy(false);setNotes([]);setPrivateBody("");setBody("");setRegister([]);
  const previous=origin.current;origin.current=null;
  if(previous)requestAnimationFrame(()=>{window.scrollTo(0,previous.scroll);previous.focus?.focus({preventScroll:true});});
 }
 function closeDetail(){
  const hasDetail=calendarDetailId(window.location.hash);
  if(hasDetail){
   const wasPushed=ownsDetailEntry.current;
   if(wasPushed){window.history.back();return;}
   ownsDetailEntry.current=false;lastDetailId.current=null;
   const url=new URL(window.location.href);url.hash="";
   window.history.replaceState(null,"",url);
  }
  restoreList();
 }
 // Browser history carries only a visible canonical UUID, never a private note
 // or draft. Reload/Forward opens the read-only overview; Notes always requires
 // a fresh, explicit click. Unknown/out-of-context IDs cannot select a fallback.
 useEffect(()=>{
  function sync(){
   const id=calendarDetailId(window.location.hash);
   if(id===lastDetailId.current)return;
   const previousId=lastDetailId.current;
   lastDetailId.current=id;ownsDetailEntry.current=Boolean(id&&window.history.state?.ccpCalendarDetail===true);
   readSequence.current+=1;
   setNotes([]);setPrivateBody("");setBody("");setRegister([]);
   if(id){
    const session=sessions.find(row=>row.id===id||(row.source_series_id&&row.slot_occurrence_date&&id==='series-'+row.source_series_id+'-'+row.slot_occurrence_date));
    setOpen(session??null);setDetailMissing(!session);setTab("overview");if(!writePending.current)setBusy(false);
   }else if(previousId){
    setOpen(null);setDetailMissing(false);if(!writePending.current)setBusy(false);
    const previous=origin.current;origin.current=null;
    if(previous)requestAnimationFrame(()=>{window.scrollTo(0,previous.scroll);previous.focus?.focus({preventScroll:true});});
   }
  }
  const frame=requestAnimationFrame(sync);
  window.addEventListener("popstate",sync);
  window.addEventListener("hashchange",sync);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener("popstate",sync);window.removeEventListener("hashchange",sync)};
 },[sessions]);
 function rememberOrigin(){
  if(!open)origin.current={scroll:window.scrollY,focus:document.activeElement instanceof HTMLElement?document.activeElement:null};
 }
 function showDetail(session:CanonicalCalendarRow,section:DetailTab){
  const currentDetail=calendarDetailId(window.location.hash);
  if((currentDetail||window.matchMedia("(max-width:799px)").matches)&&currentDetail!==session.id){
   const hash=calendarDetailHash(session.id);
   if(currentDetail)window.history.replaceState({ccpCalendarDetail:ownsDetailEntry.current},"",hash);
   else{window.history.pushState({ccpCalendarDetail:true},"",hash);ownsDetailEntry.current=true;}
   lastDetailId.current=session.id;
  }
  setOpen(session);setDetailMissing(false);setTab(section);
 }
 function selectSession(session:CanonicalCalendarRow){
  rememberOrigin();readSequence.current+=1;
  setNotes([]);setPrivateBody("");setBody("");setRegister([]);
  learnerIntent.start(session.participants[0]?.studentId,0);
  showDetail(session,"overview");
 }
 const eventsByDay=useMemo(()=>{
  const map=new Map<string,Event[]>();
  for(const event of events){
   const list=map.get(event.localDate)??[];
   list.push(event);
   map.set(event.localDate,list);
  }
  return map;
 },[events]);
 const byDay=useMemo(()=>{
  const daysMap=new Map<string,CanonicalCalendarRow[]>();
  for(const session of sessions){
   const date=toLocalDateString(new Date(session.starts_at),session.local_timezone||workplaceTimezones[session.workplace_id]||timezone);
   const arr=daysMap.get(date)??[];arr.push(session);daysMap.set(date,arr);
  }
  for(const arr of daysMap.values())arr.sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
  return daysMap;
 },[sessions,timezone,workplaceTimezones]);

 const chosen=register.find(r=>r.studentId===selectedStudent);
 const chosenNote=notes.find(n=>n.student_id===selectedStudent);
 function loadDecision(studentId:string,rows:AttendanceRow[]){
  const item=rows.find(x=>x.studentId===studentId);
  setSelectedStudent(studentId);
  setDraftStatus(item?.status&&item.status!=="unmarked"?item.status as Decision:null);
  setAttendanceNote(item?.note??"");
  setCancelReason(item?.cancelReason??"");
  setNotifyFamily(false);setBulkNotify(false);
  setNoticeAt(item?.noticeAt??"");
  setActualMode(item?.actualMode??"unknown");
  setAttendedMinutes(item?.attendedMinutes==null?"":String(item.attendedMinutes));
  setLeftEarly(item?.leftEarly??null);
  setProvider(item?.provider??"");setPrivateLocationNote(item?.privateLocationNote??"");
 }
 function loadNote(studentId:string,rows:NoteRow[]){
  const item=rows.find(x=>x.student_id===studentId);
  setSelectedStudent(studentId);
  setBody(item?.body??"");
  setPrivateBody(item?.private_body??"");
  setShareWithContacts(item?.shared_with_contacts??false);
  setEmailContacts(false);
 }
 // The only operation for a projected row is an explicit booking. Fetch
 // the canonical row on navigation; never send a synthetic ID to a writer.
 async function bookProjection(session:CanonicalCalendarRow){
  if(!session.projection||writePending.current||busy)return;
  if(!(await confirmAction({message:words.bookConfirm})))return;
  writePending.current=true;setBusy(true);
  try{
   const p=session.projection;
   const saved=await jsonResponse(await fetch("/api/coaching/series.materialize",{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({seriesId:p.seriesId,on:p.on,
     expectedSlotRevision:p.slotRevision,idempotencyKey:crypto.randomUUID()})}));
   if(!saved?.session?.id||!/^[0-9a-f-]{36}$/i.test(saved.session.id))throw new Error(t("saveError"));
   setOpen(null);lastDetailId.current=null;ownsDetailEntry.current=false;
   router.push(calendarHref(p.on,view)+"&session="+encodeURIComponent(saved.session.id)+calendarDetailHash(saved.session.id));
   router.refresh();
  }catch(e){showToast(toUserError(e,t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 async function openSession(session:CanonicalCalendarRow,section:EditorTab){
  if(session.projection){await bookProjection(session);return;}

  rememberOrigin();
  const sequence=++readSequence.current;
  setBusy(true);
  if(section!=="schedule"){
   // Paint the selected lesson immediately. Never mount an editor with
   // values from the previous participant while the private read is pending.
   setReading(sequence);setRegister([]);setNotes([]);setPrivateBody("");setBody("");
   showDetail(session,section);
  }
  try{
   const path="/api/coaching/sessions/"+session.id;
   // Private notes are fetched only in response to an explicit teacher
   // click on the notes editor, never in the initial roster/calendar payload.
   const endpoint=section==="notes"?
    path+"/notes?includePrivate=true&confirmed=true":path+"/attendance";
   const rows=section==="schedule"?[]:
    await jsonResponse(await fetch(endpoint,{cache:"no-store"}));
   if(sequence!==readSequence.current)return;
   if(!Array.isArray(rows))throw new Error(t("invalidRegister"));
   if(section!=="notes"){setNotes([]);setBody("");setPrivateBody("");}
   if(section==="schedule"){
    showDetail(session,section);
    const zone=session.local_timezone||workplaceTimezones[session.workplace_id]||timezone;
    setMoveDate(toLocalDateString(new Date(session.starts_at),zone));
    setMoveTime(new Intl.DateTimeFormat("en-GB",{timeZone:zone,
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(session.starts_at)));
    setMoveDuration(session.duration_minutes);
    setMoveReason("");
    return;
   }
   const first=session.participants[0]?.studentId??"";
   if(section==="notes"){
    setNotes(rows as NoteRow[]);loadNote(first,rows as NoteRow[]);
   }else{
    setRegister(rows as AttendanceRow[]);loadDecision(first,rows as AttendanceRow[]);
   }
  }catch(e){
   if(sequence===readSequence.current){setTab("overview");showToast(toUserError(e,t("saveError")),"error");}
  }finally{
   setReading(current=>current===sequence?null:current);
   if(sequence===readSequence.current)setBusy(false);
  }
 }
 async function saveAttendance(){
  if(!open||!selectedStudent||!chosen)return;
  if(draftStatus===null&&chosen.updatedAt===null)return;
  if(draftStatus==="student_cancelled"&&!noticeAt){
   showToast(t("studentNoticeRequired"),"error");return;
  }
  const selectionSequence=readSequence.current;
  writePending.current=true;setBusy(true);
  try{
   const payload={
      studentId:selectedStudent,status:draftStatus,
      note:attendanceNote,cancelReason:draftStatus?.endsWith("_cancelled")?cancelReason:"",
      noticeAt:draftStatus==="student_cancelled"?new Date(noticeAt).toISOString():null,
      expectedUpdatedAt:chosen?.updatedAt??null,
      expectedSessionUpdatedAt:chosen.sessionUpdatedAt,
      notifyFamily:draftStatus==="teacher_cancelled"&&notifyFamily,confirmed:true,
      actualMode:draftStatus==="present"||draftStatus==="late"?actualMode:null,
      attendedMinutes:draftStatus==="present"||draftStatus==="late"?(attendedMinutes===""?null:Number(attendedMinutes)):0,
      provider:(draftStatus==="present"||draftStatus==="late")&&["video","telephone","mixed","other"].includes(actualMode)?provider.trim()||null:null,
      privateLocationNote:draftStatus==="present"||draftStatus==="late"?privateLocationNote||null:null,
      leftEarly:draftStatus==="present"||draftStatus==="late"?leftEarly:null,
      deliveryOrigin:draftStatus==="present"||draftStatus==="late"?actualMode==="unknown"?"unknown":actualMode===chosen.actualMode&&chosen.deliveryOrigin!=="unknown"?chosen.deliveryOrigin:"teacher_observed":"unknown",
      durationOrigin:draftStatus==="present"||draftStatus==="late"?attendedMinutes===""?"unknown":Number(attendedMinutes)===chosen.attendedMinutes&&chosen.durationOrigin!=="unknown"?chosen.durationOrigin:"teacher_observed":"unknown",
   };
   const signature=JSON.stringify([open.id,payload]);
   if(attendanceRequest.current?.signature!==signature)
    attendanceRequest.current={signature,id:crypto.randomUUID()};
   const result=await jsonResponse(await fetch("/api/coaching/sessions/"+open.id+"/attendance",{
    method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({...payload,idempotencyKey:attendanceRequest.current.id}),
   }));
   const fresh=await jsonResponse(await fetch(
    "/api/coaching/sessions/"+open.id+"/attendance",{cache:"no-store"}));
   if(selectionSequence===readSequence.current){setRegister(fresh);loadDecision(selectedStudent,fresh);}
   attendanceRequest.current=null;
   showToast(t(result.notificationsQueued?"attendanceNoticeQueued":"saveAttendance"));
   router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 async function saveNotes(){
  if(!open||!selectedStudent)return;
  const selectionSequence=readSequence.current;
  writePending.current=true;setBusy(true);
  try{
   const result=await jsonResponse(await fetch(
    "/api/coaching/sessions/"+open.id+"/notes",{
     method:"PUT",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({
      studentId:selectedStudent,body,privateBody,
      sharedWithContacts:shareWithContacts,sendEmail:emailContacts,
      confirmedEmail:emailContacts,
      expectedUpdatedAt:chosenNote?.updated_at??null,
      idempotencyKey:crypto.randomUUID(),
     }),
    }));
   const fresh=await jsonResponse(await fetch(
    "/api/coaching/sessions/"+open.id+"/notes?includePrivate=true&confirmed=true",
    {cache:"no-store"}));
   if(selectionSequence===readSequence.current){setNotes(fresh);loadNote(selectedStudent,fresh);}
   showToast(result.emailQueued?t("notesSavedEmailQueued"):t("notesSaved"));
   router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }

 async function saveSchedule(){
  if(!open||moveReason.trim().length<8)return;
  let startsAt:string;
  try{
   startsAt=zonedTimeToUtc(moveDate,moveTime,open.local_timezone||workplaceTimezones[open.workplace_id]||timezone,"reject").toISOString();
  }catch{showToast(t("invalidLocalTime"),"error");return;}
  const selectionSequence=readSequence.current;
  writePending.current=true;setBusy(true);
  try{
   await jsonResponse(await fetch("/api/coaching/session.reschedule",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({sessionId:open.id,newStart:startsAt,
      reviewedLocalStart:moveDate+"T"+moveTime+":00",
      reviewedOffsetMinutes:(Date.parse(moveDate+"T"+moveTime+":00Z")-Date.parse(startsAt))/60000,
      durationResolution:"specified",durationMinutes:moveDuration,location:open.planned_location??null,
      reason:moveReason.trim(),confirmed:true,
      expectedUpdatedAt:open.updated_at,idempotencyKey:crypto.randomUUID()}),
   }));
   if(selectionSequence===readSequence.current)closeDetail();showToast(t("rescheduled"));router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 async function cancelTeachingSession(){
  if(!open)return;
  if(!(await confirmAction({message:t("cancelSessionConfirm")})))return;
  const selectionSequence=readSequence.current;
  writePending.current=true;setBusy(true);
  try{
   const rows=await jsonResponse(await fetch("/api/coaching/sessions/"+open.id+"/attendance",{cache:"no-store"})) as AttendanceRow[];
   if(!rows.length||rows.some(row=>row.status!=="unmarked"))throw Error(t("cancelRequiresRosterReview"));
   await jsonResponse(await fetch("/api/coaching/lesson.observe",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({sessionId:open.id,expectedUpdatedAt:rows[0].sessionUpdatedAt,
     changes:{status:"cancelled"},attendance:rows.map(row=>({studentId:row.studentId,status:"teacher_cancelled",note:"",expectedUpdatedAt:null})),
     idempotencyKey:crypto.randomUUID(),confirmed:true}),
   }));
   if(selectionSequence===readSequence.current)closeDetail();showToast(t("sessionCancelled"));router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 async function bulkAttendance(){
  if(!open||!register.length)return;
  if(!(await confirmAction({message:t("applyToAll",{count:register.length})})))return;
  const selectionSequence=readSequence.current;
  writePending.current=true;setBusy(true);
  try{
   const payload={
     confirmed:true,expectedSessionUpdatedAt:register[0].sessionUpdatedAt,
     attendance:register.map(row=>({
      studentId:row.studentId,status:bulkDecision,note:row.note??"",
      noticeAt:null,cancelReason:bulkDecision==="teacher_cancelled"?cancelReason:"",
      notifyFamily:bulkDecision==="teacher_cancelled"&&bulkNotify,
      expectedUpdatedAt:row.updatedAt??null,
      actualMode:bulkDecision==="present"?(row.actualMode??"unknown"):null,
      attendedMinutes:bulkDecision==="present"&&(row.status==="present"||row.status==="late")?row.attendedMinutes:bulkDecision==="present"?null:0,
      provider:bulkDecision==="present"?row.provider:null,privateLocationNote:bulkDecision==="present"?row.privateLocationNote:null,
      leftEarly:bulkDecision==="present"?row.leftEarly:null,
      deliveryOrigin:bulkDecision==="present"&&row.actualMode&&row.actualMode!=="unknown"?row.deliveryOrigin:"unknown",
      durationOrigin:bulkDecision==="present"&&(row.status==="present"||row.status==="late")&&row.attendedMinutes!==null?row.durationOrigin:"unknown",
     })),
   };
   const signature=JSON.stringify([open.id,"bulk",payload]);
   if(attendanceRequest.current?.signature!==signature)
    attendanceRequest.current={signature,id:crypto.randomUUID()};
   const result=await jsonResponse(await fetch("/api/coaching/sessions/"+open.id+"/attendance",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({...payload,idempotencyKey:attendanceRequest.current.id}),
   }));
   const fresh=await jsonResponse(await fetch(
    "/api/coaching/sessions/"+open.id+"/attendance",{cache:"no-store"}));
   if(selectionSequence===readSequence.current){setRegister(fresh);loadDecision(selectedStudent,fresh);}
   attendanceRequest.current=null;
   showToast(t(result.notificationsQueued?"attendanceNoticeQueued":"allAttendanceUpdated"));router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 function resetRoster(){rosterSequence.current++;setAddRoster(null);setAddLearners([]);setRosterLoading(false);}
 async function reviewGroupRoster(){
  if(!addGroup||!addWorkplace||!addDate)return;
  const sequence=++rosterSequence.current;setRosterLoading(true);setAddRoster(null);setAddLearners([]);
  try{
   const result=groupRosterPreviewResultSchema.parse(await jsonResponse(await fetch("/api/coaching/occurrence-rosters",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"preview",input:{workplaceId:addWorkplace,groupId:addGroup,occurrenceDate:addDate}})})));
   if(sequence!==rosterSequence.current)return;
   setAddRoster(result);setAddLearners(result.members.map(m=>m.studentId));
  }catch(e){if(sequence===rosterSequence.current)showToast(toUserError(e,t("saveError")),"error");}finally{if(sequence===rosterSequence.current)setRosterLoading(false);}
 }
 function toggleLearner(id:string){setAddLearners(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);}
 async function addOccurrence(){
  if(!addLearners.length||addLearners.length>50||addGroup&&!addRoster||!addWorkplace&&addLearners.length>1)return;
  const members=new Set(addRoster?.members.map(m=>m.studentId)??[]);
  const data={workplaceId:addWorkplace||null,groupId:addGroup||null,studentIds:[...addLearners].sort(),guestIds:addGroup?addLearners.filter(id=>!members.has(id)).sort():[],rosterDigest:addRoster?.rosterDigest??null,date:addDate,time:addTime,title:addTitle.trim()||groups.find(g=>g.id===addGroup)?.name||t("lessonDefaultTitle"),durationResolution:addResolution,durationMinutes:addResolution==="specified"?addDuration:null,location:addLocation,confirmed:true};
  const signature=JSON.stringify(data);if(occurrenceRequest.current?.signature!==signature)occurrenceRequest.current={signature,id:crypto.randomUUID()};
  writePending.current=true;setBusy(true);
  try{await jsonResponse(await fetch("/api/coaching/occurrence-rosters",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"create",input:{...data,idempotencyKey:occurrenceRequest.current.id}})}));occurrenceRequest.current=null;setAddOpen(false);resetRoster();showToast(t("lessonScheduled"));router.refresh();}
  catch(e){showToast(toUserError(e,t("saveError")),"error");}
  finally{writePending.current=false;setBusy(false);}
 }
 async function addPrivateSession(){
  if(!addStudent)return showToast(t("chooseStudent"),"error");
  writePending.current=true;setBusy(true);
  try{
   await jsonResponse(await fetch("/api/coaching/calendar/private-sessions",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
     studentId:addStudent,workplaceId:addWorkplace||null,
     date:addDate,time:addTime,durationResolution:addResolution,durationMinutes:addResolution==="specified"?addDuration:null,
     location:addLocation,
     confirmed:true,idempotencyKey:crypto.randomUUID(),
    }),
   }));
   setAddOpen(false);showToast(t("privateSessionScheduled"));
   router.refresh();
  }catch(e){showToast(toUserError(e, t("saveError")),"error")}
  finally{writePending.current=false;setBusy(false)}
 }
 const pendingRead=reading!==null&&busy&&(tab==="notes"||tab==="attendance");
 const zone=open?.local_timezone||(open&&workplaceTimezones[open.workplace_id])||timezone;
 const stateIcon=open?.projection?"repeat":open?.status==="completed"?"check":open?.status==="cancelled"?"close":"calendar";
 const lessonPeople=useMemo(()=>open?.participants.map(person=>({id:person.studentId,name:person.name}))??[],[open]);
 const createIcon=addOpen?"close":"plus";
 const currentDate="date" as const;
 // Match the same local day used by the lesson grid, including deep links.
 const lessonDay=open?toLocalDateString(new Date(open.starts_at),zone):anchorDate;
 const [selectedDay,selectDay]=useOptimistic(lessonDay);
 const todayInView=toLocalDateString(new Date(clock),timezone);
 function goToDay(day:string,mode:CalendarView){
  startTransition(()=>{
   selectDay(day);
   router.push(calendarHref(day,mode));
  });
 }
 return <div className="space-y-5 ccp-calendar" data-detail-open={!!open} data-view={view}>
  <div className="coach-toolbar ccp-calendar-controls flex flex-wrap gap-3 items-center justify-between">
   <div className="flex flex-wrap gap-3 items-center" onKeyDownCapture={event=>{
    // Escape can arrive while Ark is transferring focus into the portal.
    // Handle it on the shared React ancestor of the trigger and the form.
    if(!choosingDay||event.key!=="Escape"||event.defaultPrevented)return;
    event.preventDefault();
    event.stopPropagation();
    setChoosingDay(false);
    dayTrigger.current?.focus({preventScroll:true});
   }}>
    <RangeLink className="coach-icon coach-direction" href={calendarHref(range.previous,view)} aria-label={t("previous")} title={t("previous")}><LibraryIcon name="previous"/></RangeLink>
    <Popover.Root open={choosingDay} onOpenChange={e=>setChoosingDay(e.open)} lazyMount unmountOnExit portalled
      positioning={{placement:"bottom",gutter:8}}>
     <Popover.Trigger ref={dayTrigger} className="coach-pick" title={rangeLabel} aria-label={words.date+": "+rangeLabel}><LibraryIcon name="calendar"/><bdi>{compactRangeLabel??rangeLabel}</bdi></Popover.Trigger>
     <Portal><Popover.Positioner className="ccp-pop-position">
      <Popover.Content aria-label={words.date} className="coach-day-picker">
       <form method="get" action="/schedule" onSubmit={e=>{
        e.preventDefault();
        const day=String(new FormData(e.currentTarget).get("week"));
        setChoosingDay(false);goToDay(day,view);
       }}>
        {view!=="auto"&&<ArkInput type="hidden" name="view" value={view}/>}
        <label>{words.date}<ArkInput name="week" type="date" min="1900-01-01" max="9998-12-31" defaultValue={selectedDay} required/></label>
        <ArkButton className="coach-icon" type="submit" title={words.date} aria-label={words.date}><LibraryIcon name="check"/></ArkButton>
       </form>
      </Popover.Content>
     </Popover.Positioner></Portal>
    </Popover.Root>
    <RangeLink className="coach-icon coach-direction" href={calendarHref(range.next,view)} aria-label={t("next")} title={t("next")}><LibraryIcon name="next"/></RangeLink>
    <RangeLink className="text-primary hover:underline" href={calendarHref(todayInView,view)} onNavigate={event=>{event.preventDefault();if(open){lastDetailId.current=null;ownsDetailEntry.current=false;restoreList();}goToDay(todayInView,view);}}>{t("today")}</RangeLink>
   </div>
   <nav aria-label={words.view} className="flex flex-wrap gap-2">
    {(["agenda","week","month","day"] as const).map(mode=><RangeLink key={mode}
      title={words[mode]} aria-label={words[mode]} data-view-choice={mode} aria-current={view===mode?currentPage:undefined} className={"rounded px-3 py-2 border "+(view===mode?"border-primary text-primary":"border-border")}
      href={calendarHref(selectedDay,mode)} onNavigate={event=>{
       if((mode!=="week"&&mode!=="agenda")||serverView==="month"||serverView==="day"||open||addOpen)return;
       event.preventDefault();
       startTransition(()=>{showView(mode);router.push(calendarHref(selectedDay,mode),{scroll:false});});
      }}><LibraryIcon name={mode}/><span>{words[mode]}</span></RangeLink>)}
   </nav>
   <ArkButton className="coach-create" aria-expanded={addOpen} title={t(handoverEnabled?"lessonButton":"privateSessionButton")} aria-label={"+ "+t(handoverEnabled?"lessonButton":"privateSessionButton")}
    onClick={()=>{
      if(!addOpen){
       setAddWorkplace(selectedWorkplaceId??"");setAddDate(today);setAddDateEdited(false);setAddGroup("");resetRoster();setAddTitle("");setLearnerSearch("");
      }
      setAddOpen(!addOpen);
    }}><LibraryIcon name={createIcon}/><span>{t(handoverEnabled?"lessonButton":"privateSessionButton")}</span></ArkButton>
  </div>
  {addOpen&&<div className="ccp-calendar-controls cal-compose">
   <h3 className="sr-only">{t(handoverEnabled?"lessonButton":"individualLesson")}</h3>
   <div className="cal-fields">
    {!handoverEnabled&&<label><span><LibraryIcon name="people"/>{t("student")}</span>
     <ArkSelect className={field} value={addStudent} onChange={e=>setAddStudent(e.target.value)}>
      <option value="">{t("chooseStudent")}</option>
      {students.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
     </ArkSelect>
    </label>}
    <label><span><LibraryIcon name="venue"/>{t("workplace")}</span>
     <ArkSelect className={field} value={addWorkplace} onChange={e=>{
      const id=e.target.value;setAddWorkplace(id);setAddGroup("");resetRoster();
      if(!addDateEdited)setAddDate(workplaces.find(w=>w.id===id)?.localToday??personalToday);
     }}>
      <option value="">{t("personalCoaching")}</option>
      {workplaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
     </ArkSelect>
    </label>
    {handoverEnabled&&<>
     <label><span>{t("lessonTitle")}</span><ArkInput className={field} value={addTitle} maxLength={160} onChange={e=>setAddTitle(e.target.value)}/></label>
     <label><span>{t("lessonGroupOptional")}</span><ArkSelect className={field} value={addGroup} disabled={!addWorkplace} onChange={e=>{setAddGroup(e.target.value);resetRoster();}}><option value="">{t("noLessonGroup")}</option>{groups.filter(g=>g.workplace_id===addWorkplace).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</ArkSelect></label>
     {addGroup&&!addRoster&&<ArkButton disabled={rosterLoading||busy} onClick={reviewGroupRoster}>{t("reviewGroupRoster")}</ArkButton>}
     {(!addGroup||addRoster)&&<section aria-label={t("lessonParticipants")} className="space-y-2">
      <p role="status">{t("selectedLearners",{count:addLearners.length})}</p>
      <div className="flex flex-wrap gap-2">{addLearners.map(id=><ArkButton key={id} className="coach-pick" onClick={()=>toggleLearner(id)} aria-label={t("removeLearner",{name:students.find(s=>s.id===id)?.name??id})}>{students.find(s=>s.id===id)?.name??id}{addGroup&&!addRoster?.members.some(m=>m.studentId===id)?" · "+t("lessonGuest"):""}<LibraryIcon name="close"/></ArkButton>)}</div>
      <label>{t("searchLearners")}<ArkInput className={field} value={learnerSearch} onChange={e=>setLearnerSearch(e.target.value)}/></label>
      <div className="max-h-48 overflow-auto space-y-1">{students.filter(s=>!addLearners.includes(s.id)&&s.name.toLocaleLowerCase().includes(learnerSearch.toLocaleLowerCase())).map(s=><ArkButton className="coach-pick" key={s.id} disabled={addLearners.length>=50} onClick={()=>toggleLearner(s.id)}>{s.name}<LibraryIcon name="plus"/></ArkButton>)}</div>
      {!addWorkplace&&addLearners.length>1&&<p role="status">{t("chooseWorkplaceForRoster")}</p>}
      {addGroup&&<p>{t("occurrenceOnlyRoster")}</p>}
     </section>}
    </>}
    <label><span><LibraryIcon name="timer"/>{t("duration")}</span>
     <ArkSelect className={field} value={addResolution} onChange={e=>setAddResolution(e.target.value as typeof addResolution)}>
       {(["inherit","specified","unspecified"] as const).map(x=><option key={x} value={x}>{durationText(x)}</option>)}
     </ArkSelect>
    </label>
    {addResolution==="specified"&&<label><span><LibraryIcon name="timer"/>{t("duration")}</span>
     <ArkSelect className={field} value={addDuration} onChange={e=>setAddDuration(Number(e.target.value))}>
      {[...new Set([...durationOptions,30,45,60,90].filter(x=>x>=15&&x<=480))]
       .sort((a,b)=>a-b).map(d=><option key={d} value={d}>{t("minutes",{count:d})}</option>)}
     </ArkSelect>
    </label>}
    <label><span><LibraryIcon name="calendar"/>{t("date")}</span>
     <ArkInput className={field} type="date" value={addDate} onChange={e=>{setAddDate(e.target.value);setAddDateEdited(true);if(addGroup)resetRoster()}}/>
    </label>
    <label><span><LibraryIcon name="clock"/>{t("localTime")}</span>
     <ArkInput className={field} type="time" value={addTime} onChange={e=>setAddTime(e.target.value)}/>
    </label>
   <div className="cal-location"><CoachingLocationFields icon={<LibraryIcon name="pin"/>} value={addLocation} onChange={setAddLocation} nullLabel="inherit"/></div>
   </div>
   <ArkButton className="cal-action"
    disabled={busy||(handoverEnabled&&(!addLearners.length||!!addGroup&&!addRoster||!addWorkplace&&addLearners.length>1))} onClick={handoverEnabled?addOccurrence:addPrivateSession}><LibraryIcon name="calendarPlus"/>{t("createSession")}</ArkButton>
  </div>}
  {detailMissing&&<p role="alert">{t("lessonLinkUnavailable")}</p>}
  {calendarStatus!=="ready"&&<p role="alert">{calendarStatus==="partial"?words.partial:words.unavailable}</p>}
  <div className="ccp-calendar-workspace">
  <div className="ccp-calendar-list-frame"><div className="ccp-calendar-list" data-view={view}>
   {days.map(date=><div key={date} data-calendar-date={date} data-empty={!byDay.get(date)?.length&&!eventsByDay.has(date)} className="ccp-calendar-day min-w-0">
    <RangeLink href={calendarHref(date,"day")} className="coach-day" aria-current={date===selectedDay?currentDate:undefined}
      onNavigate={event=>{event.preventDefault();goToDay(date,"day");}}
      aria-label={(date===todayInView?t("today")+", ":"")+new Intl.DateTimeFormat(uiLocale,{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"))}>
     <DayStamp date={date} locale={uiLocale} today={date===todayInView}/>
    </RangeLink>
    <span className="ccp-calendar-mobile-count">{((byDay.get(date)?.length??0)+(eventsByDay.get(date)?.length??0))||null}</span>
    <div className="coach-day-items">
    {eventsByDay.get(date)?.map(e=><Link key={e.id} href={"/events/"+e.id}
      className="block rounded-lg border border-accent/40 bg-accent/10 p-2 text-xs mb-2">
      <b>{t("event")}</b> {e.title}
    </Link>)}
    {(byDay.get(date)??[]).map(session=>{
     const state=session.projection?words.projected:session.status==="cancelled"?t("cancelled"):session.status==="completed"?t("completed"):session.status==="scheduled"?t("scheduled"):words.unknownStatus;
     const names=session.participants.map(p=>p.name+(p.isGroupGuest?" · "+t("lessonGuest"):"")).join(", ");
     const title=session.title;
     // Canonical recurrence titles are generic. Keep custom titles, including
     // imported studies, and make the roster the headline on default lessons.
     const generic=names&&(title==="Private lesson"||title==="Group lesson"||title===names);
     const subjectClass=generic?"sr-only":"coach-subject";
     const namesClass=generic?"coach-subject":"coach-roster";
     const stateClass=session.projection||session.status==="scheduled"?"sr-only":"coach-status";
     return <div key={session.id}
      data-calendar-session={session.projection?undefined:session.id} data-calendar-projection={session.projection?session.id:undefined} data-status={session.status} data-next-lesson={session.id===nextLesson?.id||undefined} className="ccp-calendar-record">
      <ArkButton className="coach-session" data-calendar-learner={session.participants[0]?.studentId}
       onPointerEnter={()=>learnerIntent.start(session.participants[0]?.studentId)} onPointerLeave={learnerIntent.cancel}
       onFocus={()=>learnerIntent.start(session.participants[0]?.studentId)} onBlur={learnerIntent.cancel}
       title={[title,names,state].filter(Boolean).join(" · ")} disabled={busy} onClick={()=>selectSession(session)} aria-pressed={open?.id===session.id}>
       <bdi>{formatLessonTime(session.starts_at,session.local_timezone||workplaceTimezones[session.workplace_id]||timezone)}</bdi>
       <bdi className={subjectClass} dir="auto">{title}</bdi>
       {names&&<bdi className={namesClass} dir="auto">{names}</bdi>}
       <span className="coach-duration">{t("minuteShort",{count:session.duration_minutes})}</span>
       <span className={stateClass}>{state}</span>
       {session.id===nextLesson?.id&&<span className="sr-only">{words.nextLesson}</span>}
      </ArkButton>
      <div className="ccp-calendar-row-actions">
       {session.projection?<ArkButton disabled={busy} title={words.book} aria-label={words.book} onClick={()=>bookProjection(session)}><LibraryIcon name="calendarPlus"/></ArkButton>:<>
       <ArkButton id={"lesson-attendance-"+session.id} disabled={busy} className="text-primary hover:underline"
        onClick={()=>openSession(session,"attendance")} title={t("attendance")} aria-label={t("attendance")}><LibraryIcon name="people"/></ArkButton>
       <ArkButton id={"lesson-notes-"+session.id} disabled={busy} className="text-primary hover:underline"
        onClick={()=>openSession(session,"notes")} title={t("notes")} aria-label={t("notes")}><LibraryIcon name="report"/></ArkButton>
       {session.status==="scheduled"&&<ArkButton disabled={busy}
        className="text-primary hover:underline"
        onClick={()=>openSession(session,"schedule")} title={t("moveCancel")} aria-label={t("moveCancel")}><LibraryIcon name="calendar"/></ArkButton>}</>}
      </div>
     </div>;
    })}
    </div>
   </div>)}
  {calendarStatus==="ready"&&!sessions.length&&!events.length&&<p className="p-3" role="status">{words.empty}</p>}
  </div></div>
  {open&&<div ref={detailRef} tabIndex={-1} role="dialog" aria-label={t("teachingSessionDetails")}
    className="ccp-calendar-detail min-w-0 border-s border-border ps-5 space-y-4">
   <div className="cal-hero">
    <DayStamp date={toLocalDateString(new Date(open.starts_at),zone)} locale={uiLocale}/>
    <div>
     <h2><bdi dir="auto">{open.title}</bdi></h2>
     <span className="cal-state" title={open.projection?words.projected:undefined}>
      <LibraryIcon name={stateIcon}/>
      {open.projection?words.notBooked:open.status==="scheduled"?t("scheduled"):open.status==="completed"?t("completed"):open.status==="cancelled"?t("cancelled"):words.unknownStatus}
     </span>
    </div>
    <ArkButton className="text-primary hover:underline text-sm" disabled={busy} onClick={closeDetail} title={t("close")} aria-label={t("close")}><LibraryIcon name="close"/></ArkButton>
   </div>
   {!open.projection&&<div className="cal-tabs">
    <ArkButton disabled={busy} aria-pressed={tab==="overview"} title={words.overview} aria-label={words.overview}
      onClick={()=>selectSession(sessions.find(row=>row.id===open.id)??open)}><LibraryIcon name="all"/><span>{words.overview}</span></ArkButton>
    {(["attendance","notes","schedule"] as const).map(x=><ArkButton key={x} disabled={busy} aria-pressed={tab===x}
      title={t(x)} aria-label={t(x)} onClick={()=>openSession(open,x)}>
      <LibraryIcon name={tabIcons[x]}/><span>{t(x)}</span>
    </ArkButton>)}
   </div>}
   {busy&&<p role="status">{words.loading}</p>}
   {!pendingRead&&tab!=="schedule"&&tab!=="overview"&&<label className="block text-sm">{t("frozenParticipant")}
    <ArkSelect className={field} value={selectedStudent} onChange={e=>{
     if(tab==="notes")loadNote(e.target.value,notes);
     else loadDecision(e.target.value,register);
    }}>
     {open.participants.map(p=><option key={p.studentId} value={p.studentId}>{p.name}</option>)}
    </ArkSelect>
   </label>}
   {pendingRead?null:tab==="overview"?<div className="cal-summary">
    <div className="cal-metrics">
     <div title={t("localTime")}><LibraryIcon name="clock"/><bdi>{formatLessonTime(open.starts_at,zone)}</bdi></div>
     <div title={t("duration")}><LibraryIcon name="timer"/><bdi>{t("minuteShort",{count:open.duration_minutes})}</bdi></div>
    </div>
    <div className="cal-place">
     <div><LibraryIcon name="venue"/><bdi dir="auto">{workplaceNames[open.workplace_id]??words.workplaceUnavailable}</bdi><small><bdi>{zone}</bdi></small></div>
     <dl>
      {open.planned_location?.kind&&open.planned_location.kind!=="unspecified"&&<div><dt title={t("plannedContext")}><LibraryIcon name="pin"/><span className="sr-only">{t("plannedContext")}</span></dt><dd><bdi>{locationText(open.planned_location.kind)}{open.planned_location.label?" · "+open.planned_location.label:""}</bdi></dd></div>}

     </dl>
    </div>
    {(open.status==="completed"||open.status==="cancelled")&&<SessionObservationsEditor key={open.id+":"+open.updated_at} session={open} onSaved={()=>{closeDetail();router.refresh();showToast(t("observationsSaved"));}}>
     <dl className="cal-observed">
      {open.status==="completed"&&<><div><dt className="inline font-medium">{t("observedContext")} </dt><dd className="inline"><bdi>{open.actual_location?.kind?locationText(open.actual_location.kind):t("unknownObservation")}{open.actual_location?.label?" · "+open.actual_location.label:""}</bdi>{open.actual_location_origin==="teacher_confirmed_planned"?" · "+t("confirmedPlanned"):""}</dd></div>
       <div><dt className="inline font-medium">{t("observedDuration")} </dt><dd className="inline">{open.actual_duration_minutes==null?t("unknownObservation"):t("minutes",{count:open.actual_duration_minutes})}{open.actual_duration_origin==="teacher_confirmed_planned"?" · "+t("confirmedPlanned"):""}</dd></div>
       <div><dt className="inline font-medium">{t("observedStart")} </dt><dd className="inline">{open.actual_starts_at?formatLessonTime(open.actual_starts_at,open.local_timezone):t("unknownObservation")}{open.actual_start_origin==="teacher_confirmed_planned"?" · "+t("confirmedPlanned"):""}</dd></div></>}
     </dl>
    </SessionObservationsEditor>}
    <section className="cal-people">
     <h3><LibraryIcon name="people"/>{open.projection?nav("students"):words.participants} <span className="text-muted">{open.participants.length}</span></h3>
     <ul className="divide-y divide-border">
      {open.participants.map((p,index)=><li key={p.studentId} className="flex flex-wrap gap-2 justify-between py-3">
       <RecordLink rank={index} student={{row:lessonPeople[index],peers:lessonPeople,lesson:{title:open.title,start:open.starts_at,zone,minutes:open.duration_minutes}}} className="cal-learner" href={"/students/"+p.studentId}><StudentInitials name={p.name}/><bdi dir="auto">{p.name}</bdi>{p.isGroupGuest&&<small>{t("lessonGuest")}</small>}<LibraryIcon name="next"/></RecordLink>
       {!open.projection&&<span className="text-muted">{p.attendanceStatus===null||p.attendanceStatus==="unmarked"?t("unmarked"):
        Object.prototype.hasOwnProperty.call(DECISIONS,p.attendanceStatus)?t(p.attendanceStatus as Decision):words.unknownStatus}</span>}
      </li>)}
     </ul>
    </section>
    {handoverEnabled&&<OccurrenceCombinationEditor key={"combine:"+open.id+":"+open.updated_at} anchor={open} sessions={sessions} nowIso={nowIso} onSaved={id=>{const day=toLocalDateString(new Date(open.starts_at),zone);setOpen(null);router.push(calendarHref(day,view)+"&session="+encodeURIComponent(id)+calendarDetailHash(id));router.refresh();showToast(t("combinationSaved"));}}/>}
    {handoverEnabled&&<OccurrenceRosterEditor key={open.id+":"+open.updated_at} session={open} students={students} onSaved={()=>{closeDetail();router.refresh();showToast(t("rosterSaved"));}}/>}
    {open.projection&&<ArkButton className="cal-action" disabled={busy} aria-label={words.book} title={words.book} onClick={()=>bookProjection(open)}><LibraryIcon name="calendarPlus"/>{words.bookShort}</ArkButton>}
    {handoverEnabled&&!open.projection&&open.status==="scheduled"&&Date.parse(open.starts_at)>=Date.parse(nowIso)&&<PreparationHandover key={open.id+":"+open.updated_at} sessionId={open.id} updatedAt={open.updated_at} timeZone={open.local_timezone||workplaceTimezones[open.workplace_id]||timezone} participants={open.participants.map(p=>({id:p.studentId,name:p.name}))}/>}
    {!open.projection&&open.status==="scheduled"&&Date.parse(open.starts_at)>=Date.parse(nowIso)&&<RecordLink rank={2} className="cal-action" href={"/dashboard?prepareSession="+open.id+"#lesson-preparation"}><LibraryIcon name="lesson"/>{words.prepare}</RecordLink>}
   </div>:tab==="attendance"?<div className="space-y-3">
    <label className="block text-sm">{t("decision")}
     <ArkSelect className={field} value={draftStatus??""}
      onChange={e=>{setDraftStatus((e.target.value||null) as Decision|null);setNotifyFamily(false);}}>
      <option value="">{t("unmarked")}</option>
      {Object.entries(DECISIONS).map(([v])=><option key={v} value={v}>{t(v as keyof typeof DECISIONS)}</option>)}
     </ArkSelect>
    </label>
    <label className="block text-sm">{t("teacherAttendanceNote")}
     <ArkTextarea className={field} rows={2} maxLength={5000} value={attendanceNote}
      onChange={e=>setAttendanceNote(e.target.value)}/>
    </label>
    {(draftStatus==="student_cancelled"||draftStatus==="teacher_cancelled")&&<label className="block text-sm">
     {t("cancellationReason")}
     <ArkTextarea className={field} rows={2} maxLength={1000} value={cancelReason}
      onChange={e=>setCancelReason(e.target.value)}/>
    </label>}
    {draftStatus==="student_cancelled"&&<label className="block text-sm">
     {t("verifiedNoticeTime")}
     <ArkInput type="datetime-local" className={field} value={noticeAt?
      new Date(new Date(noticeAt).getTime()-
       new Date(noticeAt).getTimezoneOffset()*60_000).toISOString().slice(0,16):""}
      onChange={e=>setNoticeAt(e.target.value?new Date(e.target.value).toISOString():"")}/>
    </label>}
    {(draftStatus==="present"||draftStatus==="late")&&<div className="space-y-3">
     <label className="block text-sm">{t("actualDelivery")}<ArkSelect className={field} value={actualMode} onChange={e=>{setActualMode(e.target.value);setProvider("");}}>
      {(["unknown","in_person","video","telephone","mixed","other"] as const).map(mode=><option key={mode} value={mode}>{t(`deliveryMode.${mode}` as const)}</option>)}
     </ArkSelect></label>
     <label className="block text-sm">{t("actualMinutes")}<ArkInput className={field} type="number" min="1" max="480" step="1" value={attendedMinutes}
      placeholder={t("unknownObservation")} onChange={e=>setAttendedMinutes(e.target.value)}/></label>
     {["video","telephone","mixed","other"].includes(actualMode)&&<label className="block text-sm">{t("actualProvider")}<ArkInput className={field} maxLength={120} value={provider} onChange={e=>setProvider(e.target.value)}/></label>}
     <label className="block text-sm">{t("privateLocationNote")}<ArkTextarea className={field} rows={2} maxLength={1000} value={privateLocationNote} onChange={e=>setPrivateLocationNote(e.target.value)}/></label>
     <label className="block text-sm">{t("leftEarly")}<ArkSelect className={field} value={EARLY_OPTIONS[leftEarly===null?0:leftEarly?1:2]} onChange={e=>setLeftEarly(e.target.value==="unknown"?null:e.target.value==="yes")}>{EARLY_OPTIONS.map((v,i)=><option key={v} value={v}>{t(i===0?"unknownObservation":i===1?"observedYes":"observedNo")}</option>)}</ArkSelect></label>
    </div>}
    {draftStatus==="teacher_cancelled"&&<div className="space-y-1">
     <label className="flex gap-2 items-start text-sm"><ArkInput type="checkbox" checked={notifyFamily} onChange={e=>setNotifyFamily(e.target.checked)}/>{t("attendanceNotifyContact")}</label>
     <p className="text-xs text-muted">{t("attendanceNoticeHelp")}</p>
    </div>}
    <ArkButton disabled={busy} onClick={saveAttendance}
     className="cal-action">
     {busy?t("saving"):t("saveAttendance")}
    </ArkButton>
    {register.length>1&&<div className="mt-4 border-t border-border pt-3 flex flex-wrap items-end gap-3">
     <label className="text-sm">{t("entireRoster")}
      <ArkSelect className={field} value={bulkDecision} onChange={e=>
       {setBulkDecision(e.target.value as typeof bulkDecision);setBulkNotify(false);}}>
       <option value="present">{t("present")}</option><option value="absent">{t("absentShort")}</option>
       <option value="teacher_cancelled">{t("teacher_cancelled")}</option>
      </ArkSelect></label>
     {bulkDecision==="teacher_cancelled"&&<label className="flex gap-2 items-start text-sm"><ArkInput type="checkbox" checked={bulkNotify} onChange={e=>setBulkNotify(e.target.checked)}/>{t("attendanceNotifyAll")}</label>}
     <ArkButton disabled={busy} onClick={bulkAttendance}
      className="rounded-lg border border-primary px-3 py-2 text-primary text-sm">
      {t("applyToAll",{count:register.length})}
     </ArkButton>
    </div>}
   </div>:tab==="notes"?<div className="space-y-3">
    <label className="block text-sm">{t("familyNote")}
     <ArkTextarea className={field} rows={3} maxLength={10000} value={body}
      onChange={e=>setBody(e.target.value)}/>
    </label>
    <label className="block text-sm">{t("privateNote")}
     <ArkTextarea className={field} rows={3} maxLength={10000} value={privateBody}
      onChange={e=>setPrivateBody(e.target.value)}/>
    </label>
    <label className="flex gap-2 items-center text-sm">
     <ArkInput type="checkbox" checked={shareWithContacts}
      onChange={e=>{setShareWithContacts(e.target.checked);if(!e.target.checked)setEmailContacts(false)}}/>
     {t("shareFamilyNote")}
    </label>
    {shareWithContacts&&<div>
     <label className="flex gap-2 items-center text-sm">
      <ArkInput type="checkbox" checked={emailContacts} aria-describedby="note-contact-email-hint"
       onChange={e=>setEmailContacts(e.target.checked)}/>
      {t("queueFamilyNoteEmail")}
     </label>
     <p id="note-contact-email-hint" className="mt-1 text-xs text-muted">{t("ambiguousContactEmailHint")}</p>
    </div>}
    <ArkButton disabled={busy} onClick={saveNotes}
     className="cal-action">
     {busy?t("saving"):t("saveNotes")}
    </ArkButton>
   </div>:<div className="space-y-3">
    <p className="text-xs text-muted">
     {t("rescheduleHint")}
    </p>
    <div className="grid sm:grid-cols-3 gap-3">
     <label className="text-sm">{t("date")}
      <ArkInput type="date" className={field} value={moveDate}
       onChange={e=>setMoveDate(e.target.value)}/></label>
     <label className="text-sm">{t("localTimeZone",{zone:open.local_timezone||workplaceTimezones[open.workplace_id]||timezone})}
      <ArkInput type="time" className={field} value={moveTime}
       onChange={e=>setMoveTime(e.target.value)}/></label>
     <label className="text-sm">{t("duration")}
      <ArkInput type="number" className={field} min={15} max={480}
       value={moveDuration} onChange={e=>setMoveDuration(Number(e.target.value))}/></label>
    </div>
    <label className="block text-sm">{t("rescheduleReason")}<ArkTextarea className={field} minLength={8} maxLength={1000} value={moveReason} onChange={e=>setMoveReason(e.target.value)}/></label>
    <div className="flex flex-wrap gap-3">
     <ArkButton disabled={busy||open.status!=="scheduled"||moveReason.trim().length<8} onClick={saveSchedule}
      className="cal-action">
      {t("saveSessionChanges")}
     </ArkButton>
     <ArkButton disabled={busy||open.status!=="scheduled"} onClick={cancelTeachingSession}
      className="rounded-lg border border-warning px-4 py-2 text-sm text-warning">
      {t("cancelTeachingSession")}
     </ArkButton>
    </div>
   </div>}
  </div>}
 </div>
 </div>;
}
