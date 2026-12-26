import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import { AgentConnections } from "@/components/teacher/AgentConnections";
import Link from "next/link";
import {getTranslations} from "next-intl/server";
export async function generateMetadata(){const t=await getTranslations("connectionsPage");return {title:t("title")};}
export default async function Page() {
  const t=await getTranslations("connectionsPage");
  const {user}=await teacherRenderAuth();
  if (!user) return null;
  return <div className="coach-tools coach-connections space-y-4">
    <h1 className="text-2xl font-bold"><LibraryIcon name="link"/>{t("title")}</h1>
    <p>{t("description")}</p>
    <AgentConnections />
    <Link href="/account" className="underline">{t("back")}</Link>
  </div>;
}
