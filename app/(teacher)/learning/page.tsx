import {readMaterialLibrary} from "@/lib/server/material-library-reads";
import type {RootDirectory} from "@/lib/material-preview-client";
import {teacherMaterialCatalogGet,teacherMaterialCatalogList} from "@/lib/server/learning-materials";
import {z} from "zod";
import type {MaterialCatalogInitial,Material} from "@/components/teacher/LearningMaterialsCatalog";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import Link from "next/link";
import { dailyHomeworkFocusInput, teacherDailyHomeworkFocus } from "@/lib/server/daily-homework";
import {getTranslations} from "next-intl/server";
import { LearningMaterialsCatalog } from "@/components/teacher/LearningMaterialsCatalog";
import { TrainingHomeworkPanel } from "@/components/teacher/TrainingHomeworkPanel";
import { ChessLearningPanel } from "@/components/teacher/ChessLearningPanel";
import { LichessConnectionPanel } from "@/components/teacher/LichessConnectionPanel";
import {lichessImportAvailable} from "@/lib/server/lichess-study-import";
import { LichessStudyExplorer } from "@/components/teacher/LichessStudyExplorer";
import { LichessPuzzlePublisher } from "@/components/teacher/LichessPuzzlePublisher";
import { MaterialHistoryPanel } from "@/components/teacher/MaterialHistoryPanel";
import { StudyChapterEvidencePanel } from "@/components/teacher/StudyChapterEvidencePanel";
import { PuzzleSeriesPanel } from "@/components/teacher/PuzzleSeriesPanel";
import { FenReviewPanel } from "@/components/teacher/FenReviewPanel";
import {StudyPreferencesPanel} from "@/components/teacher/StudyPreferencesPanel";

export async function generateMetadata(){
  const t=await getTranslations("nav");
  return {title:t("learning")};
}

// Stamp the completed read, not the start of the route render.
function loaded<T extends object>(data:T){return {...data,loadedAt:Date.now()};}

type LearningSearch = {dailyHomework?:string|string[];dueThrough?:string|string[];lichess?:string|string[];material?:string|string[]};

