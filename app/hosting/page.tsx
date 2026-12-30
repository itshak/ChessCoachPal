import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {PublicDocumentFrame} from "@/components/public/PublicDocumentFrame";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
export async function generateMetadata(){
  const t=await getTranslations("hostingPage");return {title:t("metadata")};
}
export default async function HostingPage() {
  const t=await getTranslations("hostingPage");
  return (
    <PublicDocumentFrame>
      <h1 className="ccp-public-title">{t("title")}</h1>
      <p className="text-muted mb-6">{t("intro")}</p>
      <div className="ccp-public-document-cards">
        <article>
          <div className="ccp-feature-icon"><LibraryIcon name="shield"/></div>
          <h2 className="text-lg font-semibold mb-2">{t("selfHost")}</h2>
          <p className="text-sm text-muted">{t("selfHostIntro")}</p>
          <a className="ccp-public-secondary" href="https://github.com/itshak/ChessCoachPal">{t("source")}</a>
        </article>
        <article>
          <div className="ccp-feature-icon"><LibraryIcon name="people"/></div>
          <h2 className="text-lg font-semibold mb-2">{t("hosted")}</h2>
          <p className="text-sm text-muted">{t("hostedIntro")}</p>
          <Link href="/account" className="ccp-public-secondary">{t("account")}</Link>
        </article>
      </div>
      <p className="text-sm text-muted">{t("warning")}</p>
    </PublicDocumentFrame>
  );
}
