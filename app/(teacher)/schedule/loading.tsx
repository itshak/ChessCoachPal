import {getTranslations} from "next-intl/server";
import {WorkspaceLoading} from "@/components/ui/workspace-loading";
export default async function CalendarLoading(){const t=await getTranslations("calendar");return <WorkspaceLoading route="schedule" title={t("heading")}/>;}
