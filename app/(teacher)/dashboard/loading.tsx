import {getLocale} from "next-intl/server";
import {homeCopy} from "./home-agenda";
import {WorkspaceLoading} from "@/components/ui/workspace-loading";
export default async function DashboardLoading(){return <WorkspaceLoading route="dashboard" title={homeCopy(await getLocale()).overview}/>;}
