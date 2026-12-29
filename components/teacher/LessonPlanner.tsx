"use client";

import {shouldSpeculate} from "@/lib/navigation-performance";
import {RecordLink} from "@/components/ui/record-link";
import {useEffect,useRef,useState,type ReactNode,type KeyboardEvent} from "react";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton,ArkInput,ArkTextarea} from "@/components/ui/ark-controls";
import {EditAction} from "@/components/ui/button";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {StudentInitials} from "./StudentInitials";
import type {Coverage} from "@/lib/preparation-coverage";
import {rowTarget,focusElement} from "@/components/ui/workspace-focus";
import "./lesson-planner.css";

type Item={id:string;kind:string;title:string};
type PlanItem=Item&{linkId:string;revision:number};
type Page={materials:Item[];nextOffset:number|null};
type Person={id:string;name:string};
type Props={lesson:{id:string;title:string;startsAt:string;durationMinutes:number;timeZone:string};
 people:Person[];previous:{id:string;title:string;start:string;zone:string;notes:string[]}|null;
 planned:PlanItem[];catalog:Page;coverage:Coverage;partial:boolean;note:string|null;back:string;children:ReactNode};
const paths={
 back:"M20 12H4m7-7-7 7 7 7",out:"M6 18 18 6M7 6h11v11",add:"M5 12h14M12 5v14",remove:"M5 12h14",
 search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
 check:"m4 12 5 5L20 6",edit:"m4 16 12-12 4 4L8 20H4ZM13 7l4 4",
 lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
 roster:"M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-1a7 7 0 0 1 14 0v1M18 5a4 4 0 0 1 0 7m1 3q3 1 3 6",
 previous:"M4 10a9 9 0 1 1 1 7M4 4v6h6m2-3v6l3 2",
 library:"M4 4v16M8 4v16M12 6v14M16 4l5 15",plan:"m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4",
 puzzle:"M4 4h6a2 2 0 1 1 4 0h6v6a2 2 0 1 0 0 4v6h-6a2 2 0 1 0-4 0H4v-6a2 2 0 1 1 0-4Z",
 drill:"M21 12a9 9 0 1 1-9-9M16 12a4 4 0 1 1-4-4m0 4 9-9m-4 0v4h4",
 game:"M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
 study_chapter:"M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
 external_link:"m9 15 6-6m-4-3 2-2a5 5 0 0 1 7 7l-2 2m-5 5-2 2a5 5 0 0 1-7-7l2-2",
 down:"m6 9 6 6 6-6",clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
};
function Icon({name}:{name:string}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
  <path d={paths[name as keyof typeof paths]??paths.library}/>
 </svg>;
}
function keys(e:KeyboardEvent<HTMLElement>){
 if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!(e.target instanceof HTMLElement)||!e.target.matches("[data-prep-row]"))return;
 const target=rowTarget(e.target,Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-prep-row]")),e.key);
 if(target){e.preventDefault();focusElement(target)}
}
async function read(url:string,init?:RequestInit){
 const response=await fetch(url,{cache:"no-store",...init});
 if(!response.ok)throw Error(String(response.status));
 return response.json();
}
async function action(name:string,payload:object){
 const result=await read("/api/agent/v1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"materials.links."+name,...payload})});
 if(!result.ok)throw Error();
 return result.data;
}

function Learner({person,first,people,lesson}:{person:Person;first:boolean}&Pick<Props,"people"|"lesson">){
 const t=useTranslations("planner"),[open,setOpen]=useState(false);
 const [profile,setProfile]=useState<{level:string|null;goals:string|null;strength:number|null}|null>(null);
 const [requested,setRequested]=useState(false);
 const [error,setError]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!requested||profile)return;
  const abort=new AbortController();
  void read("/api/students/"+person.id,{signal:abort.signal}).then(row=>{
   if(row.id!==person.id)throw Error();
   if(!abort.signal.aborted)setProfile({level:row.level,goals:row.chess_goals,strength:row.strengthSummary?row.strengthSummary.effectiveStrength:row.strength});
  }).catch(()=>{if(!abort.signal.aborted){setError(true);setRequested(false);}});
  return ()=>abort.abort();
 },[requested,person.id,profile]);
 function warm(){
  if(document.visibilityState==="visible"&&shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection))setRequested(true);
 }
 useEffect(()=>{
  if(!first)return;
  const timer=window.setTimeout(warm,180);
  return ()=>window.clearTimeout(timer);
 },[first]);
 return <div className="lp-person" onKeyDown={e=>{if(open&&e.key==="Escape"){e.stopPropagation();e.preventDefault();setOpen(false);trigger.current?.focus()}}}>
  <ArkButton type="button" data-prep-row onPointerEnter={warm} onFocus={warm} data-focus-entry={first||undefined} aria-expanded={open} ref={trigger} onClick={()=>{setError(false);if(!open)setRequested(true);setOpen(!open)}}>
   <StudentInitials name={person.name}/><bdi>{person.name}</bdi><Icon name="down"/>
  </ArkButton>
  {open&&<div className="lp-profile">
   {profile?<><div>{profile.level&&<bdi>{profile.level}</bdi>} {profile.strength!==null&&<strong>{t("strength",{value:profile.strength})}</strong>}</div>
    {profile.goals&&<p dir="auto">{profile.goals}</p>}</>:<p role="status">{t(error?"failed":"loading")}</p>}
   <RecordLink rank={0} student={{row:{...person,level:profile?.level},peers:people,lesson:{title:lesson.title,start:lesson.startsAt,zone:lesson.timeZone,minutes:lesson.durationMinutes}}} href={"/students/"+person.id}>{t("profile")}<Icon name="out"/></RecordLink>
  </div>}
 </div>;
}

