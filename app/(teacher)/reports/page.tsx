import {workplacesList} from "@/lib/server/coach-service";
import {teacherRenderAuth,teacherRenderWorkplaceContext} from "@/lib/server/teacher-render-context";
import {getTranslations} from "next-intl/server";
import {redirect} from "next/navigation";
import { CoachingReportPanel } from "@/components/teacher/CoachingReportPanel";

export async function generateMetadata(){
  const t=await getTranslations("reports");
  return {title:t("pageTitle")};
}

export default async function ReportsPage() {
  const {db,user}=await teacherRenderAuth();
  if(!user)redirect("/login");
  const [t,context,options]=await Promise.all([
    getTranslations("reports"),teacherRenderWorkplaceContext(),
    // Reports also support archived venues. Keep the complete workplace
    // inventory separate from the switcher's active options.
    workplacesList(db,user.id).then(rows=>rows.map(({id,name,locale})=>({id,name,locale}))).catch(()=>null),
  ]);
  return <div className="coach-tools coach-reports space-y-6">
    <header>
      <h1 className="text-2xl font-bold">{t("pageTitle")}</h1>
      <p className="sr-only">{t("pageIntro")}</p>
    </header>
    <CoachingReportPanel initialWorkplaces={options} initialWorkplaceId={context.selectedWorkplaceId} />
  </div>;
}
