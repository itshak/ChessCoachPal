import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getTranslations} from "next-intl/server";
import Link from "next/link";
import {createClient} from "@/lib/supabase/server";
import {dailyCloseRosterInput} from "@/lib/server/daily-lesson-close";
import {teacherWorkplaceContextGet} from "@/lib/server/teacher-workplace-context";
import { ChessCoachWorkspace } from "@/components/teacher/ChessCoachWorkspace";
import { ChessLearningPanel } from "@/components/teacher/ChessLearningPanel";
import { MaterialHistoryPanel } from "@/components/teacher/MaterialHistoryPanel";
import { CoachingReportPanel } from "@/components/teacher/CoachingReportPanel";
import {CompensationAgreementsPanel} from "@/components/teacher/CompensationAgreementsPanel";
import { UnifiedLessonHistoryPanel } from "@/components/teacher/UnifiedLessonHistoryPanel";
import { LessonCompletionPanel } from "@/components/teacher/LessonCompletionPanel";
import { LessonCapturePreviewPanel } from "@/components/teacher/LessonCapturePreviewPanel";

export async function generateMetadata(){
  const t=await getTranslations("coaching");
  return {title:t("heading"),description:t("metadataDescription")};
}

export default async function CoachingPage({searchParams}:{searchParams:Promise<{recordSession?:string|string[];recordWorkplace?:string|string[];capture?:string|string[]}>}) {
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return null;
  const context=await teacherWorkplaceContextGet(db,user.id);
  const selected=context.selectedWorkplaceId;
  const nav=await getTranslations("nav");
  const v=await getTranslations("workspaceViews");
  const {recordSession,recordWorkplace,capture}=await searchParams;
  const exact=recordSession!==undefined||recordWorkplace!==undefined;
  const pin=dailyCloseRosterInput.safeParse({sessionId:recordSession,dailyWorkplaceId:recordWorkplace==="all"?null:recordWorkplace});
  if(exact){
    const t=await getTranslations("lessonCompletion");
    return <div id="lesson-completion" className="max-w-6xl">
      {pin.success&&pin.data.dailyWorkplaceId!==undefined
        ? <LessonCompletionPanel key={pin.data.sessionId+":"+(pin.data.dailyWorkplaceId??"all")}
          pinned={{sessionId:pin.data.sessionId,workplaceId:pin.data.dailyWorkplaceId}}/>
        : <p role="alert">{t("exactUnavailable")}</p>}
    </div>;
  }
  if(capture==="1"){
    return <div className="ccp-focused-page space-y-6" data-capture-workspace>
      <header className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold ccp-mobile-sr-only">{nav("capture")}</h1><Link href="/coaching" className="text-primary underline min-h-11 content-center">{nav("lessons")}</Link></header>
      <LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>
      <LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>
    </div>;
  }
  return <div className="space-y-4">
    <header className="ccp-page-heading"><h1>{nav("lessons")}</h1><Link href="/coaching?capture=1" className="ccp-primary-action">{nav("capture")}</Link></header>
    <WorkspaceViews label={nav("lessons")} views={[
      {id:"lesson-history",label:v("history"),content:<UnifiedLessonHistoryPanel initialWorkplaceId={selected}/>},
      {id:"coaching-admin",label:v("management"),aliases:["manage-workplaces","manage-workplaces-heading","coaching-session-timeline"],content:<ChessCoachWorkspace initialWorkplaceId={selected}/>},
      {id:"lesson-completion",label:v("completeLesson"),content:<LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>},
      {id:"lesson-capture",label:v("recordLesson"),content:<LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>},
      {id:"coaching-reports",label:nav("reports"),content:<CoachingReportPanel initialWorkplaceId={selected}/>},
      {id:"compensation",label:nav("billing"),content:<CompensationAgreementsPanel initialWorkplaceId={selected}/>},
      {id:"coaching-learning",label:nav("learning"),content:<><ChessLearningPanel key={"learning:"+(selected??"all")} workplaceId={selected}/><MaterialHistoryPanel key={"materials:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/></>}
    ]}/>
  </div>;
}
