"use client";
import type {ScopedReadCache} from "@/lib/material-read-cache";
import {RecordLink,useStudentIntent} from "@/components/ui/record-link";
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

// One small cache of locale formatters, never of lessons or owner data.
const dateFormats=new Map<string,Intl.DateTimeFormat>();
export function lessonFormat(locale:string,timeZone:string,options:Intl.DateTimeFormatOptions){
 const key=JSON.stringify([locale,timeZone,options]);
 let formatter=dateFormats.get(key);
 if(!formatter){
  if(dateFormats.size>=64)dateFormats.clear();
  formatter=new Intl.DateTimeFormat(locale,{timeZone,...options});
  dateFormats.set(key,formatter);
 }
 return formatter;
}

export function LessonDate({start,zone}:{start:string;zone:string}){
 const locale=useLocale(),date=new Date(start);
 const format=(options:Intl.DateTimeFormatOptions)=>lessonFormat(locale,zone,options).format(date);
 const full=format({dateStyle:"full"});
 return <time className="ls-date" dateTime={start} title={full} aria-label={full}>
  <span>{format({month:"short"})}</span><strong>{format({day:"numeric"})}</strong><small>{format({weekday:"short"})}</small>
 </time>;
}
async function readRoster(sessionId:string){
 const response=await fetch("/api/coaching/sessions/"+sessionId+"/roster",{cache:"no-store"});
 const data=await response.json();
 if(!response.ok||data.sessionId!==sessionId||!Array.isArray(data.participants))throw Error("roster");
 return data.participants as Participant[];
}
async function readPlan(sessionId:string,offset:number){
 const response=await fetch("/api/agent/v1",{method:"POST",cache:"no-store",
  headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"materials.links.list",sessionId,limit:10,offset})});
 const body=await response.json();
 if(!response.ok||!body.ok||!Array.isArray(body.data?.links))throw Error("links");
 return body.data as Plan;
}
function roster(cache:ScopedReadCache,id:string){
 return cache.read("roster:"+id,()=>readRoster(id));
}
function planPage(cache:ScopedReadCache|undefined,id:string,offset:number){
 return cache?cache.read("plan:"+id+":"+offset,()=>readPlan(id,offset)):readPlan(id,offset);
}
export function warmLesson(cache:ScopedReadCache,id:string){
 void roster(cache,id).catch(()=>{});
 void planPage(cache,id,0).catch(()=>{});
}

export function LessonPlanLinks({sessionId,cache}:{sessionId:string;cache?:ScopedReadCache}){
 const t=useTranslations("planner"),common=useTranslations("common");
 const [plan,setPlan]=useState<Plan|null>(()=>cache?.peek<Plan>("plan:"+sessionId+":0")??null),[offset,setOffset]=useState(0);
 const [retry,setRetry]=useState(0),[failed,setFailed]=useState(false),[busy,setBusy]=useState(!plan);
 useEffect(()=>{
  let active=true;
  void planPage(cache,sessionId,offset).then(next=>{
   if(active)setPlan(old=>offset&&old?{...next,links:[...old.links,...next.links]}:next);
  }).catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setBusy(false);});
  return ()=>{active=false;};
 },[cache,sessionId,offset,retry]);
 if(!busy&&!failed&&!plan?.total)return null;
 return <section className="ls-card ls-plan" aria-label={t("plan")}>
  <h2><LibraryIcon name="study_chapter"/>{t("plan")}<small>{plan?.total}</small></h2>
  {plan?.links.map((link,index)=><RecordLink rank={index+2} key={link.id} className="ls-person" href={"/learning?material="+link.material_id+"#material-library"}>
   <LibraryIcon name="study_chapter"/><bdi>{link.learning_materials?.title||common("unknown")}</bdi><LibraryIcon name="next"/>
  </RecordLink>)}
  {busy?<div className="ls-loading" role="status"><span className="sr-only">{common("loading")}</span></div>:
   failed?<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setBusy(true);setFailed(false);setRetry(n=>n+1);}}>{common("retry")}</ArkButton>:
   plan?.nextOffset!=null&&<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setBusy(true);setOffset(plan.nextOffset!);}}>{t("more")}</ArkButton>}
 </section>;
}