export default async function LearningPage({searchParams}:{searchParams:Promise<LearningSearch>}) {
  const t=await getTranslations("nav");
  const {db,user}=await teacherRenderAuth();
  if(!user)return null;
  const {dailyHomework,dueThrough,lichess,material}=await searchParams;
  if(dailyHomework!==undefined || dueThrough!==undefined) {
    const home=await getTranslations("dashboard");
    const input=dailyHomeworkFocusInput.safeParse({assignmentId:dailyHomework,dueThrough});
    const result=input.success
      ? await teacherDailyHomeworkFocus(db,user.id,input.data)
      : {status:"not_actionable" as const};
    const back=input.success ? "/dashboard?date="+input.data.dueThrough+"#daily-homework" : "/dashboard";
    return <div className="ccp-focused-page">
      <section aria-labelledby="daily-homework-focus" className="space-y-4">
        <h1 id="daily-homework-focus" className="text-2xl font-bold">{home("dailyHomeworkFocus")}</h1>
        {result.status==="ready" ? <>
          <p className="font-semibold"><bdi dir="auto">{result.materialTitle ?? home("dailyHomeworkUnknownMaterial")}</bdi></p>
          <p>{home("dailyHomeworkLearner")}{" "}<bdi dir="auto">{result.learnerName}</bdi></p>
          <p>{home("dailyHomeworkDue")}{" "}<time dateTime={result.dueOn}>{result.dueOn}</time></p>
          <p>{home(result.reason==="SUBMISSION_AWAITING_REVIEW" ? "dailyHomeworkReview"
            : result.reason==="REVIEW_NEEDS_WORK" ? "dailyHomeworkNeedsWork"
            : result.reason==="DUE_AWAITING_SUBMISSION" ? "dailyHomeworkAwaiting" : "dailyHomeworkEvidenceLimit")}</p>
        </> : <p role="status">{home(result.status==="workplace_scope_unavailable" ? "dailyHomeworkAllOnly"
          : result.status==="unavailable" ? "dailyHomeworkUnavailable" : "dailyHomeworkNotActionable")}</p>}
        <Link className="text-primary underline" href={back}>{home("dailyHomeworkBack")}</Link>
      </section>
    </div>;
  }
  const parsed=z.string().uuid().safeParse(material);
  const [{selectedWorkplaceId:workplaceId,workplaces},directory,initialMaterials,linkedMaterial]=await Promise.all([
    teacherRenderWorkplaceContext(),
    material===undefined&&lichess===undefined?Promise.all([
      readMaterialLibrary(db,user.id,{operation:"materials_list",input:{view:"uncategorized",archive:"active",limit:30}}),
      readMaterialLibrary(db,user.id,{operation:"collections_list",input:{parentId:null,includeArchived:false,limit:30}}),
    ]).then(([materials,folders])=>loaded({materials,folders}) as RootDirectory).catch(()=>null):null,
    parsed.success?teacherMaterialCatalogList(db,user.id,{limit:100,offset:0,includeArchived:false}).then(data=>loaded(data) as unknown as MaterialCatalogInitial).catch(()=>null):null,
    parsed.success?teacherMaterialCatalogGet(db,user.id,parsed.data).then(value=>value as unknown as Material).catch(()=>null):null,
  ]);
  const scope=workplaceId??"all";
  const materials=await getTranslations("materialCatalog");
  const lichessName="Lichess";
  const materialLibraryView="material-library",lichessLibraryView="lichess-library",sourceConnectionView="source-connection";
  const v=await getTranslations("workspaceViews");
  return <div className="ccp-learning-page">
    <h1 className="sr-only">{t("learning")}</h1>
    <WorkspaceViews label={t("learning")} initialView={material!==undefined?materialLibraryView:lichess!==undefined?lichessLibraryView:undefined} views={[
      {id:"material-library",label:materials("libraryTab"),icon:"materials",content:<LearningMaterialsCatalog workplaceId={workplaceId} directory={directory} key={[user.id,scope,parsed.success?parsed.data:materialLibraryView].join(":")} initial={initialMaterials} importEnabled={lichessImportAvailable()} linkedMaterial={linkedMaterial} linkedUnavailable={material!==undefined&&!linkedMaterial}/>},
      {id:"lichess-library",label:lichessName,icon:"lichess",content:<WorkspaceViews label={lichessName} initialView={lichess!==undefined?sourceConnectionView:undefined} views={[
        {id:"source-search",label:v("sourceSearch"),content:<LichessStudyExplorer importEnabled={lichessImportAvailable()}/>},
        {id:"study-preferences",label:v("preferences"),secondary:true,content:<StudyPreferencesPanel/>},
        {id:"source-evidence",label:v("sourceEvidence"),secondary:true,content:<><StudyChapterEvidencePanel/><PuzzleSeriesPanel/><FenReviewPanel/></>},
        {id:"source-publish",label:v("publish"),secondary:true,content:<LichessPuzzlePublisher/>},
        {id:"source-connection",label:v("sourceConnection"),secondary:true,href:"/account#connections",content:lichess!==undefined?<LichessConnectionPanel/>:<Link className="ccp-primary-action" href="/account#connections">{v("sourceConnection")}</Link>}
      ]}/> ,aliases:["source-search","study-preferences","source-evidence","source-publish","source-connection"]},
      {id:"learning-evidence",label:materials("teachingTab"),icon:"journal",content:<WorkspaceViews label={materials("teachingEvidence")} views={[
        {id:"assignments",label:v("assignments"),content:<TrainingHomeworkPanel key={"homework:"+scope} workplaceId={workplaceId}/>},
        {id:"learning-records",label:v("review"),content:<ChessLearningPanel key={"learning:"+scope} workplaceId={workplaceId}/>},
        {id:"material-history",label:v("history"),content:<MaterialHistoryPanel key={"materials:"+scope} initialWorkplaceId={workplaceId} initialWorkplaces={workplaces}/>}
      ]}/>,aliases:["assignments","learning-records","material-history"]}
    ]}/>
  </div>;
}
