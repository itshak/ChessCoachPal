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
 if(!z.string().uuid().safeParse(id).success)notFound();
 const {db,user}=await teacherRenderAuth();
 if(!user)return null;
 const lesson=await sessionsDetails(db,user.id,id);
 if(!lesson)notFound();
 const [attendance,workplaces,context,notes,t,h,c,d,common,nav,locale]=await Promise.all([
  attendanceList(db,user.id,id),workplacesList(db,user.id),teacherRenderWorkplaceContext(),
  sessionNotesList(db,user.id,id).catch(()=>null),
  getTranslations("coaching"),getTranslations("lessonHistory"),getTranslations("calendar"),
  getTranslations("dashboard"),getTranslations("common"),getTranslations("nav"),getLocale(),
 ]);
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
 const lessonStatus=recordingStatus==="awaiting_recording"?h("awaitingRecording"):lesson.status==="scheduled"?h("scheduled"):lesson.status==="completed"?h("completed"):lesson.status==="cancelled"?h("cancelled"):common("unknown");
 const scheduleHref="/schedule?session="+encodeURIComponent(id)+"#lesson-notes-"+id;
 const prepareHref="/dashboard?prepareSession="+encodeURIComponent(id)+"#lesson-preparation";
 const closeHref="/coaching?"+new URLSearchParams({recordSession:id,recordWorkplace:context.selectedWorkplaceId??"all",guided:"1"});
 const complete=await getTranslations("lessonCompletion");
 const participantNames=(lesson.participants??[]).map(participant=>{
  const record=participant.students as unknown as {name:string}|{name:string}[]|null;
  return {id:participant.student_id,name:(Array.isArray(record)?record[0]:record)?.name??common("unknown")};
 });
 const start=new Date(lesson.starts_at);
 const date=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:lesson.sessionTimeZone}).format(start);
 const clock=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:lesson.sessionTimeZone}).format(start);
 const zone=d("dailyZone",{zone:lesson.sessionTimeZone});
 return <article className="ccp-lesson-detail max-w-3xl mx-auto min-w-0 text-base leading-relaxed space-y-5">
  <Link href="/coaching" className="inline-flex min-h-11 items-center text-primary">{nav("lessons")}</Link>
  <header className="border-b border-border pb-5 space-y-3">
   <div className="flex flex-wrap gap-2 items-start justify-between">
    <h1 className="text-2xl font-semibold break-words"><bdi dir="auto">{lesson.title}</bdi></h1>
    <span className="ccp-status rounded-lg border border-border px-3 py-1 text-sm" data-recording-status={recordingStatus} data-tone={recordingTone}>{lessonStatus}</span>
   </div>
   <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
    <time dateTime={lesson.starts_at}>{date}</time>
    <bdi dir="auto">{workspace?.name??common("unknown")}</bdi>
    <span className="text-sm" title={zone}><span className="sr-only">{zone}</span><bdi aria-hidden="true">{lesson.sessionTimeZone}</bdi></span>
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
   <div className="flex flex-wrap gap-2">
    {inContext&&scheduled&&starts>=now&&<Link href={prepareHref} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-semibold text-on-primary">{d("dailyPrepareOpen",{title:lesson.title})}</Link>}
    {inContext&&scheduled&&ended&&<Link href={closeHref} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-semibold text-on-primary">{complete("complete")}</Link>}

   </div>
  </header>
  <section aria-label={t("sessionAttendance")} className="border-b border-border pb-5 space-y-3">
   <h2 className="text-lg font-semibold">{t("sessionAttendance")}</h2>
   {!lesson.participants?.length?<p className="text-muted">{t("noParticipants")}</p>:<ul className="space-y-2">
    {lesson.participants.map(participant=>{
     const record=participant.students as unknown as {name:string}|{name:string}[]|null;
     const name=(Array.isArray(record)?record[0]:record)?.name??common("unknown");
     const decision=decisions.get(participant.student_id);
     return <li key={participant.student_id} className="border-b border-border py-3 space-y-2">
      <div className="flex flex-wrap gap-2 justify-between items-center">
       <Link href={"/students/"+participant.student_id} className="font-semibold text-primary"><bdi dir="auto">{name}</bdi></Link>
       <span className="rounded-md border border-border px-2 py-1 text-sm">{status(decision?.status??"unmarked")}</span>
      </div>
      {decision?.note&&<div className="border-s-2 border-border ps-3">
       <p className="text-sm font-medium text-muted">{c("teacherAttendanceNote")}</p>
       <p className="whitespace-pre-wrap break-words" dir="auto">{decision.note}</p>
      </div>}
     </li>;
    })}
   </ul>}
  </section>
  {lesson.lesson_note?.trim()&&<section className="ccp-session-note" aria-label={t("sharedNote")}>
   <h2 className="text-sm font-semibold text-muted">{t("sharedNote")}</h2>
   <p className="whitespace-pre-wrap break-words" dir="auto">{lesson.lesson_note}</p>
  </section>}
  {workspaceSchemaCandidateEnabled()&&<LessonHandoverPanel key={id} sessionId={id} updatedAt={lesson.updated_at} canWrite={lesson.status!=="cancelled"} wholeScope={lesson.roster_mode==="standard"} participants={participantNames} timezone={lesson.sessionTimeZone}/>}
  <LessonNotesReadout scheduleHref={scheduleHref} key={id} sessionId={id} initialNotes={notes} participants={participantNames}/>
 </article>;
}
