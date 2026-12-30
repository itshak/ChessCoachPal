import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import Link from "next/link";
import {getTranslations} from "next-intl/server";

const sections = [
  {id:1,href:"/coaching#manage-workplaces"},{id:2,href:"/students"},{id:3,href:"/coaching#coaching-admin"},
  {id:4,href:"/learning"},{id:5,href:"/ai-connections"},{id:6,href:"/account"},{id:7,href:"/billing"}
] as const;
export async function generateMetadata(){
  const t=await getTranslations("help");
  return {title:t("title")};
}
export default async function HelpPage() {
  const t=await getTranslations("help");
  const symbols=["root","people","lesson","study_chapter","link","shield","wallet"] as const;
  return <div className="coach-tools coach-help">
    <h1 className="text-2xl font-bold mb-2">{t("title")}</h1>
    <p className="sr-only">{t("lead")}</p>
    <div className="coach-help-grid">
      {sections.map(({id,href})=>{
        const title=t(`section${id}Title`);
        const anchor=id===7?"billing-payments":undefined;
        return <section key={id} id={anchor} className="ccp-record-section mt-0">
          <h2 className="font-semibold"><Link href={href} className="coach-help-link"><LibraryIcon name={symbols[id-1]}/><span>{title}<span className="sr-only"> · {t(`section${id}Action`)}</span></span><span className="coach-direction"><LibraryIcon name="next"/></span></Link></h2>
          <p className="text-sm text-muted">{t(`section${id}Description`)}</p>
        </section>;
      })}
    </div>

  </div>;
}
