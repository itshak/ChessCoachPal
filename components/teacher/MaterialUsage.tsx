"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton} from "@/components/ui/ark-controls";
import {Disclosure} from "@/components/ui/disclosure";
import type {summarizeMaterialUse} from "@/lib/material-aggregate";
import {LibraryIcon} from "./LibraryIcon";

type Usage=ReturnType<typeof summarizeMaterialUse>;
const stages=["assigned","taught","completed"] as const;
const size=6;
export function MaterialUsage({materialId,workplaceId}:{materialId:string;workplaceId:string|null}){
 const t=useTranslations("materialCatalog"),h=useTranslations("materialHistory"),common=useTranslations("common"),nav=useTranslations("nav"),locale=useLocale();
 const [usage,setUsage]=useState<Usage|null>(null);
 const [offset,setOffset]=useState(0),[retry,setRetry]=useState(0);
 const [status,setStatus]=useState<"loading"|"ready"|"failed">("loading");
 const labels={assigned:h("statusAssigned"),taught:h("statusTaught"),completed:h("statusCompleted")};
 useEffect(()=>{
  const controller=new AbortController();
  const params=new URLSearchParams({materialId,aggregate:"true",usage:"true",offset:String(offset),limit:String(size)});
  if(workplaceId)params.set("workplaceId",workplaceId);
  void fetch("/api/coaching/materials?"+params,{cache:"no-store",signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error("usage");
   const {usage:data}=await response.json();
   if(!data||!Array.isArray(data.people))throw Error("usage");
   if(controller.signal.aborted)return;
   if(offset&&!data.people.length){setOffset(0);return;}
   setUsage(data);setStatus("ready");
  }).catch(()=>{if(!controller.signal.aborted)setStatus("failed")});
  return ()=>controller.abort();
 },[materialId,workplaceId,offset,retry]);
 const date=(value:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
 if(status==="failed")return <ArkButton type="button" className="ml-retry" onClick={()=>{setStatus("loading");setRetry(n=>n+1);}}><LibraryIcon name="restore"/>{common("retry")}</ArkButton>;
 if(!usage)return <div role="status" className="ml-use-loading"><span className="sr-only">{common("loading")}</span></div>;
 const faces=usage.people.filter(p=>p.lastUse).slice(0,4);
 function page(value:number){setStatus("loading");setOffset(value);}
 return <section className="ml-use" aria-label={t("usage")} aria-busy={status==="loading"}>
  <div className="ml-totals">
   <div title={t("usedBy")}><LibraryIcon name="people"/><strong data-use="students">{usage.students}</strong><span aria-hidden="true">{nav("students")}</span><span className="sr-only">{t("usedBy")}</span></div>
   <div><LibraryIcon name="lesson"/><strong data-use="lessons">{usage.lessons}</strong><span>{nav("lessons")}</span></div>
  </div>
  {usage.lastUse&&<div className="ml-last" title={t("lastUse")}><LibraryIcon name="clock"/><span className="sr-only">{t("lastUse")}</span><time dateTime={usage.lastUse}>{date(usage.lastUse)}</time></div>}
  {usage.people.length>0&&<Disclosure inlineRecord className="ml-students" label={<>
   <span className="sr-only">{t("usage")}</span>
   <span className="ml-faces" aria-hidden="true">{faces.map(p=><bdi key={p.studentId}>{Array.from(p.name?.trim()||"—")[0]}</bdi>)}{!faces.length&&<><LibraryIcon name="assigned"/>{labels.assigned}</>}</span>
  </>}>
   <div className="ml-stages">{stages.map(stage=><span key={stage} data-stage={stage}><LibraryIcon name={stage}/>{labels[stage]}<strong>{usage[stage]}</strong></span>)}</div>
   {usage.people.map(p=><Link className="ml-person" key={p.studentId} href={"/students/"+p.studentId}>
    <bdi>{p.name||"—"}</bdi>
    {stages.filter(stage=>p[stage]).map(stage=><span key={stage} data-stage={stage} title={labels[stage]}><LibraryIcon name={stage}/><span className="sr-only">{labels[stage]}</span></span>)}
   </Link>)}
   {(offset>0||usage.nextOffset!==null)&&<div className="ml-use-pages">
    <ArkButton type="button" disabled={!offset||status==="loading"} aria-label={common("previous")} onClick={()=>page(offset-size)}><LibraryIcon name="previous"/></ArkButton>
    <ArkButton type="button" disabled={usage.nextOffset===null||status==="loading"} aria-label={common("next")} onClick={()=>page(usage.nextOffset??offset)}><LibraryIcon name="next"/></ArkButton>
   </div>}
  </Disclosure>}
 </section>;
}
