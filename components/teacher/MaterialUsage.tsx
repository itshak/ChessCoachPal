"use client";
import {RecordLink} from "@/components/ui/record-link";
import {MaterialReads,activity,usageKey,usagePageSize as size} from "@/lib/material-preview-client";
import {useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton} from "@/components/ui/ark-controls";
import {Disclosure} from "@/components/ui/disclosure";
import type {summarizeMaterialUse} from "@/lib/material-aggregate";
import {LibraryIcon} from "./LibraryIcon";

type Usage=ReturnType<typeof summarizeMaterialUse>;
const counterIcons={students:"people",lessons:"lesson"} as const;
const stages=["assigned","taught","completed"] as const;

export function MaterialUsage({materialId,workplaceId,children}:{materialId:string;workplaceId:string|null;children:ReactNode}){
 const t=useTranslations("materialCatalog"),h=useTranslations("materialHistory"),common=useTranslations("common"),nav=useTranslations("nav"),locale=useLocale();
 const [list,setList]=useState<"students"|"lessons"|null>(null);
 const back=useRef<HTMLButtonElement>(null),origin=useRef<HTMLButtonElement|null>(null);
 function close(){
  setList(null);
  if(offset)page(0);
  requestAnimationFrame(()=>origin.current?.focus());
 }
 const cache=useContext(MaterialReads)!;
 const [usage,setUsage]=useState<Usage|null>(()=>cache.peek<Usage>(usageKey(materialId,workplaceId,0))??null);
 const [offset,setOffset]=useState(0),[retry,setRetry]=useState(0);
 const [status,setStatus]=useState<"loading"|"ready"|"failed">("loading");
 const labels={assigned:h("statusAssigned"),taught:h("statusTaught"),completed:h("statusCompleted")};
 useEffect(()=>{
  let active=true;
  void activity(cache,materialId,workplaceId,offset).then(data=>{
   if(!active)return;
   if(offset&&!data.people.length&&!data.sessions.length){setOffset(0);return;}
   setUsage(data);setStatus("ready");
  }).catch(()=>{if(active)setStatus("failed")});
  return ()=>{active=false;};
 },[cache,materialId,workplaceId,offset,retry]);
 const date=(value:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
 const failure=<ArkButton type="button" className="ml-retry" onClick={()=>{setStatus("loading");setRetry(n=>n+1);}}><LibraryIcon name="restore"/>{common("retry")}</ArkButton>;
 if(!usage)return <>{status==="failed"?failure:<div role="status" className="ml-use-loading"><span className="sr-only">{common("loading")}</span></div>}{children}</>;
 const used=usage.people.filter(p=>p.lastUse);
 const faces=used.slice(0,4);
 const names=(people:typeof used)=>people.flatMap(p=>p.name?[{id:p.studentId,name:p.name}]:[]);
 const usedPeers=names(used),allPeers=names(usage.people);
 function page(value:number){setStatus("loading");setOffset(value);}
 function pager(next:number|null){
  return (offset>0||next!==null)&&<div className="ml-use-pages">
   <ArkButton type="button" disabled={!offset||status==="loading"} aria-label={common("previous")} onClick={()=>page(offset-size)}><LibraryIcon name="previous"/></ArkButton>
   <ArkButton type="button" disabled={next===null||status==="loading"} aria-label={common("next")} onClick={()=>page(next??offset)}><LibraryIcon name="next"/></ArkButton>
  </div>;
 }
 return <>
 {list&&<section className="ml-use-list" aria-label={nav(list)} aria-busy={status==="loading"} onKeyDown={e=>{
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();}
 }}>
  <header><ArkButton type="button" ref={back} title={common("back")} aria-label={common("back")} onClick={close}><LibraryIcon name="previous"/></ArkButton>
   <h3>{nav(list)}</h3><strong>{usage[list]}</strong></header>
  {status==="failed"?failure:<>
   {!usage[list]&&<p>{common("noResults")}</p>}
   {list==="students"?used.map((p,index)=>
    <RecordLink rank={index} student={p.name?{row:{id:p.studentId,name:p.name},peers:usedPeers}:undefined} key={p.studentId} href={"/students/"+p.studentId}>
     <span className="ml-initial" aria-hidden="true">{Array.from(p.name?.trim()||"—")[0]}</span>
     <span><bdi>{p.name||"—"}</bdi><time dateTime={p.lastUse!} title={t("lastUse")}>{date(p.lastUse!)}</time></span>
     <LibraryIcon name="next"/>
    </RecordLink>):usage.sessions.map((lesson,index)=>
    <RecordLink rank={index} key={lesson.id} href={"/coaching/lessons/"+lesson.id}>
     <LibraryIcon name="lesson"/>
     <span><bdi>{lesson.title||nav("lessons")}</bdi><time dateTime={lesson.startsAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:lesson.timezone}).format(new Date(lesson.startsAt))}</time></span>
     <LibraryIcon name="next"/>
    </RecordLink>)}
  </>}
  {pager(offset+size<usage[list]?offset+size:null)}
 </section>}
 <div className="ml-summary" hidden={!!list}>
 <section className="ml-use" aria-label={t("usage")} aria-busy={status==="loading"}>
  <div className="ml-totals">
   {(["students","lessons"] as const).map(kind=><ArkButton key={kind} type="button" aria-label={nav(kind)+" "+usage[kind]}
    title={kind==="students"?t("usedBy"):nav(kind)} onClick={e=>{
     origin.current=e.currentTarget;
     if(offset)page(0);
     setList(kind);requestAnimationFrame(()=>back.current?.focus());
    }}>
    <LibraryIcon name={counterIcons[kind]}/><strong data-use={kind}>{usage[kind]}</strong><span>{nav(kind)}</span>
   </ArkButton>)}
  </div>
  {status==="failed"&&failure}
  {usage.lastUse&&<div className="ml-last" title={t("lastUse")}><LibraryIcon name="clock"/><span className="sr-only">{t("lastUse")}</span><time dateTime={usage.lastUse}>{date(usage.lastUse)}</time></div>}
  {usage.people.length>0&&<Disclosure inlineRecord className="ml-students" label={<>
   <span className="sr-only">{t("usage")}</span>
   <span className="ml-faces" aria-hidden="true">{faces.map(p=><bdi key={p.studentId}>{Array.from(p.name?.trim()||"—")[0]}</bdi>)}{!faces.length&&<><LibraryIcon name="assigned"/>{labels.assigned}</>}</span>
  </>}>
   <div className="ml-stages">{stages.map(stage=><span key={stage} data-stage={stage}><LibraryIcon name={stage}/>{labels[stage]}<strong>{usage[stage]}</strong></span>)}</div>
   {usage.people.map((p,index)=><RecordLink rank={index} student={p.name?{row:{id:p.studentId,name:p.name},peers:allPeers}:undefined} className="ml-person" key={p.studentId} href={"/students/"+p.studentId}>
    <bdi>{p.name||"—"}</bdi>
    {stages.filter(stage=>p[stage]).map(stage=><span key={stage} data-stage={stage} title={labels[stage]}><LibraryIcon name={stage}/><span className="sr-only">{labels[stage]}</span></span>)}
   </RecordLink>)}
   {pager(usage.nextOffset)}
  </Disclosure>}
 </section>
 {children}
 </div></>;
}
