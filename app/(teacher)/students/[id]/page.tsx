import {cache,Suspense} from "react";
import "../profile.css";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {StudentCustomRatings} from "@/components/teacher/StudentCustomRatings";
import {StudentDatedJournal} from "@/components/teacher/StudentDatedJournal";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {teacherStudentStrengthSummaries} from "@/lib/server/student-profile-service";
import {skillAssessmentMax,studentSkillAssessmentsComplete} from "@/lib/server/teacher-skills-service";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {StudentKeyboardScope} from "@/components/teacher/StudentKeyboardScope";
import {StudentRecentCoaching} from "@/components/teacher/StudentRecentCoaching";
import {TrainingHomeworkPanel} from "@/components/teacher/TrainingHomeworkPanel";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {StudentStrength,StudentRating} from "@/components/teacher/StudentOverviewInstruments";
import {Disclosure} from "@/components/ui/disclosure";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import type { Metadata } from "next";
import {getLocale,getTranslations} from "next-intl/server";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
import Link from "next/link";
import { notFound } from "next/navigation";
import {LearnerReportPreviewPanel} from "@/components/teacher/LearnerReportPreviewPanel";
import {LearnerEvidencePanel} from "@/components/teacher/LearnerEvidencePanel";
import {learnerEvidenceSchema,teacherLearnerEvidence} from "@/lib/server/learner-evidence";
import { ChessLearningPanel } from "@/components/teacher/ChessLearningPanel";
import { MaterialHistoryPanel } from "@/components/teacher/MaterialHistoryPanel";
import { StudentTrainingPlansPanel } from "@/components/teacher/StudentTrainingPlansPanel";
import { ArchiveStudentButton } from "@/components/teacher/ArchiveStudentButton";
import { RemoveStudentButton } from "@/components/teacher/RemoveStudentButton";
import { StudentNotesEditor } from "@/components/teacher/StudentNotesEditor";
import { StudentLessonNotes } from "@/components/teacher/StudentLessonNotes";
import { StudentInfoCard } from "@/components/teacher/StudentInfoCard";
import { StudentChessProfileEditor } from "@/components/teacher/StudentChessProfileEditor";
import { StudentContactsPanel } from "@/components/teacher/StudentContactsPanel";
import {StudentBillingAssignmentsPanel} from "@/components/teacher/StudentBillingAssignmentsPanel";
import {StudentPortalSharingPanel} from "@/components/teacher/StudentPortalSharingPanel";
import { StudentAutomaticRatingsPanel } from "@/components/teacher/StudentAutomaticRatingsPanel";
import { StudentRatingHistoryPanel } from "@/components/teacher/StudentRatingHistoryPanel";
import { StudentFederationsPanel } from "@/components/teacher/StudentFederationsPanel";
import { UnifiedLessonHistoryPanel } from "@/components/teacher/UnifiedLessonHistoryPanel";
import { CoachBriefingPanel } from "@/components/teacher/CoachBriefingPanel";
import { EditableStudentName } from "@/components/teacher/EditableStudentName";
import { SkillsPanel } from "@/components/teacher/skills/SkillsPanel";
import {NativeDefaultsEditor} from "@/components/teacher/NativeDefaultsEditor";
import {NativeCreditEditor} from "@/components/teacher/NativeTermsEditors";
import { readDimensions } from "@/lib/server/skills";
import { getPolicy } from "@/lib/server/scheduling";
import {studentCurrentWorkplaces} from "@/lib/server/workplace-student-scope";
import { addDays,oneToOne, toLocalDateString } from "@/lib/schedule";
import {StudentDirectory,directoryData} from "../StudentDirectory";
import {NextStudentLesson} from "./NextStudentLesson";

