import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getTranslations} from "next-intl/server";
import Link from "next/link";
import {getPolicy} from "@/lib/server/scheduling";
import {teacherUnifiedLessonHistory} from "@/lib/server/unified-lesson-service";
import type {LessonHistoryInitial} from "@/components/teacher/UnifiedLessonHistoryPanel";
import {addDays,toLocalDateString} from "@/lib/schedule";
import {dailyCloseRosterInput} from "@/lib/server/daily-lesson-close";
import { ChessCoachWorkspace } from "@/components/teacher/ChessCoachWorkspace";
import { UnifiedLessonHistoryPanel } from "@/components/teacher/UnifiedLessonHistoryPanel";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import { LessonCompletionPanel } from "@/components/teacher/LessonCompletionPanel";
import { LessonCapturePreviewPanel } from "@/components/teacher/LessonCapturePreviewPanel";

export async function generateMetadata(){
  const t=await getTranslations("coaching");
  return {title:t("heading"),description:t("metadataDescription")};
}

export default async function CoachingPage({searchParams}:{searchParams:Promise<{recordSession?:string|string[];recordWorkplace?:string|string[];capture?:string|string[];guided?:string|string[]}>}) {
  const {db,user}=await teacherRenderAuth();
  if(!user)return null;
  const context=await teacherRenderWorkplaceContext();
  const selected=context.selectedWorkplaceId;
  const nav=await getTranslations("nav");
  const v=await getTranslations("workspaceViews");
  const {recordSession,recordWorkplace,capture,guided}=await searchParams;
  const exact=recordSession!==undefined||recordWorkplace!==undefined;
  const pin=dailyCloseRosterInput.safeParse({sessionId:recordSession,dailyWorkplaceId:recordWorkplace==="all"?null:recordWorkplace});
  if(exact){
    const t=await getTranslations("lessonCompletion");
    return <div id="lesson-completion" className="max-w-6xl">
      {pin.success&&pin.data.dailyWorkplaceId!==undefined
        ? <LessonCompletionPanel key={pin.data.sessionId+":"+(pin.data.dailyWorkplaceId??"all")}
          pinned={{sessionId:pin.data.sessionId,workplaceId:pin.data.dailyWorkplaceId}} guidedStart={guided==="1"} durableDrafts={workspaceSchemaCandidateEnabled()}/>
        : <p role="alert">{t("exactUnavailable")}</p>}
    </div>;
  }
  if(capture==="1"){
    return <div className="ccp-focused-page space-y-6" data-capture-workspace>
      <header className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{nav("capture")}</h1><Link href="/coaching" className="text-primary underline min-h-11 content-center">{nav("lessons")}</Link></header>
      <WorkspaceViews label={nav("capture")} views={[
        {id:"lesson-capture",label:v("recordLesson"),content:<LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>},
        {id:"lesson-completion",label:v("completeLesson"),content:<LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>}
      ]}/>
    </div>;
  }
  const policy=await getPolicy(db,user.id);
  const today=toLocalDateString(new Date(),context.workplaces.find(w=>w.id===selected)?.timezone??policy.timezone);
  const initialHistory=await teacherUnifiedLessonHistory(db,user.id,{from:addDays(today,-30),to:addDays(today,14),workplaceId:selected,offset:0,limit:50},{teacherTimezone:policy.timezone}).then(data=>data as unknown as LessonHistoryInitial).catch(()=>null);
  return <div className="space-y-4">
    <header className="ccp-page-heading"><h1>{nav("lessons")}</h1><Link href="/coaching?capture=1" className="ccp-primary-action">{nav("capture")}</Link></header>
    <WorkspaceViews label={nav("lessons")} views={[
      {id:"lesson-history",label:v("history"),content:<UnifiedLessonHistoryPanel key={selected??"all"} initialWorkplaceId={selected} initialDate={today} initial={initialHistory} initialWorkplaces={context.workplaces} includeUpcoming/>},
      {id:"coaching-admin",label:v("management"),aliases:["manage-workplaces","manage-workplaces-heading","coaching-session-timeline","admin-workplaces","admin-students","admin-groups","admin-schedule","admin-sessions"],content:<ChessCoachWorkspace initialWorkplaceId={selected}/>},
      {id:"lesson-completion",label:v("completeLesson"),content:<LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>},
      {id:"lesson-capture",label:v("recordLesson"),content:<LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>},
      {id:"coaching-reports",label:nav("reports"),href:"/reports",content:<Link href="/reports" className="ccp-primary-action">{nav("reports")}</Link>},
      {id:"compensation",label:nav("billing"),href:"/settings#compensation",content:<Link href="/settings#compensation" className="ccp-primary-action">{nav("billing")}</Link>},
      {id:"coaching-learning",label:nav("learning"),href:"/learning#learning-records",content:<div className="flex flex-wrap gap-4"><Link href="/learning#learning-records" className="ccp-primary-action">{nav("learning")}</Link><Link className="text-primary underline" href="/learning#material-history">{v("history")}</Link></div>}
    ]}/>
  </div>;
}