type Note={body:string;private_body:string;updated_at:string;shared_with_contacts:boolean};
function PrivateNote({id,previous=false}:{id:string;previous?:boolean}){
 const t=useTranslations("planner"),c=useTranslations("common"),confirm=useConfirm();
 const [opened,setOpened]=useState(false),[saved,setSaved]=useState<Note|null>(null),[draft,setDraft]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const key=useRef<{body:string;id:string}|null>(null),edit=useRef<HTMLButtonElement>(null),field=useRef<HTMLTextAreaElement>(null);
 const url="/api/coaching/sessions/"+id+"/notes";
 async function load(){
  const rows=await read(url+"?includePrivate=true&confirmed=true");
  const row:Note|null=rows.find((n:{student_id:string|null})=>n.student_id===null)??null;
  setSaved(row);setOpened(true);return row;
 }
 async function toggle(){
  if(busy)return;
  if(opened){setOpened(false);setSaved(null);setError("");return}
  setBusy(true);setError("");
  try{const row=await load();if(!previous&&!row?.private_body)setDraft("")}
  catch{setError(t("failed"))}finally{setBusy(false)}
 }
 const editing=draft!==null;
 const dirty=editing&&draft!==(saved?.private_body??"");
 useEffect(()=>{
  if(!dirty)return;
  function warn(event:BeforeUnloadEvent){event.preventDefault();event.returnValue=""}
  window.addEventListener("beforeunload",warn);
  return ()=>window.removeEventListener("beforeunload",warn);
 },[dirty]);
 useEffect(()=>{if(editing)field.current?.focus()},[editing]);
 function finish(){setError("");setDraft(null);requestAnimationFrame(()=>edit.current?.focus({preventScroll:true}))}
 async function save(){
  if(busy||draft===null)return;
  if(draft===(saved?.private_body??"")){finish();return}
  setBusy(true);setError("");
  if(key.current?.body!==draft)key.current={body:draft,id:crypto.randomUUID()};
  try{
   await read(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    studentId:null,expectedUpdatedAt:saved?.updated_at??null,body:saved?.body??"",privateBody:draft,
    sharedWithContacts:saved?.shared_with_contacts??false,sendEmail:false,idempotencyKey:key.current.id,
   })});
   const row=await load();
   if(row?.private_body.trim()!==draft.trim())throw Error("409");
   key.current=null;finish();
  }catch(e){setError(t(e instanceof Error&&e.message==="409"?"conflict":"failed"))}
  finally{setBusy(false)}
 }
 function cancel(){
  if(!dirty)finish();
  else void confirm({message:t("discard")}).then(ok=>{if(ok)finish()});
 }
 const label=t(opened?"hide":previous?"reveal":"private");
 return <div className="lp-note" onKeyDown={e=>{
  if(e.key!=="Escape"||!opened)return;
  e.stopPropagation();e.preventDefault();if(busy)return;
  if(editing)cancel();
  else void toggle();
 }}>
  <div className="lp-row">
   <ArkButton type="button" className="lp-text" aria-expanded={opened} disabled={busy||editing} onClick={()=>void toggle()}><Icon name="lock"/>{label}</ArkButton>
   {opened&&!previous&&!editing&&<ArkButton ref={edit} type="button" className="lp-icon" aria-label={c("edit")} title={c("edit")} onClick={()=>setDraft(saved?.private_body??"")}><Icon name="edit"/></ArkButton>}
  </div>
  {editing?<form onSubmit={e=>{e.preventDefault();void save()}}>
   <ArkTextarea aria-label={t("private")} ref={field} dir="auto" rows={3} maxLength={10000} value={draft} onChange={e=>setDraft(e.target.value)} readOnly={busy}/>
   <div className="lp-actions"><EditAction kind="cancel" label={c("cancel")} type="button" disabled={busy} onClick={cancel}/>
    <EditAction kind="save" label={c("save")} type="submit" disabled={busy||(!saved&&!draft.trim())}/></div>
  </form>:opened&&<p dir="auto">{saved?.private_body||"—"}</p>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}

