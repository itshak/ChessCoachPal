import {WorkspaceStart} from "@/components/ui/workspace-start";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {getLocale,getTranslations} from "next-intl/server";
import {calendarDateRangeLabel} from "@/lib/calendar-display";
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

const historySnapshot=(data:unknown)=>({...data as LessonHistoryInitial,loadedAt:Date.now()});

export async function generateMetadata(){
  const t=await getTranslations("coaching");
  return {title:t("heading"),description:t("metadataDescription")};
}

export default async function CoachingPage({searchParams}:{searchParams:Promise<{recordSession?:string|string[];recordWorkplace?:string|string[];capture?:string|string[];guided?:string|string[]}>}) {
  const {db,user}=await teacherRenderAuth();
  if(!user)return null;
  const {recordSession,recordWorkplace,capture,guided}=await searchParams;
  const exact=recordSession!==undefined||recordWorkplace!==undefined;
  const pin=dailyCloseRosterInput.safeParse({sessionId:recordSession,dailyWorkplaceId:recordWorkplace==="all"?null:recordWorkplace});
  if(exact){
    const t=await getTranslations("lessonCompletion");
    return <div id="lesson-completion" className="ls-workspace">
      {pin.success&&pin.data.dailyWorkplaceId!==undefined
        ? <LessonCompletionPanel key={pin.data.sessionId+":"+(pin.data.dailyWorkplaceId??"all")}
          pinned={{sessionId:pin.data.sessionId,workplaceId:pin.data.dailyWorkplaceId}} guidedStart={guided==="1"} durableDrafts={workspaceSchemaCandidateEnabled()}/>
        : <p role="alert">{t("exactUnavailable")}</p>}
    </div>;
  }
  const [context,policy,history,nav,v]=await Promise.all([
    teacherRenderWorkplaceContext(),capture==="1"?null:getPolicy(db,user.id),getTranslations("lessonHistory"),
    getTranslations("nav"),getTranslations("workspaceViews"),
  ]);
  const selected=context.selectedWorkplaceId;
  if(!policy){
    return <div className="ls-workspace" data-capture-workspace>
      <h1 className="sr-only">{nav("capture")}</h1>
      <WorkspaceViews label={nav("capture")} initialView="lesson-capture" views={[
        {id:"lesson-history",label:history("timeline"),icon:"lessons",href:"/coaching",content:null},
        {id:"lesson-completion",label:history("reviewAction"),icon:"progress",content:<LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>},
        {id:"lesson-capture",label:history("recordAction"),icon:"journal",content:<LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>}
      ]}/>
    </div>;
  }
  const now=new Date();
  const today=toLocalDateString(now,context.workplaces.find(w=>w.id===selected)?.timezone??policy.timezone);
  const initialRange=calendarDateRangeLabel(await getLocale(),addDays(today,-30),addDays(today,14));
  const initialHistory=await teacherUnifiedLessonHistory(db,user.id,{from:addDays(today,-30),to:addDays(today,14),workplaceId:selected,offset:0,limit:50},{teacherTimezone:policy.timezone}).then(historySnapshot).catch(()=>null);
  return <>
  <WorkspaceStart owner={user.id} scope={selected??"all"}
   upcoming={initialHistory?.entries.filter(row=>row.status==="scheduled"&&Date.parse(row.startsAt)>=now.getTime())
    .sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)).slice(0,10).map(row=>({
     id:row.id,title:row.title,start:row.startsAt,zone:row.timeZone,minutes:row.durationMinutes,projection:false,
    }))}/>
  <div className="ls-workspace">
    <h1 className="sr-only">{nav("lessons")}</h1>
    <WorkspaceViews label={nav("lessons")} moreLabel={nav("more")+" · "+nav("lessons")} views={[
      {id:"lesson-history",label:history("timeline"),icon:"lessons",content:<UnifiedLessonHistoryPanel key={selected??"all"} initialWorkplaceId={selected} initialDate={today} initialRange={initialRange} initial={initialHistory} initialWorkplaces={context.workplaces} includeUpcoming/>},
      {id:"coaching-admin",secondary:true,label:v("management"),aliases:["manage-workplaces","manage-workplaces-heading","coaching-session-timeline","admin-workplaces","admin-students","admin-groups","admin-schedule","admin-sessions"],content:<ChessCoachWorkspace initialWorkplaceId={selected}/>},
      {id:"lesson-completion",icon:"progress",label:history("reviewAction"),content:<LessonCompletionPanel key={"completion:"+(selected??"all")} workplaceId={selected}/>},
      {id:"lesson-capture",icon:"journal",label:history("recordAction"),content:<LessonCapturePreviewPanel key={"capture:"+(selected??"all")} initialWorkplaceId={selected} initialWorkplaces={context.workplaces}/>},
      {id:"coaching-reports",secondary:true,label:nav("reports"),href:"/reports",content:<Link href="/reports" className="ccp-primary-action">{nav("reports")}</Link>},
      {id:"compensation",secondary:true,label:nav("billing"),href:"/settings#compensation",content:<Link href="/settings#compensation" className="ccp-primary-action">{nav("billing")}</Link>},
      {id:"coaching-learning",secondary:true,label:nav("learning"),href:"/learning#learning-records",content:<div className="flex flex-wrap gap-4"><Link href="/learning#learning-records" className="ccp-primary-action">{nav("learning")}</Link><Link className="text-primary underline" href="/learning#material-history">{v("history")}</Link></div>}
    ]}/>
  </div></>;
}
