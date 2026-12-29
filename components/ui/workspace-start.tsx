"use client";

import Link from "next/link";
import {Suspense,use,useContext,useLayoutEffect,useRef,type ReactNode} from "react";
import {useLocale,useTranslations} from "next-intl";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {DayStamp} from "@/components/teacher/DayStamp";
import {calendarCopy,calendarDetailHash} from "@/components/teacher/schedule/calendar-view";
import {RecordLink} from "@/components/ui/record-link";
import {WorkspaceDestination} from "@/components/ui/workspace-destination";
import type {KnownStudent} from "@/components/ui/opening-student";
import {toLocalDateString} from "@/lib/schedule";
import type {LibraryMaterialSummary} from "@/lib/material-library-read-contract";
import "./workspace-start.css";

type Slot={id:string;title:string;start:string;zone:string;minutes:number;projection:boolean};
type Titles=Pick<LibraryMaterialSummary,"id"|"title"|"kind">[];
type Props={owner:string;scope:string;peers?:KnownStudent[];upcoming?:Slot[];recent?:Slot[];
 materials?:Promise<Titles>};

function LibraryTitles({read}:{read:Promise<Titles>}){
 const items=use(read);
 return <div className="ws-grid">{items.map(item=><Link className="ws-choice" key={item.id} prefetch={false} href={"/learning?material="+item.id+"#material-library"}>
  <LibraryIcon name={item.kind}/><bdi dir="auto">{item.title}</bdi>
 </Link>)}</div>;
}

// Only the current authenticated page supplies these links. No
// mutation controls or independent record cache survive the handoff.
export function WorkspaceStart({owner,scope,peers,upcoming,recent,materials}:Props){
 const destination=useContext(WorkspaceDestination);
 const path=destination?.owner===owner&&destination.scope===scope?destination.href:null;
 const locale=useLocale(),nav=useTranslations("nav"),views=useTranslations("workspaceViews");
 const calendar=useTranslations("calendar"),catalog=useTranslations("materialCatalog");
 const coach=useTranslations("coaching"),compensation=useTranslations("compensation");
 const history=useTranslations("lessonHistory"),students=useTranslations("students");
 const root=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  if(!root.current)return;
  window.scrollTo({top:0,behavior:"instant"});
  root.current.focus({preventScroll:true});
 },[path]);
 if(!path)return null;
 const lesson=(row:Slot)=>{
  const instant=new Date(row.start);
  const date=toLocalDateString(instant,row.zone);
  const href=path==="/schedule"||row.projection?"/schedule?week="+date+calendarDetailHash(row.id):"/coaching/lessons/"+row.id;
  return <Link key={row.id} href={href} prefetch={false} className="ws-slot">
   <DayStamp date={date} locale={locale}/>
   <span><strong><bdi dir="auto">{row.title}</bdi></strong>
    <small><bdi>{instant.toLocaleTimeString(locale,{timeZone:row.zone,hour:"2-digit",minute:"2-digit"})}</bdi>
     {" · "}{calendar("minuteShort",{count:row.minutes})}{row.projection&&<> · {calendarCopy(locale).notBooked}</>}
    </small>
   </span><LibraryIcon name="next"/>
  </Link>;
 };
 const action=(id:string,label:string,icon:Parameters<typeof LibraryIcon>[0]["name"])=>
  <Link key={id} href={path+"#"+id} prefetch={false} className="ws-choice"><LibraryIcon name={icon}/><span>{label}</span></Link>;
 let body:ReactNode;
 if(path==="/students"&&peers){
  body=<div className="sd-directory">
   <div className="sd-tools">
    <Link prefetch={false} className="sd-archive" href="/students?show=archived" aria-label={students("showArchived")}><LibraryIcon name="archived"/></Link>
    <Link prefetch={false} className="sd-archive" href="/students?add=1" aria-label={students("addButton")}><LibraryIcon name="plus"/></Link>
   </div>
   <div className="sd-rows">{peers.map(row=><RecordLink key={row.id} className="ccp-student-link" student={{row,peers}} href={"/students/"+row.id}>
    <StudentInitials name={row.name}/><strong><bdi dir="auto">{row.name}</bdi></strong><LibraryIcon name="next"/>
   </RecordLink>)}</div>
  </div>;
 }else if(path==="/schedule"&&upcoming?.length){
  body=<><div className="ws-actions">{action("calendar",calendar("heading"),"calendar")}{action("recurring-slots",views("slots"),"repeat")}{action("makeup",views("makeup"),"calendarPlus")}</div>
   {upcoming.map(lesson)}</>;
 }else if(path==="/coaching"&&recent?.length){
  body=<><div className="ws-actions">{action("lesson-history",history("timeline"),"lesson")}{action("lesson-completion",history("reviewAction"),"check")}{action("lesson-capture",history("recordAction"),"pencil")}</div>
   {recent.map(lesson)}</>;
 }else if(path==="/learning"&&materials){
  body=<><div className="ws-actions">{action("material-library",catalog("libraryTab"),"root")}{action("lichess-library","Lichess","study_chapter")}{action("learning-evidence",catalog("teachingTab"),"taught")}</div>
   <Suspense fallback={null}><LibraryTitles read={materials}/></Suspense></>;
 }else if(path==="/settings"){
  body=<div className="ws-grid">
   {action("teaching-policy",views("policy"),"adjust")}
   {action("scheduling-policy",nav("calendar"),"calendar")}
   {action("billing-policy",nav("billing"),"wallet")}
   {action("workplace-policy",coach("workplaces"),"venue")}
   {action("compensation",compensation("title"),"report")}
  </div>;
 }else return null;
 return <section ref={root} tabIndex={-1} data-workspace-start={path} className="ws-start">{body}</section>;
}
