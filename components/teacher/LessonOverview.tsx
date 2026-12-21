"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton} from "@/components/ui/ark-controls";
import {LibraryIcon} from "./LibraryIcon";
import type {LessonHistoryInitial} from "./UnifiedLessonHistoryPanel";
import "./lesson-workspace.css";

type Row=LessonHistoryInitial["entries"][number];
type Participant={name:string;studentId:string};
type Plan={links:{id:string;material_id:string;learning_materials:{title:string}|null}[];nextOffset:number|null;total:number};

export function LessonDate({start,zone}:{start:string;zone:string}){
 const locale=useLocale(),date=new Date(start);
 const format=(options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(locale,{timeZone:zone,...options}).format(date);
 const full=format({dateStyle:"full"});
 return <time className="ls-date" dateTime={start} title={full} aria-label={full}>
  <span>{format({month:"short"})}</span><strong>{format({day:"numeric"})}</strong><small>{format({weekday:"short"})}</small>
 </time>;
}
export function LessonPlanLinks({sessionId}:{sessionId:string}){
 const t=useTranslations("planner"),common=useTranslations("common");
 const [plan,setPlan]=useState<Plan|null>(null),[offset,setOffset]=useState(0);
 const [retry,setRetry]=useState(0),[failed,setFailed]=useState(false),[busy,setBusy]=useState(true);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch("/api/agent/v1",{method:"POST",cache:"no-store",signal:controller.signal,
   headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"materials.links.list",sessionId,limit:10,offset})})
   .then(async response=>{
    const body=await response.json();
    if(!response.ok||!body.ok)throw Error("links");
    if(controller.signal.aborted)return;
    const next=body.data as Plan;
    setPlan(old=>offset&&old?{...next,links:[...old.links,...next.links]}:next);
   }).catch(()=>{if(!controller.signal.aborted)setFailed(true);})
   .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>controller.abort();
 },[sessionId,offset,retry]);
 if(!busy&&!failed&&!plan?.total)return null;
 return <section className="ls-card ls-plan" aria-label={t("plan")}>
  <h2><LibraryIcon name="study_chapter"/>{t("plan")}<small>{plan?.total}</small></h2>
  {plan?.links.map(link=><Link key={link.id} prefetch={false} className="ls-person" href={"/learning?material="+link.material_id+"#material-library"}>
   <LibraryIcon name="study_chapter"/><bdi>{link.learning_materials?.title||common("unknown")}</bdi><LibraryIcon name="next"/>
  </Link>)}
  {busy?<div className="ls-loading" role="status"><span className="sr-only">{common("loading")}</span></div>:
   failed?<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setBusy(true);setFailed(false);setRetry(n=>n+1);}}>{common("retry")}</ArkButton>:
   plan?.nextOffset!=null&&<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setBusy(true);setOffset(plan.nextOffset!);}}>{t("more")}</ArkButton>}
 </section>;
}

export function LessonOverview({row,workplace,scope,status,clock,now}:{row:Row;workplace:string;scope:string|null;status:string;clock:string;now:number}){
 const t=useTranslations("lessonHistory"),nav=useTranslations("nav"),common=useTranslations("common"),d=useTranslations("dashboard");
 const [people,setPeople]=useState<Participant[]|null>(null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  void fetch("/api/coaching/sessions/"+row.id+"/roster",{signal:controller.signal,cache:"no-store"})
   .then(async r=>{
    const data=await r.json();
    if(!r.ok||data.sessionId!==row.id||!Array.isArray(data.participants))throw Error("roster");
    if(!controller.signal.aborted)setPeople(data.participants);
   }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[row.id,retry]);
 const inScope=!scope||row.workplaceId===scope;
 const start=Date.parse(row.startsAt);
 const prepare=inScope&&row.status==="scheduled"&&start>=now;
 const record=inScope&&row.status==="scheduled"&&row.recordingStatus==="awaiting_recording";
 const href="/coaching/lessons/"+row.id;
 return <div className="ls-overview">
  <div className="ls-identity">
   <LessonDate start={row.startsAt} zone={row.timeZone}/>
   <div><h2><Link href={href}><bdi>{row.title}</bdi></Link></h2>
    <div className="ls-sub"><bdi>{workplace}</bdi><span className="ls-state" data-state={row.recordingStatus}>{status}</span></div>
   </div>
   <Link className="ls-icon" href={href} aria-label={t("openLesson")} title={t("openLesson")}><LibraryIcon name="external_link"/></Link>
  </div>
  <div className="ls-metrics">
   <div><LibraryIcon name="clock"/><strong dir="ltr">{clock}</strong><bdi>{row.timeZone}</bdi></div>
   <div><LibraryIcon name="lesson"/><strong>{row.durationMinutes}</strong><span>{common("minutes")}</span></div>
   <div><LibraryIcon name="people"/><strong>{people?.length??row.studentIds.length}</strong><span>{nav("students")}</span></div>
  </div>
  <div className="ls-actions">
   {prepare&&<Link href={"/dashboard?prepareSession="+row.id+"#lesson-preparation"} className="ls-primary" aria-label={d("dailyPrepareOpen",{title:row.title})}><LibraryIcon name="study_chapter"/>{t("prepareAction")}</Link>}
   {record&&<Link href={"/coaching?"+new URLSearchParams({recordSession:row.id,recordWorkplace:scope??"all",guided:"1"})} className="ls-primary"><LibraryIcon name="pencil"/>{t("reviewAction")}</Link>}
   {!prepare&&!record&&<Link href={href} className="ls-primary"><LibraryIcon name="external_link"/>{t("openLesson")}</Link>}
   <Link href={"/schedule?session="+row.id+"#lesson-notes-"+row.id} title={nav("calendar")} aria-label={nav("calendar")} className="ls-icon"><LibraryIcon name="lesson"/></Link>
  </div>
  <div className="ls-widgets">
   <section className="ls-card" aria-label={nav("students")}>
    <h2><LibraryIcon name="people"/>{nav("students")}</h2>
    {failed?<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>{common("retry")}</ArkButton>:
     !people?<div role="status" className="ls-loading"><span className="sr-only">{common("loading")}</span></div>:
     people.length?people.map(person=><Link key={person.studentId} prefetch={false} className="ls-person" href={"/students/"+person.studentId}>
      <span className="ls-avatar" aria-hidden="true">{Array.from(person.name)[0]}</span><bdi>{person.name}</bdi><LibraryIcon name="next"/>
     </Link>):<p>{common("noResults")}</p>}
   </section>
   <LessonPlanLinks sessionId={row.id}/>
  </div>
 </div>;
}
