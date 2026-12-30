import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
export async function generateMetadata(){
  const t=await getTranslations("publicTry");return {title:t("title")};
}
export default async function TryPage() {
  const t=await getTranslations("publicTry");
  return (
    <main className="ccp-public-frame ccp-public-document max-w-3xl mx-auto px-4 py-10">
      <Link href="/" className="ccp-public-brand mb-8"><BrandMark size={36}/><Wordmark/></Link>
      <h1 className="ccp-public-title">{t("title")}</h1>
      <p className="text-muted mb-6">{t("intro")}</p>
      <section className="border-t border-border pt-6">
        <h2 className="font-semibold mb-2">{t("starting")}</h2>
        <p className="text-sm text-muted mb-4">{t("description")}</p>
        <div className="flex gap-4 flex-wrap">
          <Link href="/login" className="ccp-public-primary">{t("signIn")}</Link>
          <Link href="/hosting" className="ccp-public-secondary">{t("hosting")}</Link>
        </div>
      </section>
      <p className="text-xs text-muted mt-5">{t("privacy")}</p>
    </main>
  );
}
