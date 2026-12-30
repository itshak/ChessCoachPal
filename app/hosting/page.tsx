import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
export async function generateMetadata(){
  const t=await getTranslations("hostingPage");return {title:t("metadata")};
}
export default async function HostingPage() {
  const t=await getTranslations("hostingPage");
  return (
    <main className="ccp-public-frame ccp-public-document max-w-3xl mx-auto px-4 py-10">
      <Link href="/" className="ccp-public-brand mb-8"><BrandMark size={36}/><Wordmark/></Link>
      <h1 className="ccp-public-title">{t("title")}</h1>
      <p className="text-muted mb-6">{t("intro")}</p>
      <div className="ccp-public-features mb-8">
        <article>
          <h2 className="text-lg font-semibold mb-2">{t("selfHost")}</h2>
          <p className="text-sm text-muted">{t("selfHostIntro")}</p>
          <a className="ccp-public-secondary mt-4" href="https://github.com/itshak/ChessCoachPal">{t("source")}</a>
        </article>
        <article>
          <h2 className="text-lg font-semibold mb-2">{t("hosted")}</h2>
          <p className="text-sm text-muted">{t("hostedIntro")}</p>
          <Link href="/account" className="text-primary hover:underline text-sm">{t("account")}</Link>
        </article>
      </div>
      <p className="text-sm text-muted">{t("warning")}</p>
    </main>
  );
}
