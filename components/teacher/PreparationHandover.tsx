"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton} from "@/components/ui/ark-controls";
import {lessonHandoverRowsSchema,lessonHandoverAckReceiptSchema,type LessonHandoverRow,type LessonHandoverSummary} from "@/lib/lesson-handover-contract";

type Props={sessionId:string;updatedAt:string;timeZone:string;initial?:LessonHandoverSummary;participants?:{id:string;name:string}[]};
async function handover(action:"read"|"acknowledge",input:object,signal:AbortSignal){
 const res=await fetch("/api/coaching/lesson-handover",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({action,input}),signal});
 if(!res.ok)throw new Error(String(res.status));
 return res.json();
}
async function readSummary(sessionId:string,signal:AbortSignal):Promise<LessonHandoverSummary>{
 const res=await fetch("/api/coaching/lesson-preparation?"+new URLSearchParams({sessionId}),{cache:"no-store",signal});
 if(!res.ok)throw new Error("PREPARATION_UNAVAILABLE");
 const value=(await res.json()).handover;
 if(!value||value.status!=="ready"||!Number.isInteger(value.pending)||!Number.isInteger(value.acknowledged)||value.pending<0||value.acknowledged<0||value.pending+value.acknowledged>100)
  return {status:"unavailable",pending:null,acknowledged:null};
 return value;
}
export function PreparationHandover({sessionId,updatedAt,timeZone,initial,participants=[]}:Props){
 const t=useTranslations("lessonHandover"),common=useTranslations("common"),locale=useLocale();
 const [summary,setSummary]=useState<LessonHandoverSummary|undefined>(initial);
 const [rows,setRows]=useState<LessonHandoverRow[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const controller=useRef<AbortController|null>(null),pending=useRef(false),request=useRef<{signature:string;id:string}|null>(null);
 const toggle=useRef<HTMLButtonElement>(null);
 const key=(r:LessonHandoverRow)=>r.sourceSessionId+":"+r.scopeKey;
 useEffect(()=>{
  if(initial){setSummary(initial);return}
  const abort=new AbortController();
  void readSummary(sessionId,abort.signal).then(s=>{if(!abort.signal.aborted)setSummary(s)}).catch(()=>{if(!abort.signal.aborted)setSummary({status:"unavailable",pending:null,acknowledged:null})});
  return ()=>abort.abort();
 },[sessionId,initial]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function load(signal:AbortSignal){
  const result=lessonHandoverRowsSchema.parse(await handover("read",{sessionId,direction:"target",confirmedPrivate:true},signal));
  if(result.some(row=>row.targetSessionId!==sessionId))throw new Error("STALE_TARGET");
  if(signal.aborted)return;
  setRows(result);setSummary({status:"ready",pending:result.filter(r=>!r.acknowledged).length,acknowledged:result.filter(r=>r.acknowledged).length});
 }
 async function run(work:(signal:AbortSignal)=>Promise<void>){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError("");
  const abort=new AbortController();controller.current=abort;
  try{await work(abort.signal)}
  catch(e){if(!abort.signal.aborted)setError(t(e instanceof Error&&e.message==="409"?"changed":"failed"))}
  finally{if(!abort.signal.aborted){pending.current=false;setBusy(false)}}
 }
 function acknowledge(row:LessonHandoverRow){
  const payload={sourceSessionId:row.sourceSessionId,scopeKey:row.scopeKey,revision:row.revision,targetSessionId:sessionId,expectedTargetUpdatedAt:updatedAt,confirmed:true};
  const signature=JSON.stringify(payload);
  if(request.current?.signature!==signature)request.current={signature,id:crypto.randomUUID()};
  void run(async signal=>{
   const receipt=lessonHandoverAckReceiptSchema.parse(await handover("acknowledge",{...payload,requestId:request.current!.id},signal));
   if(receipt.targetSessionId!==sessionId||receipt.sourceSessionId!==row.sourceSessionId||receipt.scopeKey!==row.scopeKey||receipt.revision!==row.revision)throw new Error("STALE_TARGET");
   await load(signal);if(!signal.aborted){request.current=null;requestAnimationFrame(()=>toggle.current?.focus({preventScroll:true}));}
  });
 }
 const total=summary?.status==="ready"?summary.pending+summary.acknowledged:null;
 if(total===0&&rows===null&&!error)return null;
 return <section aria-label={t("preparationTitle")} className="space-y-3 rounded-lg border border-border p-3 min-w-0">
  <div className="flex items-center gap-2">
   <svg className="size-6 shrink-0 text-primary" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4"/></svg>
   <h4 className="font-semibold">{t("preparationTitle")}</h4>
   {summary?.status==="ready"&&summary.pending>0&&<strong className="ms-auto text-xl tabular-nums text-primary" data-handover-pending={summary.pending}>{summary.pending}</strong>}
  </div>
  {summary?.status==="ready"?<p className="text-sm text-muted" role="status">{t("preparationCounts",{pending:summary.pending,acknowledged:summary.acknowledged})}</p>:<p role="status" className="text-sm text-muted">{summary?t("preparationUnavailable"):common("loading")}</p>}
  <ArkButton ref={toggle} type="button" className="ccp-quiet-action" aria-expanded={rows!==null} disabled={busy||!summary} onClick={()=>{if(rows!==null){setRows(null);setError("")}else void run(load)}}>
   {t(rows!==null?"hide":"show")}
  </ArkButton>
  {error&&<p role="alert">{error}</p>}
  {rows?.length===0&&<p>{t("preparationEmpty")}</p>}
  {rows?.map(row=><article key={key(row)} data-handover-source={row.sourceSessionId} className="space-y-2 border-t border-border pt-3">
   <div className="flex flex-wrap items-center gap-2 text-sm">
    <bdi dir="auto">{row.scopeKind==="learner"?participants.find(p=>p.id===row.learnerId)?.name??t("individual"):t("wholeLesson")}</bdi>
    <Link className="text-primary underline" prefetch={false} href={"/coaching/lessons/"+row.sourceSessionId}><bdi dir="auto">{row.sourceTitle}</bdi>{" · "}<time dateTime={row.sourceStartsAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone}).format(new Date(row.sourceStartsAt))}</time></Link>
   </div>
   <p dir="auto" className="ccp-record-prose whitespace-pre-wrap break-words">{row.privateBody}</p>
   {row.acknowledged?<p className="ccp-status" data-tone="success">{t("acknowledged")}</p>:<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>acknowledge(row)}>{t("acknowledge")}</ArkButton>}
  </article>)}
  {rows!==null&&<p className="text-sm text-muted">{t("privateHint")}</p>}
 </section>;
}