function Library({lesson,people,planned,catalog,coverage,partial}:Props){
 const t=useTranslations("planner"),confirm=useConfirm();
 const [links,setLinks]=useState(planned),[query,setQuery]=useState(""),[page,setPage]=useState(catalog);
 const [filter,setFilter]=useState("");
 const [active,setActive]=useState(""),[busy,setBusy]=useState(""),[error,setError]=useState("");
 const [loading,setLoading]=useState(false),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 const search=useRef<HTMLInputElement>(null),pending=useRef(false),requests=useRef(new Map<string,string>());
 const generation=useRef(0);
 async function find(text:string,offset:number,token:number){
  setLoading(true);setFailed(false);
  try{
   const result:Page=await read("/api/training/materials?"+new URLSearchParams({limit:"24",query:text,offset:String(offset)}));
   if(token===generation.current)setPage(old=>offset?{materials:[...new Map([...old.materials,...result.materials].map(m=>[m.id,m])).values()],nextOffset:result.nextOffset}:result);
  }catch{if(token===generation.current)setFailed(true)}
  finally{if(token===generation.current)setLoading(false)}
 }
 useEffect(()=>{
  const token=++generation.current;
  if(!query.trim()&&!retry)return;
  const timer=setTimeout(()=>void find(query.trim(),0,token),180);
  return ()=>{clearTimeout(timer);generation.current=token+1};
 },[query,retry]);
 function change(text:string){
  setQuery(text);setActive("");setFailed(false);setLoading(!!text.trim());setRetry(0);
  if(!text.trim())setPage(catalog);
 }
 async function update(item:Item,link?:PlanItem){
  if(pending.current)return;
  pending.current=true;setBusy(item.id);setError("");
  const title=item.title;
  const sessionId=lesson.id;
  try{
   if(link){
    const impact=await action("unlinkImpact",{linkId:link.linkId});
    if(impact.revision!==link.revision||impact.materialId!==item.id||!impact.canUnlink||!impact.evidencePreserved)throw Error("409");
    if(!await confirm({message:t("removeConfirm",{title}),confirmLabel:t("remove",{title})}))return;
    await action("unlink",{linkId:link.linkId,expectedRevision:link.revision,confirmed:true});
    setLinks(old=>old.filter(l=>l.linkId!==link.linkId));
   }else{
    const requestId=requests.current.get(item.id)??crypto.randomUUID();
    requests.current.set(item.id,requestId);
    const result=await action("create",{sessionId,materialId:item.id,requestId,confirmed:true});
    const row=result.link;
    if(row.session_id!==sessionId||row.material_id!==item.id||row.student_id!==null)throw Error();
    setLinks(old=>[...old,{...item,linkId:row.id,revision:row.revision}]);
    requests.current.delete(item.id);
   }
   requestAnimationFrame(()=>{
    if(document.activeElement===document.body){
     const target=document.getElementById("prep-toggle-"+item.id)??search.current;
     target?.focus({preventScroll:true});
    }
   });
  }catch(e){setError(t(e instanceof Error&&["404","409"].includes(e.message)?"conflict":"failed"))}
  finally{pending.current=false;setBusy("")}
 }
 const linked=new Set(links.map(l=>l.id));
 function covered(id:string){
  const evidence=coverage[id]??{};
  return people.filter(p=>["taught","completed"].includes(evidence[p.id])).length;
 }
 function category(count:number){return !count?"unrecorded":count===people.length?"covered":"partial"}
 const available=page.materials.filter(m=>!linked.has(m.id)&&(!filter||category(covered(m.id))===filter));
 function tile(m:Item,link?:PlanItem){
  const evidence=coverage[m.id]??{};
  const count=covered(m.id);
  const title=m.title,expanded=active===m.id;
  const button=t(link?"remove":"add",{title});
  const score=!count?"none":count===people.length?"all":"some";
  const icon=link?"remove":"add";
  const label=t("coverage",{count,total:people.length});
  return <li key={link?.linkId??m.id} className="lp-tile" data-planned={!!link} data-material={m.id} onKeyDown={e=>{
   if(expanded&&e.key==="Escape"){e.preventDefault();e.stopPropagation();setActive("");e.currentTarget.querySelector<HTMLButtonElement>("[data-prep-row]")?.focus()}
  }}>
   <div className="lp-row">
    <ArkButton type="button" className="lp-item" data-prep-row aria-expanded={expanded} onClick={()=>setActive(expanded?"":m.id)}>
     <span className="lp-badge" data-kind={m.kind}><Icon name={m.kind}/></span>
     <bdi>{title}</bdi>
     <span className="lp-score" title={label} aria-label={label} data-state={score}>
      <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" opacity=".16"/><circle cx="16" cy="16" r="13" pathLength="100" strokeDasharray={100*count/people.length+" 100"}/></svg>
      <bdi>{partial&&count<people.length?"≥":""}{count}/{people.length}</bdi>
     </span>
    </ArkButton>
    <ArkButton type="button" id={"prep-toggle-"+m.id} className="lp-icon lp-toggle" aria-label={button} title={button}
      aria-disabled={!!busy} aria-busy={busy===m.id} onClick={()=>void update(m,link)}><Icon name={icon}/></ArkButton>
   </div>
   {expanded&&<div className="lp-breakdown">
    {people.map(person=><div key={person.id} className="lp-row"><bdi>{person.name}</bdi>
     <span data-stage={evidence[person.id]}>{t(evidence[person.id]??(partial?"unknown":"unrecorded"))}</span></div>)}
    <RecordLink href={"/learning?material="+m.id+"#material-library"}>{t("open")}<Icon name="out"/></RecordLink>
   </div>}
  </li>;
 }
 return <div className="lp-library">
  <section className="lp-card lp-plan" aria-label={t("plan")}>
   <h2><Icon name="plan"/>{t("plan")}<span>{links.length}</span></h2>
   {links.length?<ul onKeyDown={keys}>{links.map(link=>tile(link,link))}</ul>:
    <ArkButton className="lp-empty" type="button" onClick={()=>search.current?.focus()}><Icon name="add"/>{t("choose")}</ArkButton>}
   {error&&<p role="alert">{error}</p>}
  </section>
  <section className="lp-card" aria-label={t("library")}>
   <div className="lp-row"><h2><Icon name="library"/>{t("library")}</h2>
    <Link className="lp-icon" href="/learning#material-library" title={t("manage")} aria-label={t("manage")}><Icon name="out"/></Link>
   </div>
   <label className="lp-search"><Icon name="search"/><ArkInput ref={search} type="search" maxLength={120} value={query} onChange={e=>change(e.target.value)}
    onKeyDown={e=>{if(e.key==="Escape"&&query){e.preventDefault();e.stopPropagation();change("")}}} placeholder={t("search")} aria-label={t("search")}/></label>
   {!partial&&<div className="lp-key">{(["covered","partial","unrecorded"] as const).map(k=>
    <ArkButton key={k} type="button" aria-pressed={filter===k} onClick={()=>setFilter(filter===k?"":k)}><i/>{t(k)}</ArkButton>)}</div>}
   {partial&&<p role="status">{t("limited")}</p>}
   {failed?<ArkButton className="lp-text" onClick={()=>setRetry(n=>n+1)}>{t("retry")}</ArkButton>:loading?<p role="status">{t("loading")}</p>:
    <><ul onKeyDown={keys}>{available.map(m=>tile(m))}</ul>
    {page.nextOffset!==null?<ArkButton type="button" className="lp-text" onClick={()=>void find(query.trim(),page.nextOffset!,generation.current)}>{t("more")}</ArkButton>:
     !available.length&&<p role="status">{t("empty")}</p>}</>}
  </section>
 </div>;
}

