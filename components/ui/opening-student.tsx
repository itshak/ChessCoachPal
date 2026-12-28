"use client";

import Link from "next/link";
import type {ReactNode} from "react";
import {useTranslations} from "next-intl";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {WorkspaceViews} from "@/components/ui/workspace-views";
import "@/app/(teacher)/students/directory.css";

export type KnownStudent={id:string;name:string;level?:string|null;archived?:boolean};

export function OpeningStudent({row,href,back,children}:{row:KnownStudent;href:string;back:string;children?:ReactNode}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),nav=useTranslations("nav");
 const views=useTranslations("workspaceViews");
 const common=useTranslations("common"),skills=useTranslations("skills"),journal=useTranslations("studentJournal");
 return <article data-student-detail data-opening-student={row.id} className="min-w-0 text-base leading-relaxed">
  <header className="sd-head">
   <div className="ccp-student-hero">
    <Link href={back} prefetch={false} className="sd-back" title={t("back")} aria-label={t("back")}><LibraryIcon name="previous"/></Link>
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
   {children}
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
