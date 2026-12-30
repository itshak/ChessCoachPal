import {RecordLink} from "@/components/ui/record-link";
import {displayTimeZone} from "@/lib/calendar-display";
import {LessonDate,LessonPlanLinks} from "@/components/teacher/LessonOverview";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import Link from "next/link";
import {notFound} from "next/navigation";
import {getLocale,getTranslations} from "next-intl/server";
import {z} from "zod";
import {sessionsDetails,attendanceList,workplacesList} from "@/lib/server/coach-service";
import {sessionNotesList} from "@/lib/server/canonical-session-notes";
import {lessonRecordingStatus} from "@/lib/unified-lesson-history";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {LessonHandoverPanel} from "@/components/teacher/LessonHandoverPanel";
import "./lesson-detail.css";
import {LessonNotesReadout} from "./LessonNotesReadout";

const serverNowMs=()=>new Date().getTime();

export async function generateMetadata(){
 const t=await getTranslations("coaching");return {title:t("sessions")};
}

export default async function LessonDetailPage({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();
 const canonicalId=z.string().uuid().safeParse(id).success;
 const {db,user}=await teacherRenderAuth();
 if(!user)return null;
 // Each service independently checks ownership. Preserve the lesson's 404
 // even if its register also reports missing during the concurrent read.
 const [lesson,register,workplaces,context,notes,t,h,c,d,common,nav,locale]=await Promise.all([
  sessionsDetails(db,user.id,id),
  attendanceList(db,user.id,id,{storedHistoryId:!canonicalId}).then(rows=>({ok:true as const,rows}),error=>({ok:false as const,error})),
  workplacesList(db,user.id),teacherRenderWorkplaceContext(),
  sessionNotesList(db,user.id,id).catch(()=>null),
  getTranslations("coaching"),getTranslations("lessonHistory"),getTranslations("calendar"),
  getTranslations("dashboard"),getTranslations("common"),getTranslations("nav"),getLocale(),
 ]);
 if(!lesson)notFound();
 if(!register.ok)throw register.error;
 const attendance=register.rows;
 const workspace=workplaces.find(w=>w.id===lesson.workplace_id);
 const inContext=!context.selectedWorkplaceId||context.selectedWorkplaceId===lesson.workplace_id;
 const starts=Date.parse(lesson.starts_at),now=serverNowMs();
 const ended=starts+lesson.duration_minutes*60000<=now;
 const scheduled=lesson.status==="scheduled";
 const decisions=new Map(attendance.map(row=>[row.student_id,row]));
 const status=(value:string)=>{
  switch(value){
   case "present":case "absent":case "late":case "excused":return t(value);
   case "student_cancelled":return c("student_cancelled");
   case "teacher_cancelled":return c("teacher_cancelled");
   case "unmarked":return c("unmarked");
   default:return common("unknown");
  }
 };
 const recordingStatus=lessonRecordingStatus(lesson.status,lesson.starts_at,lesson.duration_minutes,now);
 const recordingTone=recordingStatus==="awaiting_recording"?"error":undefined;
 const lessonStatus=recordingStatus==="awaiting_recording"?h("awaitingRecording"):lesson.status==="scheduled"?h("scheduled"):lesson.status==="completed"?h("completed"):lesson.status==="cancelled"?h("cancelled"):lesson.status==="superseded"?h("superseded"):common("unknown");
 const scheduleHref="/schedule?session="+encodeURIComponent(id)+"#lesson-notes-"+id;
 const prepareHref="/dashboard?prepareSession="+encodeURIComponent(id)+"#lesson-preparation";
 const closeHref="/coaching?"+new URLSearchParams({recordSession:id,recordWorkplace:context.selectedWorkplaceId??"all",guided:"1"});
 const complete=await getTranslations("lessonCompletion");
 const participantNames=(lesson.participants??[]).map(participant=>{
  const record=participant.students as unknown as {name:string}|{name:string}[]|null;
  return {id:participant.student_id,name:(Array.isArray(record)?record[0]:record)?.name??common("unknown")};
 });
 const start=new Date(lesson.starts_at);
 const clock=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:lesson.sessionTimeZone}).format(start);
 const zone=d("dailyZone",{zone:lesson.sessionTimeZone});
 return <article className="ccp-lesson-detail ls-record">
  <header>
   <div className="ls-identity">
    <Link href="/coaching" className="ls-icon ls-back" title={nav("lessons")} aria-label={nav("lessons")}><LibraryIcon name="previous"/></Link>
    <LessonDate start={lesson.starts_at} zone={lesson.sessionTimeZone}/>
    <div className="ls-record-name">
     <h1><bdi dir="auto">{lesson.title}</bdi></h1>
     <div className="ls-sub"><bdi dir="auto">{workspace?.name??common("unknown")}</bdi>
      <bdi title={zone}><span className="sr-only">{zone}</span><span aria-hidden="true">{displayTimeZone(locale,lesson.sessionTimeZone,start)}</span></bdi>
      <span className="ls-state" data-state={recordingStatus} data-recording-status={recordingStatus} data-tone={recordingTone}>{lessonStatus}</span>
     </div>
    </div>
    <div className="ls-actions">
     {canonicalId&&inContext&&scheduled&&starts>=now&&<RecordLink rank={2} href={prepareHref} aria-label={d("dailyPrepareOpen",{title:lesson.title})} className="ls-primary"><LibraryIcon name="study_chapter"/>{h("prepareAction")}</RecordLink>}
     {canonicalId&&inContext&&scheduled&&ended&&<Link href={closeHref} className="ls-primary" aria-label={complete("complete")}><LibraryIcon name="pencil"/>{h("reviewAction")}</Link>}
     {canonicalId&&<Link href={scheduleHref} title={nav("calendar")} aria-label={nav("calendar")} className="ls-icon"><LibraryIcon name="lesson"/></Link>}
    </div>
   </div>
   <div className="ccp-session-metrics">
    <div>
     <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
     <time dir="ltr" dateTime={lesson.starts_at}>{clock}</time>
    </div>
    <div>
     <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v4m0 4v4l3 2m3-8 2-2"/></svg>
     <span>{h("minutes",{count:lesson.duration_minutes})}</span>
    </div>
    <div>
     <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>
     <span aria-hidden="true">{participantNames.length}</span><span className="sr-only">{h("students",{count:participantNames.length})}</span>
    </div>
   </div>
  </header>
  {!canonicalId&&<p role="status" className="text-sm text-muted">{h("legacyReadOnly")}</p>}
  {lesson.status==="superseded"?<section className="ls-card space-y-3" aria-label={h("superseded")}><p>{h("supersededExplanation")}</p>
   {lesson.superseded_by_session_id&&<Link href={"/coaching/lessons/"+lesson.superseded_by_session_id} className="ls-primary">{h("openCombinedLesson")}</Link>}
   <ul>{participantNames.map(person=><li key={person.id}><bdi>{person.name}</bdi></li>)}</ul>
  </section>:<><div className="ls-record-grid">
  <section aria-label={t("sessionAttendance")} className="ls-card ls-attendance">
   <h2><LibraryIcon name="people"/>{t("sessionAttendance")}</h2>
   {!lesson.participants?.length?<p className="text-muted">{t("noParticipants")}</p>:<ul className="space-y-2">
    {lesson.participants.map((participant,index)=>{
     const record=participant.students as unknown as {name:string}|{name:string}[]|null;
     const name=(Array.isArray(record)?record[0]:record)?.name??common("unknown");
     const decision=decisions.get(participant.student_id);
     return <li key={participant.student_id} className="ls-attendance-line">
      <div className="flex flex-wrap gap-2 justify-between items-center">
       <RecordLink rank={index} student={{row:participantNames[index],peers:participantNames,lesson:{title:lesson.title,start:lesson.starts_at,zone:lesson.sessionTimeZone,minutes:lesson.duration_minutes}}} href={"/students/"+participant.student_id} className="ls-person"><span className="ls-avatar" aria-hidden="true">{Array.from(name)[0]}</span><bdi dir="auto">{name}</bdi></RecordLink>
       <span className="ls-decision" data-decision={decision?.status??"unmarked"}>{status(decision?.status??"unmarked")}</span>
      </div>
      {decision?.note&&<div className="border-s-2 border-border ps-3">
       <p className="text-sm font-medium text-muted">{c("teacherAttendanceNote")}</p>
       <p className="whitespace-pre-wrap break-words" dir="auto">{decision.note}</p>
      </div>}
     </li>;
    })}
   </ul>}
  </section>
  <div className="ls-notes">
  {canonicalId&&<LessonPlanLinks key={"plan:"+id} sessionId={id}/>}
  {lesson.lesson_note?.trim()&&<section className="ccp-session-note" aria-label={t("sharedNote")}>
   <h2 className="text-sm font-semibold text-muted">{t("sharedNote")}</h2>
   <p className="whitespace-pre-wrap break-words" dir="auto">{lesson.lesson_note}</p>
  </section>}
  <LessonNotesReadout scheduleHref={scheduleHref} key={id} sessionId={id} initialNotes={notes} participants={participantNames} readOnly={!canonicalId}/>
  </div></div>
  {canonicalId&&workspaceSchemaCandidateEnabled()&&<LessonHandoverPanel key={id} sessionId={id} updatedAt={lesson.updated_at} canWrite={lesson.status!=="cancelled"} wholeScope={lesson.roster_mode==="standard"} participants={participantNames} timezone={lesson.sessionTimeZone}/>}
 </>}</article>;
}