export function LessonOverview({row,workplace,scope,status,clock,now,cache}:{cache:ScopedReadCache;row:Row;workplace:string;scope:string|null;status:string;clock:string;now:number}){
 const t=useTranslations("lessonHistory"),nav=useTranslations("nav"),common=useTranslations("common"),d=useTranslations("dashboard");
 const {prime}=useStudentIntent();
 const firstLearner=row.studentIds[0];
 useEffect(()=>{
  if(firstLearner)prime(firstLearner);
 },[prime,firstLearner]);
 const [people,setPeople]=useState<Participant[]|null>(()=>cache.peek<Participant[]>("roster:"+row.id)??null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  void roster(cache,row.id).then(data=>{if(active)setPeople(data);}).catch(()=>{if(active)setFailed(true);});
  return ()=>{active=false;};
 },[cache,row.id,retry]);
 const peers=people?.map(p=>({id:p.studentId,name:p.name}))??[];
 const inScope=!scope||row.workplaceId===scope;
 const start=Date.parse(row.startsAt);
 const prepare=inScope&&row.status==="scheduled"&&start>=now;
 const record=inScope&&row.status==="scheduled"&&row.recordingStatus==="awaiting_recording";
 const href="/coaching/lessons/"+row.id;
 if(row.status==="superseded")return <div className="ls-overview"><h2><bdi>{row.title}</bdi></h2><p>{t("supersededExplanation")}</p><RecordLink rank={2} href={href}>{t("openLesson")}</RecordLink>{row.supersededBySessionId&&<Link href={"/coaching/lessons/"+row.supersededBySessionId} className="ls-primary">{t("openCombinedLesson")}</Link>}</div>;
 return <div className="ls-overview">
  <div className="ls-identity">
   <LessonDate start={row.startsAt} zone={row.timeZone}/>
   <div><h2><bdi>{row.title}</bdi></h2>
    <div className="ls-sub"><bdi>{workplace}</bdi><span className="ls-state" data-state={row.recordingStatus}>{status}</span></div>
   </div>
   <RecordLink rank={2} className="ls-icon" href={href} aria-label={t("openLesson")} title={t("openLesson")}><LibraryIcon name="external_link"/></RecordLink>
  </div>
  <div className="ls-metrics">
   <div><LibraryIcon name="clock"/><strong dir="ltr">{clock}</strong><bdi>{row.timeZone}</bdi></div>
   <div><LibraryIcon name="lesson"/><strong>{row.durationMinutes}</strong><span>{common("minutes")}</span></div>
   <div><LibraryIcon name="people"/><strong>{people?.length??row.studentIds.length}</strong><span>{nav("students")}</span></div>
  </div>
  <div className="ls-actions">
   {prepare&&<RecordLink rank={1} href={"/dashboard?prepareSession="+row.id+"#lesson-preparation"} className="ls-primary" aria-label={d("dailyPrepareOpen",{title:row.title})}><LibraryIcon name="study_chapter"/>{t("prepareAction")}</RecordLink>}
   {record&&<Link href={"/coaching?"+new URLSearchParams({recordSession:row.id,recordWorkplace:scope??"all",guided:"1"})} className="ls-primary"><LibraryIcon name="pencil"/>{t("reviewAction")}</Link>}
   {!prepare&&!record&&<RecordLink rank={2} href={href} className="ls-primary"><LibraryIcon name="external_link"/>{t("openLesson")}</RecordLink>}
   <Link href={"/schedule?session="+row.id+"#lesson-notes-"+row.id} title={nav("calendar")} aria-label={nav("calendar")} className="ls-icon"><LibraryIcon name="lesson"/></Link>
  </div>
  <div className="ls-widgets">
   <section className="ls-card" aria-label={nav("students")}>
    <h2><LibraryIcon name="people"/>{nav("students")}</h2>
    {failed?<ArkButton type="button" className="ccp-quiet-action" onClick={()=>{setFailed(false);setRetry(n=>n+1);}}>{common("retry")}</ArkButton>:
     !people?<div role="status" className="ls-loading"><span className="sr-only">{common("loading")}</span></div>:
     people.length?people.map((person,index)=><RecordLink rank={index} student={{row:peers[index],peers,lesson:{title:row.title,start:row.startsAt,zone:row.timeZone,minutes:row.durationMinutes}}} key={person.studentId} className="ls-person" href={"/students/"+person.studentId}>
      <span className="ls-avatar" aria-hidden="true">{Array.from(person.name)[0]}</span><bdi>{person.name}</bdi><LibraryIcon name="next"/>
     </RecordLink>):<p>{common("noResults")}</p>}
   </section>
   <LessonPlanLinks sessionId={row.id} cache={cache}/>
  </div>
 </div>;
}
