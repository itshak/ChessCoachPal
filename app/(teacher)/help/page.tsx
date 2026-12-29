import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import Link from "next/link";
import {getTranslations} from "next-intl/server";

const sections = [
  {id:1,href:"/coaching#manage-workplaces"},{id:2,href:"/students"},{id:3,href:"/coaching#coaching-admin"},
  {id:4,href:"/learning"},{id:5,href:"/ai-connections"},{id:6,href:"/account"}
] as const;
export async function generateMetadata(){
  const t=await getTranslations("help");
  return {title:t("title")};
}
export default async function HelpPage() {
  const t=await getTranslations("help");
  const symbols=["root","people","lesson","study_chapter","link","shield"] as const;
  return <div className="coach-tools coach-help">
    <h1 className="text-2xl font-bold mb-2">{t("title")}</h1>
    <p className="text-muted mb-7">{t("lead")}</p>
    <div className="coach-help-grid">
      {sections.map(({id,href})=>{
        const title=t(("section"+id+"Title") as "section1Title");
        return <section key={id} className="ccp-record-section mt-0">
          <h2 className="font-semibold mb-2"><LibraryIcon name={symbols[id-1]}/>{title}</h2>
          <p className="text-sm text-muted mb-3">{t(("section"+id+"Description") as "section1Description")}</p>
          <Link href={href} className="coach-help-link">{t(("section"+id+"Action") as "section1Action")}<span className="coach-direction"><LibraryIcon name="next"/></span></Link>
        </section>;
      })}
    </div>
    <p className="text-sm text-muted mt-8">{t("release")}</p>
  </div>;
}
