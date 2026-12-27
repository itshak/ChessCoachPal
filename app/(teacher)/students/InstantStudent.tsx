"use client";

import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {createContext,useContext,type ReactNode} from "react";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {StudentRating} from "@/components/teacher/StudentOverviewInstruments";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import {StrengthDial} from "@/components/ui/strength-dial";

export type RosterIdentity={
 id:string;name:string;level:string|null;archived:boolean;strength:number|null;automatic:boolean;
 lichess:number|null;chesscom:number|null;ratings:unknown;
};
export const StudentSelection=createContext<{
 selected?:string;open:(row:RosterIdentity,href:string)=>void;
}|null>(null);

export function StudentLink({row,href,children}:{row:RosterIdentity;href:string;children:ReactNode}){
 const selection=useContext(StudentSelection);
 const current="page" as const;
 return <Link href={href} prefetch={false} aria-current={selection?.selected===row.id?current:undefined}
   id={"student-row-"+row.id} data-student-directory-id={row.id} className="ccp-student-link"
   onNavigate={e=>{
     if(!selection)return;
     e.preventDefault();
     selection.open(row,href);
   }}>{children}</Link>;
}

// Only the already authorized roster projection can be shown before the
// destination arrives. No previous learner content, edit controls or guesses.
export function InstantStudent({row,href,back}:{row:RosterIdentity;href:string;back:string}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),nav=useTranslations("nav");
 const views=useTranslations("workspaceViews");
 const locale=useLocale(),common=useTranslations("common"),skills=useTranslations("skills"),journal=useTranslations("studentJournal");
 return <article data-student-detail data-opening-student={row.id} className="min-w-0 text-base leading-relaxed">
  <header className="sd-head">
   <div className="ccp-student-hero">
    <Link href={back} className="sd-back" title={t("back")} aria-label={t("back")}><LibraryIcon name="previous"/></Link>
    <StudentInitials name={row.name} large/>
    <div className="min-w-0 flex-1">
     <h1 className="min-w-0 text-2xl font-bold break-words"><bdi dir="auto">{row.name}</bdi></h1>
     <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
      {row.archived&&<span>{st("archived")}</span>}
      {row.level&&<bdi dir="auto">{row.level}</bdi>}
     </div>
    </div>
   </div>
   <div className="sd-opening" role="status"><span className="sd-pending"/><span className="sr-only">{common("loading")}</span></div>
   <div className="ccp-student-instruments">
    <div className="ccp-student-v3-tile ccp-student-strength-tile">
     <StrengthDial value={row.strength} label={t("strengthShort")} unsetLabel={st("notAssessed")} disabled readOnly decimals={row.automatic?1:0} locale={locale} onCommit={()=>{}}/>
    </div>
    <StudentRating provider="Lichess" value={row.lichess} ratings={row.ratings} href={href+"#student-ratings"}/>
    <StudentRating provider="Chess.com" value={row.chesscom} ratings={row.ratings} href={href+"#student-ratings"}/>
    <Link className="ccp-student-v3-tile" href={href+"#student-learning"} prefetch={false} aria-label={nav("lessons")} title={nav("lessons")}><LibraryIcon name="lesson"/></Link>
   </div>
  </header>
  <WorkspaceViews label={st("profile")} pendingHref={href} views={[
   {id:"student-overview",label:views("overview"),icon:"overview",content:null},
   {id:"student-learning",label:nav("lessons"),icon:"lessons",content:null},
   {id:"student-materials",label:t("materialsShort"),icon:"materials",content:null},
   {id:"student-ratings",label:st("chessProfile"),icon:"ratings",content:null},
   {id:"student-relationships",label:t("contacts"),icon:"contacts",secondary:true,content:null},
   {id:"student-finance",label:t("financeShort"),icon:"finance",secondary:true,content:null},
   {id:"student-progress",label:skills("title"),icon:"progress",content:null},
   {id:"student-journal",label:journal("journal"),icon:"journal",content:null},
   {id:"student-reports",label:nav("reports"),icon:"reports",secondary:true,content:null},
  ]}/>
 </article>;
}