function CalendarTile({start,zone}:{start:string;zone:string}){
 const locale=useLocale(),instant=new Date(start);
 const format=(options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(locale,{...options,timeZone:zone}).format(instant);
 return <time className="lp-date" dateTime={start} aria-label={format({dateStyle:"full"})}>
  <span>{format({month:"short"})}</span>
  <strong>{format({day:"numeric"})}</strong>
  <span>{format({weekday:"short"})}</span>
 </time>;
}

export function LessonPlanner(props:Props){
 const {people,previous,lesson,note,children,back}=props;
 const t=useTranslations("planner"),locale=useLocale(),c=useTranslations("common");
 const instant=new Date(lesson.startsAt),zone=lesson.timeZone;
 const date=(when:Date,timeZone:string)=>new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",weekday:"short",timeZone}).format(when);
 const time=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:zone}).format(instant);
 return <section className="lp" aria-label={t("prepare")} id="lesson-preparation">
  <header>
   <Link href={back} className="lp-icon" title={c("back")} aria-label={c("back")}><Icon name="back"/></Link>
   <div><small>{t("prepare")}</small><h1><bdi>{lesson.title}</bdi></h1></div>
   <time dateTime={lesson.startsAt}><Icon name="clock"/><bdi>{date(instant,zone)}</bdi><strong dir="ltr">{time}</strong><span>{t("minutes",{count:lesson.durationMinutes})}</span><bdi>{zone}</bdi></time>
  </header>
  <div className="lp-grid">
   <div className="lp-left">
    <section className="lp-card" aria-label={t("students")}>
     <h2><Icon name="roster"/>{t("students")}<span>{people.length}</span></h2>
     <div onKeyDown={keys}>{people.map((p,i)=><Learner people={people} lesson={lesson} first={!i} key={p.id} person={p}/>)}</div>
    </section>
    {previous&&<section className="lp-card lp-previous">
     <RecordLink rank={1} className="lp-row" href={"/coaching/lessons/"+previous.id} title={previous.title}>
      <CalendarTile start={previous.start} zone={previous.zone}/>
      <div className="lp-last-title"><h2>{t("last")}</h2><bdi>{previous.title}</bdi></div>
      <Icon name="out"/>
     </RecordLink>
     {previous.notes.map((n,i)=><p key={i} dir="auto">{n}</p>)}
     <PrivateNote id={previous.id} previous/>
    </section>}
    {children}
    <section className="lp-card"><h2><Icon name="edit"/>{t("notes")}</h2>
     {note&&<p dir="auto">{note}</p>}<PrivateNote id={lesson.id}/>
    </section>
   </div>
   <Library {...props}/>
  </div>
 </section>;
}
