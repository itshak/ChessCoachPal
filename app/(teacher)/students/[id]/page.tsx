import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {StudentStrength,StudentRating} from "@/components/teacher/StudentOverviewInstruments";
import {Disclosure} from "@/components/ui/disclosure";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import type { Metadata } from "next";
import {getTranslations} from "next-intl/server";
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
import { getOrSeedDimensions } from "@/lib/server/skills";
import { getPolicy } from "@/lib/server/scheduling";
import {studentCurrentWorkplaces} from "@/lib/server/workplace-student-scope";
import { oneToOne, toLocalDateString } from "@/lib/schedule";
import {StudentDirectory} from "../StudentDirectory";
import {RouteMasterDetail} from "@/components/ui/workspace-layout";
import {NextStudentLesson} from "./NextStudentLesson";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const t=await getTranslations("studentDetail");
  const {db:supabase,user}=await teacherRenderAuth();
  if (!user) return { title: t("student") };
  const { data } = await supabase.from("students").select("name").eq("id", id).eq("teacher_id", user.id).maybeSingle();
  return { title: data?.name ?? t("student") };
}

export default async function StudentDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{show?:string;q?:string}> }) {
  const { id } = await params;
  const t=await getTranslations("studentDetail");
  const {db:supabase,user}=await teacherRenderAuth();
  if (!user) return null;

  const [
    { data: student },
    dimensions,
    { data: assessments },
    learnerEvidence,
    { data: lessonNoteRows },
    policy,
  ] = await Promise.all([
    supabase.from("students").select("*")
      .eq("id", id).eq("teacher_id", user.id).single(),
    getOrSeedDimensions(supabase, user.id),
    supabase.from("skill_assessments").select("id, dimension_id, rating, assessed_on, created_at")
      .eq("student_id", id).order("assessed_on").order("created_at"),
    learnerEvidenceSchema.safeParse({studentId:id}).success
      ? teacherLearnerEvidence(supabase,user.id,{studentId:id}).catch(()=>null) : Promise.resolve(null),
    supabase.from("session_notes").select(
      "id,body,private_body,shared_with_contacts,emailed_at,updated_at,teaching_sessions!session_notes_session_teacher_fkey(starts_at,local_timezone)"
    ).eq("teacher_id",user.id).eq("student_id",id)
     .order("updated_at",{ascending:false}).limit(100),
    getPolicy(supabase, user.id),
  ]);
  if (!student) notFound();

  const lessonNotes=(lessonNoteRows??[]).flatMap(row=>{
    const session=oneToOne(row.teaching_sessions as
      {starts_at:string;local_timezone:string|null}|
      {starts_at:string;local_timezone:string|null}[]|null);
    if(!session||!(row.body?.trim()||row.private_body?.trim()))return [];
    return [{
      id:row.id,body:row.body??"",privateBody:row.private_body??"",
      sharedWithContacts:row.shared_with_contacts,emailedAt:row.emailed_at,
      lessonDate:toLocalDateString(new Date(session.starts_at),
        session.local_timezone||policy.timezone),
      updatedAt:row.updated_at,
    }];
  });

  const today=toLocalDateString(new Date(),policy.timezone);
  const [sharingWorkplaces,{data:workplaceRows}]=await Promise.all([
    studentCurrentWorkplaces(supabase,user.id,id),
    supabase.from("workplaces").select("id,name").eq("teacher_id",user.id).order("name"),
  ]);
  const rosterParams=await searchParams;
  const directoryParams={show: rosterParams.show ?? (student.archived_at ? "archived" : undefined), q: typeof rosterParams.q==="string" ? rosterParams.q.slice(0,80) : undefined};
  const backQuery=new URLSearchParams();
  if(directoryParams.show==="archived")backQuery.set("show","archived");
  if(directoryParams.q)backQuery.set("q",directoryParams.q);
  const backHref="/students"+(backQuery.size?"?"+backQuery.toString():"")+"#student-row-"+id;
  const st=await getTranslations("students");

  const history=await getTranslations("lessonHistory");

  const v=await getTranslations("workspaceViews");
  const nav=await getTranslations("nav");
  return (
    <div className="ccp-student-workspace">
      <RouteMasterDetail key={id} masterLabel={st("title")} detailLabel={st("profile")} mobileDetail={true} backHref={backHref} showMobileBack={false}
      master={<StudentDirectory searchParams={Promise.resolve(directoryParams)} selectedId={id}/>}
      detail={<article className="min-w-0 text-base leading-relaxed">
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 mb-3 text-muted hover:text-foreground"><span aria-hidden="true" className="inline-block rtl:rotate-180">←</span>{" "}{t("back")}</Link>
      <header className="border-b border-border pb-5 mb-5">
      <div className="ccp-student-hero">
        <StudentInitials name={student.name} large/>
        <div className="min-w-0 flex-1">
          <EditableStudentName key={id+":"+student.name} studentId={id} initialName={student.name}/>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {student.archived_at&&<span>{st("archived")}</span>}
            {student.level&&<bdi dir="auto">{student.level}</bdi>}
            {sharingWorkplaces.map(w=><bdi dir="auto" key={w.id}>{w.name}</bdi>)}
          </div>
          {Boolean(student.name_aliases?.length)&&<p className="text-sm text-muted mt-1 break-words"><bdi dir="auto">{student.name_aliases?.join(" · ")}</bdi></p>}
        </div>
      </div>
      <div className="ccp-student-instruments">
        <StudentStrength key={id+":"+student.updated_at} studentId={id} initial={student.strength} updatedAt={student.updated_at}/>
        <StudentRating provider="Lichess" value={student.lichess_rating}/>
        <StudentRating provider="Chess.com" value={student.chesscom_rating}/>
        <a href="#learner-evidence" className="ccp-student-instrument ccp-student-metric-link">
          <span className="ccp-student-rating-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5"/></svg></span>
          <span className="ccp-student-metric-value">{learnerEvidence?.completed.total??"—"}</span>
          <span className="ccp-student-metric-label">{t("completedRecords")}</span>
          <span className="ccp-student-metric-sub">{t("recordedOnly")}</span>
        </a>
      </div>
      <Disclosure label={t("manageStudent")} className="ccp-disclosure" triggerClassName="text-sm">
        <div className="flex flex-wrap gap-2 pb-3"><ArchiveStudentButton studentId={id} studentName={student.name} archived={Boolean(student.archived_at)}/><RemoveStudentButton studentId={id} studentName={student.name}/></div>
      </Disclosure>
      </header>
<WorkspaceViews label={st("profile")} views={[
{id:"student-overview",label:v("overview"),icon:"overview",aliases:["learner-evidence"],content:<>
{!student.archived_at&&<NextStudentLesson db={supabase} teacherId={user.id} studentId={id} timezone={policy.timezone}/>}
      <CoachBriefingPanel key={id} studentId={id} />
      <LearnerEvidencePanel evidence={learnerEvidence} />
      <StudentInfoCard
        studentId={id}
        initialLevel={student.level ?? null}
        initialBirthdate={student.birthdate ?? null}
        initialPracticeStartDate={student.practice_start_date ?? null}
        createdAt={student.created_at}


      />
</>},
{id:"student-learning",label:history("title"),icon:"lessons",content:<>
<UnifiedLessonHistoryPanel key={id} fixedStudentId={id} initialDate={today}/>
      <MaterialHistoryPanel fixedStudentId={id}/>
      <StudentTrainingPlansPanel studentId={id} />
      <StudentLessonNotes key={id} notes={lessonNotes} timezone={policy.timezone} />
      <StudentNotesEditor key={id+":"+(student.teacher_notes??"").length} studentId={id} initialNotes={student.teacher_notes ?? ""}/>
</>},
{id:"student-ratings",label:st("chessProfile"),icon:"ratings",aliases:["automatic-ratings"],content:<>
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
      <StudentAutomaticRatingsPanel studentId={id} />
      <StudentRatingHistoryPanel studentId={id} />
      <StudentFederationsPanel studentId={id} />
</>},
{id:"student-relationships",label:t("contacts"),icon:"contacts",aliases:["student-contacts"],content:<>
<StudentContactsPanel studentId={id} />
      <StudentBillingAssignmentsPanel studentId={id} workplaces={sharingWorkplaces}/>
      <StudentPortalSharingPanel studentId={id} workplaces={sharingWorkplaces} timeZone={policy.timezone}/>
</>},
{id:"student-finance",label:t("financeShort"),icon:"finance",content:<>
{!student.archived_at&&<NativeDefaultsEditor key={"defaults:"+id} studentId={id}/>}
<NativeCreditEditor key={id} studentId={id} archived={!!student.archived_at}/>
</>},
{id:"student-progress",label:t("progress"),icon:"progress",content:<>
<h2  className="scroll-mt-4 text-lg font-semibold mb-3">{t("progress")}</h2>
      <div className="mb-8">
        <SkillsPanel studentId={id} dimensions={dimensions} assessments={assessments ?? []} />
      </div>
      <ChessLearningPanel fixedStudentId={id} />
</>},
{id:"student-reports",label:nav("reports"),icon:"reports",content:<>
<LearnerReportPreviewPanel studentId={id} workplaces={workplaceRows??[]} />
</>}
]}/>      </article>}/>
    </div>
  );
}
