import Link from "next/link";
import {useTranslations} from "next-intl";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {LanguageSwitcher} from "@/components/locale/LanguageSwitcher";

const showcasePieces=["♜♞♝♛♚♝♞♜","♟♟♟♟♟♟♟♟","        ","        ","        ","        ","♙♙♙♙♙♙♙♙","♖♘♗♕♔♗♘♖"].join("");
const features = [{key:"f1",icon:"lesson"},{key:"f2",icon:"people"},{key:"f3",icon:"calendar"},{key:"f4",icon:"shield"}] as const;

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
            <Link href="/login" className="ccp-public-header-login" aria-label={t("login")} title={t("login")}><LibraryIcon name="next"/><span>{t("login")}</span></Link>
          </div>
        </div>
      </header>
      <main className="ccp-public-content">
        <section className="ccp-public-hero"><div className="ccp-public-hero-copy">
          <p className="font-semibold text-primary">{t("eyebrow")}</p>
          <h1 className="font-semibold">{t("headline")}</h1>
          <p className="ccp-public-intro">{t("intro")}</p>
          <div className="ccp-public-actions">
            <Link href="/login" className="ccp-public-primary">{t("open")}</Link>
            <a href="https://github.com/itshak/ChessCoachPal" className="ccp-public-secondary">{t("source")}</a>
          </div>
        </div><div className="ccp-public-showcase" aria-hidden="true">
          <div className="ccp-showcase-orbit"/><div className="ccp-showcase-screen">
            <div className="ccp-showcase-bar"><BrandMark size={32}/><span/><LibraryIcon name="calendar"/></div>
            <div className="ccp-showcase-board">{Array.from({length:64},(_,i)=><span key={i} data-dark={(Math.floor(i/8)+i%8)%2===1} data-white={i>=48}>{showcasePieces[i]}</span>)}</div>
            <div className="ccp-showcase-controls"><LibraryIcon name="first"/><LibraryIcon name="previous"/><LibraryIcon name="flip"/><LibraryIcon name="next"/><LibraryIcon name="last"/></div>
            <div className="ccp-showcase-row"><LibraryIcon name="people"/><i/><LibraryIcon name="lesson"/></div>
          </div>
        </div></section>
        <section className="ccp-public-features">
          {features.map(({key,icon}) => (
            <article key={key} className="min-w-0">
              <div className="ccp-feature-icon"><LibraryIcon name={icon}/></div>
              <h2 className="font-semibold text-lg">{t((key+"Title") as "f1Title"|"f2Title"|"f3Title"|"f4Title")}</h2>
              <p className="text-muted mt-2">{t((key+"Detail") as "f1Detail"|"f2Detail"|"f3Detail"|"f4Detail")}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="ccp-public-footer"><p>{t("notice")}</p><p>{t("credits")}</p></footer>
    </div>
  );
}
