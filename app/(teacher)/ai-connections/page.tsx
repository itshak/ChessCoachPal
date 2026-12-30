import {SelectableCopyField} from "@/components/ui/selectable-copy-field";
import {resourceUri} from "@/lib/server/agent-oauth-core";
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
 let endpoint:string|null=null;try{endpoint=resourceUri();}catch{/* No configured public endpoint; do not fabricate one. */}
  return <div className="coach-tools coach-connections space-y-4">
    <h1 className="text-2xl font-bold"><LibraryIcon name="link"/>{t("title")}</h1>
    <section className="ccp-connection-setup"><h2>{t("connectTitle")}</h2>
      {endpoint?<><p className="text-sm text-muted">{t("connectHint")}</p><SelectableCopyField value={endpoint} label={t("endpoint")} copyLabel={t("copyEndpoint")} copiedLabel={t("copiedEndpoint")} manualLabel={t("manualCopy")}/></>:<p role="status">{t("notConfigured")}</p>}
      <Link href="/help" className="ccp-quiet-action"><LibraryIcon name="next"/>{t("helpLink")}</Link>
    </section>
    <AgentConnections />
    <p className="text-sm text-muted">{t("description")}</p>
    <Link href="/account" className="ccp-quiet-action">{t("back")}</Link>
  </div>;
}
