"use client";
import {useEffect,useRef,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {EditAction} from "@/components/ui/button";
import {RatingTrend,RatingPeriodControl,filterRatingPeriod,type RatingPeriod} from "@/components/ui/student-visuals";
import {customRatingPageSchema,type CustomRatingPage} from "@/lib/custom-rating-contract";

export function StudentCustomRatings({studentId,today}:{studentId:string;today:string}){
 const t=useTranslations("customRatings"),common=useTranslations("common"),history=useTranslations("ratingHistory"),locale=useLocale();
 const [page,setPage]=useState<CustomRatingPage|null>(null),[draft,setDraft]=useState<"create"|"record"|null>(null);
 const [name,setName]=useState(""),[rating,setRating]=useState(""),[date,setDate]=useState(today),[period,setPeriod]=useState<RatingPeriod>("all");
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const lock=useRef(false),pending=useRef<{signature:string;input:Record<string,unknown>}|null>(null);
 const add=useRef<HTMLButtonElement>(null),record=useRef<HTMLButtonElement>(null),field=useRef<HTMLInputElement>(null);
 async function send(action:string,input:Record<string,unknown>,signal?:AbortSignal){
  const res=await fetch("/api/students/custom-ratings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input:{studentId,...input}}),signal,cache:"no-store"});
  if(!res.ok)throw Error();return res.json();
 }
 async function read(sourceId?:string,offset=0,signal?:AbortSignal){
  const next=customRatingPageSchema.parse(await send("read",{sourceId,offset,limit:50},signal));
  if(signal?.aborted)return;
  setPage(old=>offset&&old?.sourceId===next.sourceId?{...next,observations:[...new Map([...old.observations,...next.observations].map(r=>[r.id,r])).values()]}:next);
 }
 useEffect(()=>{const controller=new AbortController();setBusy(true);read(undefined,0,controller.signal).catch(()=>{if(!controller.signal.aborted)setError(true)}).finally(()=>{if(!controller.signal.aborted)setBusy(false)});return()=>controller.abort();},[studentId]);
 useEffect(()=>{if(draft)field.current?.focus();},[draft]);
 function close(){const trigger=draft==="create"?add:record;setDraft(null);requestAnimationFrame(()=>trigger.current?.focus());}
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError(false);try{await fn()}catch{setError(true)}finally{lock.current=false;setBusy(false)}}
 async function save(){
  if(!draft)return;
  const payload=draft==="create"?{name:name.trim()}:{sourceId:page?.sourceId,rating:Number(rating),observedOn:date};
  if(draft==="create"?!name.trim():!page?.sourceId||rating.trim()===""||!Number.isInteger(Number(rating))||Number(rating)<0||Number(rating)>4000||!date||date>today)return;
  const signature=JSON.stringify([draft,payload]);
  if(pending.current?.signature!==signature)pending.current={signature,input:{...payload,...(draft==="create"?{sourceId:crypto.randomUUID()}:{observationId:crypto.randomUUID()}),requestId:crypto.randomUUID(),confirmed:true}};
  const input=pending.current.input;
  await run(async()=>{await send(draft,input);await read(String(input.sourceId));pending.current=null;close();});
 }
 const points=filterRatingPeriod((page?.observations??[]).slice().reverse().map(r=>({date:r.observed_on,value:r.rating})),period);
 return <section className="ccp-student-journal mt-6" aria-label={t("title")}>
  <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{t("title")}</h2><ArkButton ref={add} className="ccp-student-symbol-button" type="button" aria-label={t("addSource")} title={t("addSource")} disabled={busy||draft!==null} onClick={()=>{setName("");setDraft("create")}}>+</ArkButton></div>
  <p className="text-sm text-muted">{t("manualOnly")}</p>
  {page&&<div className="ccp-rating-periods flex-wrap" role="group" aria-label={t("chooseSource")}>{page.sources.map(s=><ArkButton key={s.id} type="button" aria-pressed={s.id===page.sourceId} disabled={busy||draft!==null} onClick={()=>{setPeriod("all");void run(()=>read(s.id))}}>{s.name}</ArkButton>)}</div>}
  {page?.sourceId&&<div className="flex justify-end"><ArkButton ref={record} className="ccp-student-symbol-button" type="button" aria-label={t("recordRating")} title={t("recordRating")} disabled={busy||draft!==null} onClick={()=>{setRating("");setDate(today);setDraft("record")}}>+</ArkButton></div>}
  {draft&&<form className="flex flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();void save()}} onKeyDown={e=>{if(e.key==="Escape"&&!busy){e.preventDefault();e.stopPropagation();close()}}}>
   {draft==="create"?<ArkInput ref={field} required maxLength={80} aria-label={t("sourceName")} placeholder={t("sourceName")} value={name} disabled={busy} onChange={e=>setName(e.target.value)}/>:<>
    <ArkInput ref={field} type="number" min={0} max={4000} step={1} required aria-label={t("ratingValue")} placeholder={t("ratingValue")} value={rating} disabled={busy} onChange={e=>setRating(e.target.value)}/>
    <ArkInput type="date" required max={today} aria-label={t("observedOn")} value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/>
   </>}
   <EditAction kind="cancel" type="button" label={common("cancel")} disabled={busy} onClick={close}/><EditAction kind="save" type="submit" label={common("save")} disabled={busy}/>
  </form>}
  {busy&&<p role="status" className="text-sm text-muted">{t("loading")}</p>}
  {error&&<p role="alert" className="text-sm text-error">{t("failed")} <ArkButton type="button" disabled={busy||draft!==null} onClick={()=>void run(()=>read(page?.sourceId??undefined))}>{t("retry")}</ArkButton></p>}
  {page&&!page.sources.length&&!draft&&<p className="text-sm text-muted">{t("empty")}</p>}
  {page?.sourceId&&<>
   <RatingTrend key={page.sourceId+":"+period} points={points} locale={locale} label={t("title")+" · "+page.sources.find(s=>s.id===page.sourceId)?.name} emptyLabel={t("emptyHistory")} fullDate/>
   <RatingPeriodControl value={period} onChange={setPeriod} labels={{week:history("week"),month:history("month"),year:history("year"),all:history("allTime")}} label={history("period")}/>
   {page.nextOffset!==null&&<ArkButton type="button" disabled={busy||draft!==null} onClick={()=>void run(()=>read(page.sourceId??undefined,page.nextOffset??0))}>{t("loadEarlier")}</ArkButton>}
  </>}
 </section>
}