// Shared only within the current authenticated render, including metadata.
const profileRow=cache(async(id:string)=>{
  // PostgreSQL accepts historic UUID versions/variants. This is only an owned read.
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return null;
  const {db,user}=await teacherRenderAuth();
  if(!user)return null;
  const {data,error}=await db.from("students").select("*").eq("id",id).eq("teacher_id",user.id).maybeSingle();
  if(error)throw new Error("Student profile unavailable");
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const t=await getTranslations("studentDetail");
  const data=await profileRow(id);
  return { title: data?.name ?? t("student") };
}

export default async function StudentDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{show?:string;q?:string}> }) {
  const { id } = await params;
  const [t,{db:supabase,user},rosterParams]=await Promise.all([
    getTranslations("studentDetail"),teacherRenderAuth(),searchParams,
  ]);
  if (!user) return null;
  const owner=user.id;

  const query=typeof rosterParams.q==="string"?rosterParams.q.slice(0,80):"";
  // Start the directory context in parallel with identity resolution.
  // directoryData reuses the request-local result and owns its failure UI.
  void teacherRenderWorkplaceContext().catch(()=>undefined);
  const profile=profileRow(id);
  const policyRead=getPolicy(supabase,owner);
  // The roster/identity must not wait for journal pagination, attendance
  // reports, workplace histories or next-lesson preparation.
  // Edits change updated_at independently of the lesson date. Walk an immutable
  // ID cursor before projecting in each lesson's own timezone.
  async function lessonHistory(){
    const batch=(after?:string)=>{
      const query=supabase.from("session_notes").select(
        "id,session_id,body,private_body,shared_with_contacts,emailed_at,updated_at,teaching_sessions!session_notes_session_teacher_fkey(starts_at,local_timezone,title)"
      ).eq("teacher_id",owner).eq("student_id",id).order("id").limit(250);
      return after?query.gt("id",after):query;
    };
    const first=await batch();
    if(!first.data)return {data:null,partial:true};
    const rows=[...first.data];
    while(rows.length%250===0&&rows.length>0){
      const page=await batch(rows[rows.length-1].id);
      if(!page.data)return {data:rows,partial:true};
      if(!page.data.length)break;
      if(rows.length>=5000)return {data:rows,partial:true};
      rows.push(...page.data);
    }
    return {data:rows,partial:false};
  }

  const evidence=learnerEvidenceSchema.safeParse({studentId:id}).success
    ? teacherLearnerEvidence(supabase,owner,{studentId:id}).catch(()=>null) : Promise.resolve(null);
  const workplaces=studentCurrentWorkplaces(supabase,owner,id);
  const skillsRead=Promise.all([
    readDimensions(supabase,owner),
    studentSkillAssessmentsComplete(supabase,owner,id).catch(()=>null),
  ]);
  const notesRead=lessonHistory();
  const directory=profile.then(student=>{
    if(!student)return;
    const archived=(rosterParams.show??(student.archived_at?"archived":""))==="archived";
    return directoryData(archived,query.trim());
  });
  // The report chooser is independent of opening or editing the learner.
  const reportWorkplaces=Promise.resolve(supabase.from("workplaces").select("id,name").eq("teacher_id",owner).order("name"))
    .then(({data,error})=>error?null:data);
  const [student,policy,strengthSummary] = await Promise.all([
    profile,policyRead,
    workspaceSchemaCandidateEnabled()?teacherStudentStrengthSummaries(supabase,[id]).then(rows=>rows.get(id)).catch(()=>undefined):undefined,
    directory,
  ]);
  if (!student) notFound();
  const common=await getTranslations("common");
  const waiting=<div role="status" className="sd-stream"><span className="sd-pending"/><span className="sr-only">{common("loading")}</span></div>;
  const skills=await getTranslations("skills");
  const journalEntries=Promise.all([notesRead,skillsRead]).then(([{data:lessonNoteRows,partial:lessonPartial},[dimensions,assessments]])=>{
  const lessonNotes=(lessonNoteRows??[]).flatMap(row=>{
    const session=oneToOne(row.teaching_sessions as
      {starts_at:string;local_timezone:string|null;title:string}|
      {starts_at:string;local_timezone:string|null;title:string}[]|null);
    if(!session||!(row.body?.trim()||row.private_body?.trim()))return [];
    return [{
      id:row.id,sessionId:row.session_id,title:session.title,body:row.body??"",privateBody:row.private_body??"",
      sharedWithContacts:row.shared_with_contacts,emailedAt:row.emailed_at,
      lessonDate:toLocalDateString(new Date(session.starts_at),
        session.local_timezone||policy.timezone),
      updatedAt:row.updated_at,
    }];
  });

  const skillNames=new Map(dimensions.map(d=>[d.id,d.systemKey?skills(`system.${d.systemKey}` as const):d.name]));
  const journalProgressNotes=(assessments??[]).filter(a=>a.note?.trim()).map(a=>({id:a.id,date:a.assessed_on,title:skillNames.get(a.dimension_id)??"",note:a.note??""}));
  return workspaceSchemaCandidateEnabled()?
 <StudentDatedJournal key={id} studentId={id} timeZone={policy.timezone} notes={lessonNotes} progressNotes={journalProgressNotes} partial={lessonPartial} unavailable={lessonNoteRows===null||assessments===null}/>:
 <StudentLessonNotes key={id} studentId={id} timeZone={policy.timezone} notes={lessonNotes} progressNotes={journalProgressNotes} partial={lessonPartial} unavailable={lessonNoteRows===null||assessments===null}/>;
  });
  const today=toLocalDateString(new Date(),policy.timezone);
  const initialHistoryRange=calendarDateRangeLabel(await getLocale(),addDays(today,-30),today);
  const directoryParams={show: rosterParams.show ?? (student.archived_at ? "archived" : undefined), q:query};
  const backQuery=new URLSearchParams();
  if(directoryParams.show==="archived")backQuery.set("show","archived");
  if(directoryParams.q)backQuery.set("q",directoryParams.q);
  const backHref="/students"+(backQuery.size?"?"+backQuery.toString():"")+"#student-row-"+id;
  const st=await getTranslations("students");


  const v=await getTranslations("workspaceViews");
  const journal=await getTranslations("studentJournal");
  const nav=await getTranslations("nav");
  const defaults=await getTranslations("nativeDefaults");
  return (
    <StudentKeyboardScope selectedId={id} backHref={backHref}
      detail={<article data-student-detail className="min-w-0 text-base leading-relaxed">
      <header className="sd-head">
      <div className="ccp-student-hero">
        <Link href={backHref} className="sd-back" title={t("back")} aria-label={t("back")}><LibraryIcon name="previous"/></Link>
        <StudentInitials name={student.name} large/>
        <div className="min-w-0 flex-1">
          <EditableStudentName key={id} studentId={id} initialName={student.name} initialAliases={student.name_aliases??[]} updatedAt={student.updated_at}>
            <StudentInfoCard studentId={id} initialLevel={student.level??null} initialBirthdate={student.birthdate??null} initialPracticeStartDate={student.practice_start_date??null} createdAt={student.created_at}/>
          </EditableStudentName>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {student.archived_at&&<span>{st("archived")}</span>}
            {student.level&&<bdi dir="auto" className="min-w-0 break-words [overflow-wrap:anywhere]">{student.level}</bdi>}
            <Suspense fallback={null}>{workplaces.then(rows=>rows.map(w=><bdi dir="auto" key={w.id}>{w.name}</bdi>))}</Suspense>
          </div>
        </div>
      </div>
      <Disclosure label={<span className="ccp-student-symbol-button" title={t("manageStudent")}><span className="sr-only">{t("manageStudent")}</span><svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M5 12h.01 M12 12h.01 M19 12h.01"/></svg></span>} className="ccp-student-manage" triggerClassName="text-sm">
        <div className="flex flex-wrap gap-2 pb-3"><ArchiveStudentButton studentId={id} studentName={student.name} archived={Boolean(student.archived_at)}/><RemoveStudentButton studentId={id} studentName={student.name}/></div>
      </Disclosure>
      <div className="ccp-student-instruments">
        <StudentStrength key={id} studentId={id} initial={student.strength} updatedAt={student.updated_at} summary={strengthSummary} candidate={workspaceSchemaCandidateEnabled()}/>
        <StudentRating provider="Lichess" value={student.lichess_rating} ratings={student.chess_ratings}/>
        <StudentRating provider="Chess.com" value={student.chesscom_rating} ratings={student.chess_ratings}/>
        <Suspense fallback={<div className="ccp-student-v3-tile"><LibraryIcon name="lesson"/></div>}>
         {evidence.then(learnerEvidence=>(
        <a href="#learner-evidence" className="ccp-student-v3-tile" title={t("completedRecords")} aria-label={t("completedRecords")+": "+(learnerEvidence?.completed.total??"—")}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5 M8 15l3 3 5-5"/></svg>
          <strong>{learnerEvidence?.completed.total??"—"}</strong>
        </a>
         ))}
        </Suspense>
      </div>
      </header>
<WorkspaceViews label={st("profile")} views={[
{id:"student-overview",label:v("overview"),icon:"overview",aliases:["learner-evidence"],content:<>
<Suspense fallback={waiting}>
 <StudentRecentCoaching db={supabase} teacherId={owner} studentId={id} evidence={evidence} archived={Boolean(student.archived_at)}/>
{!student.archived_at&&<NextStudentLesson db={supabase} teacherId={owner} studentId={id} timezone={policy.timezone}/>}
<CoachBriefingPanel key={id} studentId={id} />
{evidence.then(learnerEvidence=><LearnerEvidencePanel evidence={learnerEvidence}/>)}</Suspense>

</>},
{id:"student-learning",label:nav("lessons"),icon:"lessons",content:<>
<UnifiedLessonHistoryPanel key={id} fixedStudentId={id} initialDate={today} initialRange={initialHistoryRange}/>
</>},
{id:"student-materials",label:t("materialsShort"),icon:"materials",content:<><MaterialHistoryPanel fixedStudentId={id}/><TrainingHomeworkPanel fixedStudentId={id}/></>},
{id:"student-ratings",label:st("chessProfile"),icon:"ratings",aliases:["automatic-ratings"],content:<>
<StudentRatingHistoryPanel key={id} studentId={id} handles={{lichess:student.lichess_username,chesscom:student.chesscom_username}} updatedAt={student.updated_at}/>
      <StudentAutomaticRatingsPanel key={id+":"+student.lichess_username+":"+student.chesscom_username} studentId={id}/>
      <StudentFederationsPanel studentId={id} />
      {workspaceSchemaCandidateEnabled()&&<StudentCustomRatings key={id} studentId={id} today={today}/>}
</>},
{id:"student-relationships",label:t("contacts"),icon:"contacts",secondary:true,aliases:["student-contacts"],content:<>
<StudentContactsPanel studentId={id} />
      <Suspense fallback={waiting}>{workplaces.then(sharingWorkplaces=><>
      <StudentBillingAssignmentsPanel studentId={id} workplaces={sharingWorkplaces}/>
      <StudentPortalSharingPanel studentId={id} workplaces={sharingWorkplaces} timeZone={policy.timezone}/>
      </>)}</Suspense>
</>},
{id:"student-finance",label:t("financeShort"),icon:"finance",secondary:true,content:<>
<NativeCreditEditor key={id} studentId={id} archived={!!student.archived_at}/>
{!student.archived_at&&<Disclosure inlineRecord className="sp-tool" label={<><LibraryIcon name="clock"/>{defaults("shortTitle")}</>}>
 <NativeDefaultsEditor key={"defaults:"+id} studentId={id}/>
</Disclosure>}
</>},
{id:"student-progress",label:skills("title"),icon:"progress",aliases:["student-skills"],content:<>

      <div className="sp-skills">
        <Suspense fallback={waiting}>{skillsRead.then(([dimensions,assessments])=>
        <SkillsPanel studentId={id} dimensions={dimensions} assessments={assessments ?? []} max={skillAssessmentMax()} unavailable={assessments===null} />
        )}</Suspense>
      </div>
      <StudentChessProfileEditor key={id}
        studentId={id}
        initialAliases={student.name_aliases ?? []}
        initialStrength={student.strength ?? null}
        initialLichessUsername={student.lichess_username ?? null}
        initialChesscomUsername={student.chesscom_username ?? null}
        initialLichessRating={student.lichess_rating ?? null}
        initialChesscomRating={student.chesscom_rating ?? null}
        initialGoals={student.chess_goals ?? ""}
        initialRatings={student.chess_ratings ?? {}}
      />
      <ChessLearningPanel fixedStudentId={id} />
      <StudentTrainingPlansPanel studentId={id} />
</>},
{id:"student-journal",label:journal("journal"),icon:"journal",content:<>

{(!workspaceSchemaCandidateEnabled()||student.teacher_notes?.trim())&&<StudentNotesEditor key={"notes:"+id} studentId={id} updatedAt={student.updated_at} initialNotes={student.teacher_notes??""} legacy={workspaceSchemaCandidateEnabled()}/>}
<Suspense fallback={waiting}>{journalEntries}</Suspense>
</>},
{id:"student-reports",label:nav("reports"),icon:"reports",secondary:true,content:<>
<Suspense fallback={waiting}>{reportWorkplaces.then(rows=>rows?<LearnerReportPreviewPanel studentId={id} workplaces={rows}/>:<p role="alert" className="text-error">{common("error")}</p>)}</Suspense>
</>}
]}/>      </article>}>
      <StudentDirectory searchParams={Promise.resolve(directoryParams)} selectedId={id}/>
    </StudentKeyboardScope>
  );
}
