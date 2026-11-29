import Link from "next/link";
import {useTranslations} from "next-intl";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";

const features = ["f1","f2","f3","f4"] as const;

export default function LandingPage() {
  const t=useTranslations("landing");
  return (
    <div className="ccp-public-frame">
      <header className="ccp-public-header">
        <div className="ccp-public-header-inner">
          <Link href="/" className="ccp-public-brand">
            <BrandMark size={36} className="h-9 w-9" alt="" />
            <Wordmark/>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher compact />
            <Link href="/login" className="ccp-public-primary">{t("login")}</Link>
          </div>
        </div>
      </header>
      <main className="max-w-[1120px] mx-auto px-5 py-6">
        <section className="ccp-public-hero"><div className="space-y-5 min-w-0">
          <p className="font-semibold text-primary">{t("eyebrow")}</p>
          <h1 className="font-semibold">{t("headline")}</h1>
          <p className="text-lg text-muted">{t("intro")}</p>
          <p className="text-sm text-muted">{t("notice")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/login" className="ccp-public-primary">{t("open")}</Link>
            <a href="https://github.com/itshak/ChessCoachPal" className="ccp-public-secondary">{t("source")}</a>
          </div>
        </div><div className="ccp-public-mark" aria-hidden="true"><BrandMark size={200} variant="mentor"/></div></section>
        <section className="ccp-public-features">
          {features.map(key => (
            <article key={key} className="min-w-0">
              <h2 className="font-semibold text-lg">{t((key+"Title") as "f1Title"|"f2Title"|"f3Title"|"f4Title")}</h2>
              <p className="text-muted mt-2">{t((key+"Detail") as "f1Detail"|"f2Detail"|"f3Detail"|"f4Detail")}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="border-t border-border py-6 text-center text-sm text-muted">{t("credits")}</footer>
    </div>
  );
}
