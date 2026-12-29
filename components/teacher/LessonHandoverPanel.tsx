"use client";
import Link from "next/link";
import {useRef,useState,useEffect} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {lessonHandoverRowsSchema,lessonHandoverSaveReceiptSchema,lessonHandoverAckReceiptSchema,type LessonHandoverRow} from "@/lib/lesson-handover-contract";

type Person={id:string;name:string};
type Draft={scope:string;revision:number;body:string};
type Snapshot={source:LessonHandoverRow[];target:LessonHandoverRow[]};
class HandoverFailure extends Error{constructor(readonly status:number){super("HANDOVER_REQUEST_FAILED")}}
async function send(action:"read"|"save"|"acknowledge",input:object,signal?:AbortSignal){
 const res=await fetch("/api/coaching/lesson-handover",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input}),signal});
 if(!res.ok)throw new HandoverFailure(res.status);
 return res.json();
}
const field="w-full min-w-0 rounded-lg border border-border bg-background p-3";
export function LessonHandoverPanel({sessionId,updatedAt,canWrite,wholeScope,participants,timezone}:{
 sessionId:string;updatedAt:string;canWrite:boolean;wholeScope:boolean;participants:Person[];timezone:string;
}){
 const t=useTranslations("lessonHandover"),common=useTranslations("common"),locale=useLocale();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Draft|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const pending=useRef(false),controller=useRef<AbortController|null>(null),requestKey=useRef<{signature:string;id:string}|null>(null);
 const textarea=useRef<HTMLTextAreaElement>(null),origin=useRef<HTMLElement|null>(null);
 const draftDirty=draft!==null&&draft.body!==(snapshot?.source.find(row=>row.scopeKey===draft.scope)?.privateBody??"");
 useEffect(()=>()=>controller.current?.abort(),[]);
 function key(payload:object){
  const signature=JSON.stringify(payload);
  if(requestKey.current?.signature!==signature)requestKey.current={signature,id:crypto.randomUUID()};
  return requestKey.current.id;
 }
 async function read(signal:AbortSignal){
  const [source,target]=await Promise.all([
   send("read",{sessionId,direction:"source",confirmedPrivate:true},signal),
   send("read",{sessionId,direction:"target",confirmedPrivate:true},signal),
  ]);
  if(!signal.aborted)setSnapshot({source:lessonHandoverRowsSchema.parse(source),target:lessonHandoverRowsSchema.parse(target)});
 }
 async function run(task:(signal:AbortSignal)=>Promise<void>){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError("");setNotice("");
  const abort=new AbortController();controller.current=abort;
  try{await task(abort.signal)}
  catch(e){if(!abort.signal.aborted)setError(t(e instanceof HandoverFailure&&e.status===409?"changed":"failed"))}
  finally{if(!abort.signal.aborted){pending.current=false;setBusy(false)}}
 }
 function edit(scope:string){
  if(!draft)origin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const old=snapshot?.source.find(x=>x.scopeKey===scope);
  setDraft({scope,revision:old?.revision??0,body:old?.privateBody??""});
  requestAnimationFrame(()=>textarea.current?.focus());
 }
 function endEdit(){setDraft(null);requestAnimationFrame(()=>{if(origin.current?.isConnected)origin.current.focus({preventScroll:true});else document.querySelector<HTMLElement>("[data-handover-add]")?.focus({preventScroll:true})});}
 const label=(x:LessonHandoverRow)=>x.scopeKind==="learner"?participants.find(p=>p.id===x.learnerId)?.name??t("individual"):t("wholeLesson");
 async function save(){
  if(!draft||!canWrite)return;
  const payload={sourceSessionId:sessionId,studentId:draft.scope==="lesson"?null:draft.scope,expectedRevision:draft.revision,
   expectedSourceUpdatedAt:updatedAt,privateBody:draft.body,confirmed:true};
  await run(async signal=>{
   const receipt=lessonHandoverSaveReceiptSchema.parse(await send("save",{...payload,requestId:key(payload)},signal));
   await read(signal);if(signal.aborted)return;
   endEdit();setNotice(t(receipt.cleared?"cleared":"saved"));requestKey.current=null;
  });
 }
 async function acknowledge(row:LessonHandoverRow){
  const payload={sourceSessionId:row.sourceSessionId,scopeKey:row.scopeKey,revision:row.revision,targetSessionId:sessionId,expectedTargetUpdatedAt:updatedAt,confirmed:true};
  await run(async signal=>{
   lessonHandoverAckReceiptSchema.parse(await send("acknowledge",{...payload,requestId:key(payload)},signal));
   await read(signal);if(!signal.aborted){setNotice(t("acknowledged"));requestKey.current=null}
  });
 }
 return <section className="space-y-3 border-b border-border pb-5" aria-label={t("title")}>
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{t("title")}</h2>
   <ArkButton type="button" className="ccp-quiet-action" aria-expanded={snapshot!==null} disabled={busy||draft!==null} onClick={()=>{if(snapshot){setSnapshot(null);setNotice("");setError("")}else void run(read)}}>
    {t(snapshot?"hide":"show")}
   </ArkButton></div>
  {busy&&<p role="status">{common("loading")}</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {snapshot&&<>
   {snapshot.target.length>0&&<div className="space-y-3">
    <h3 className="font-semibold">{t("fromPrevious")}</h3>
    {snapshot.target.map(row=><article key={row.sourceSessionId+":"+row.scopeKey} data-handover-target={row.sourceSessionId} className="ccp-record-section space-y-2">
     <div className="flex items-center justify-between gap-2 flex-wrap"><bdi dir="auto">{label(row)}</bdi>
      <Link className="text-primary underline" href={"/coaching/lessons/"+row.sourceSessionId}><bdi>{row.sourceTitle}</bdi>{" · "}<time dateTime={row.sourceStartsAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:timezone}).format(new Date(row.sourceStartsAt))}</time></Link></div>
     <p className="ccp-record-prose" dir="auto">{row.privateBody}</p>
     {row.acknowledged?<p className="ccp-status" data-tone="success">{t("acknowledged")}</p>:
      <ArkButton type="button" disabled={busy||draft!==null} className="ccp-quiet-action" onClick={()=>void acknowledge(row)}>{t("acknowledge")}</ArkButton>}
    </article>)}
   </div>}
   <h3 className="font-semibold">{t("nextLesson")}</h3>
   {snapshot.source.filter(row=>row.privateBody).map(row=><article key={row.scopeKey} className="space-y-1">
    <div className="flex items-center justify-between gap-2"><bdi dir="auto">{label(row)}</bdi>
     {canWrite&&(row.scopeKey==="lesson"?wholeScope:participants.some(p=>p.id===row.scopeKey))&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy||draft!==null} onClick={()=>edit(row.scopeKey)} aria-label={t("editNote",{scope:label(row)})}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1 12-12-5-5L4 14z"/></svg></ArkButton>}</div>
    <p className="ccp-record-prose" dir="auto">{row.privateBody}</p>
    <p className="ccp-record-meta">{row.targetSessionId&&!draft?<Link className="text-primary underline" href={"/coaching/lessons/"+row.targetSessionId}>{row.acknowledged?t("acknowledged"):t("assigned")}</Link>:row.acknowledged?t("acknowledged"):row.targetSessionId?t("assigned"):t("pending")}</p>
   </article>)}
   {!snapshot.source.some(row=>row.privateBody)&&!draft&&<p className="ccp-record-meta">{t("empty")}</p>}
   {canWrite&&!draft&&(wholeScope||participants.length>0)&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} data-handover-add onClick={()=>edit(wholeScope?"lesson":participants[0].id)}>{t("addNote")}</ArkButton>}
   {draft&&<div className="space-y-2">
    <label className="block">{t("scope")}<ArkSelect className={field} disabled={busy||draftDirty} value={draft.scope} onChange={e=>edit(e.target.value)}>
     {wholeScope&&<option value="lesson">{t("wholeLesson")}</option>}{participants.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
    </ArkSelect></label>
    <label className="block">{t("privateNote")}<ArkTextarea ref={textarea} className={field} rows={3} maxLength={5000} dir="auto" disabled={busy} value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value})}/></label>
    <div className="flex flex-wrap gap-2">
     <ArkButton type="button" className="ccp-primary-action" disabled={busy||(!draft.body.trim()&&draft.revision===0)} onClick={()=>void save()}>{draft.body.trim()?common("save"):t("clear")}</ArkButton>
     <ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={endEdit}>{common("cancel")}</ArkButton>
    </div>
   </div>}
   <p className="ccp-record-meta">{t("privateHint")}</p>
  </>}
 </section>;
}
