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
  const [t,context]=await Promise.all([getTranslations("reports"),teacherRenderWorkplaceContext()]);
  return <div className="max-w-6xl space-y-6">
    <header>
      <h1 className="text-2xl font-bold">{t("pageTitle")}</h1>
      <p className="text-sm text-muted">{t("pageIntro")}</p>
    </header>
    <CoachingReportPanel initialWorkplaceId={context.selectedWorkplaceId} />
  </div>;
}
