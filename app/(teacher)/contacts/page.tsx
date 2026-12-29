import {teacherRenderAuth} from "@/lib/server/teacher-render-context";
import {contactsWorkspaceInitial} from "@/lib/server/workspace-initial-data";
import {getTranslations} from "next-intl/server";
import {ContactsManager} from "@/components/teacher/ContactsManager";

export async function generateMetadata(){
  const t=await getTranslations("contacts");
  return {title:t("title")};
}
export default async function ContactsPage(){
  const {db,user}=await teacherRenderAuth();
  if(!user)return null;
  const [t,initial]=await Promise.all([getTranslations("contacts"),contactsWorkspaceInitial(db,user.id).catch(()=>null)]);
  return <div className="coach-tools coach-contacts">
    <header className="mb-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="sr-only">{t("intro")}</p>
    </header>
    <ContactsManager initial={initial}/>
  </div>;
}
