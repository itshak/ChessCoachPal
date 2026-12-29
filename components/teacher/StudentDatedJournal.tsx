"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {ArkButton,ArkTextarea} from "@/components/ui/ark-controls";
import {EditAction} from "@/components/ui/button";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {StudentLessonNotes,type StudentEvidenceJournalProps} from "./StudentLessonNotes";
import {toLocalDateString} from "@/lib/schedule";
import {studentJournalPageSchema,studentJournalReceiptSchema,type StudentJournalEntry} from "@/lib/student-journal-contract";

async function send(action:"read"|"write",input:object,signal:AbortSignal){
 const res=await fetch("/api/students/journal",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input}),signal});
 if(!res.ok)throw new Error(String(res.status));
 return res.json();
}
type Draft={noteId:string;revision:number;body:string};
export function StudentDatedJournal({studentId,timeZone,...evidence}:StudentEvidenceJournalProps){
 const t=useTranslations("studentJournal"),common=useTranslations("common"),locale=useLocale(),confirm=useConfirm();
 const [entries,setEntries]=useState<StudentJournalEntry[]|null>(null),[next,setNext]=useState<string|null>(null),[draft,setDraft]=useState<Draft|null>(null);
 const [history,setHistory]=useState<{noteId:string;entries:StudentJournalEntry[];next:number|null}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const controller=useRef<AbortController|null>(null),pending=useRef(false),request=useRef<{signature:string;id:string}|null>(null);
 const field=useRef<HTMLTextAreaElement>(null),add=useRef<HTMLButtonElement>(null),origin=useRef<HTMLElement|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const date=(value:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone}).format(new Date(value));
 async function run(work:(signal:AbortSignal)=>Promise<void>){
  if(pending.current)return;pending.current=true;setBusy(true);setError("");setNotice("");
  const abort=new AbortController();controller.current=abort;
  try{await work(abort.signal)}catch(e){if(!abort.signal.aborted)setError(t(e instanceof Error&&e.message==="409"?"noteConflict":"journalUnavailable"))}
  finally{if(!abort.signal.aborted){pending.current=false;setBusy(false)}}
 }
 async function read(signal:AbortSignal,beforeNoteId?:string){
  const result=studentJournalPageSchema.parse(await send("read",{studentId,confirmedPrivate:true,...(beforeNoteId?{beforeNoteId}:{})},signal));
  if(result.studentId!==studentId)throw Error();
  if(!signal.aborted){if(!beforeNoteId)setHistory(null);setEntries(old=>beforeNoteId?[...new Map([...(old??[]),...result.entries].map(x=>[x.noteId,x])).values()]:result.entries);setNext(result.nextNoteId)}
 }
 function edit(row?:StudentJournalEntry){
  origin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setDraft({noteId:row?.noteId??crypto.randomUUID(),revision:row?.revision??0,body:row?.privateBody??""});setHistory(null);
  requestAnimationFrame(()=>field.current?.focus());
 }
 const restore=useRef<string|null>(null);
 function end(){
  restore.current=draft?.revision?draft.noteId:"add";
  setDraft(null);
 }
 useLayoutEffect(()=>{
  if(!restore.current||busy||draft)return;
  const target=restore.current==="add"?add.current:document.getElementById("student-journal-edit-"+restore.current);
  restore.current=null;
  if(document.activeElement===document.body||document.activeElement===origin.current){
   (target??add.current)?.focus({preventScroll:true});
  }
 },[busy,draft]);
 async function write(noteId:string,revision:number,body:string|null,signal:AbortSignal){
  const input={studentId,noteId,expectedRevision:revision,privateBody:body,confirmed:true};
  const signature=JSON.stringify(input);if(request.current?.signature!==signature)request.current={signature,id:crypto.randomUUID()};
  const result=studentJournalReceiptSchema.parse(await send("write",{...input,requestId:request.current.id},signal));
  if(result.noteId!==noteId||result.studentId!==studentId)throw Error();
  // A correction keeps the original recorded instant. Refresh just this
  // revision so editing an older card preserves the cursor and focus origin.
  if(revision){
   const page=studentJournalPageSchema.parse(await send("read",{studentId,noteId,confirmedPrivate:true,limit:1},signal));
   const latest=page.entries[0];
   if(page.studentId!==studentId||latest?.noteId!==noteId||latest.revision<result.revision)throw Error();
   if(!signal.aborted)setEntries(old=>old?.map(row=>row.noteId===noteId?latest:row)??null);
  }else await read(signal);
  if(!signal.aborted){request.current=null;setHistory(null);setNotice(t(result.voided?"noteVoided":"noteSaved"));if(!result.voided)end()}
 }
 async function showHistory(noteId:string,beforeRevision?:number){
  await run(async signal=>{
   const result=studentJournalPageSchema.parse(await send("read",{studentId,noteId,confirmedPrivate:true,...(beforeRevision?{beforeRevision}:{})},signal));
   if(result.studentId!==studentId||result.entries.some(x=>x.noteId!==noteId))throw Error();
   if(!signal.aborted)setHistory(old=>({noteId,entries:beforeRevision&&old?.noteId===noteId?[...old.entries,...result.entries]:result.entries,next:result.nextRevision}));
  })
 }
 const editor=draft&&<form className="ccp-note-form" data-new={draft.revision===0} onSubmit={e=>{e.preventDefault();if(!busy&&draft.body.trim())void run(signal=>write(draft.noteId,draft.revision,draft.body.trim(),signal))}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&!busy&&e.target===field.current){e.preventDefault();if(draft.body.trim())void run(signal=>write(draft.noteId,draft.revision,draft.body.trim(),signal));return;}if(e.key==="Escape"){e.preventDefault();e.stopPropagation();if(busy||e.nativeEvent.isComposing)return;if(!draft.body.trim()||draft.body===(entries?.find(x=>x.noteId===draft.noteId)?.privateBody??""))end();else void confirm({message:t("leaveNoteDraft")}).then(ok=>{if(ok)end()});}}}>
   <label className="min-w-0"><span className="sr-only">{t("noteText")}</span><ArkTextarea ref={field} className="ccp-journal-editor" rows={draft.revision?1:3} maxLength={5000} dir="auto" value={draft.body} readOnly={busy} onChange={e=>setDraft({...draft,body:e.target.value})}/></label>
   <div className="flex gap-2">
    <EditAction type="submit" kind="save" label={common("save")} disabled={busy||!draft.body.trim()}/>
    <EditAction type="button" kind="cancel" label={common("cancel")} disabled={busy} onClick={end}/>
   </div>
  </form>;
 const cards=(entries??[]).map(row=>({id:row.noteId,date:toLocalDateString(new Date(row.recordedAt),timeZone),recordedAt:row.recordedAt,content:<div data-student-journal-note={row.noteId}>
   <article className="ccp-journal-entry-card"><div className="ccp-journal-origin"><strong>{t("privateNotes")}</strong><time dateTime={row.recordedAt}>{date(row.recordedAt)}</time></div>
    {draft?.noteId===row.noteId?editor:<>
    {row.privateBody===null?<p className="text-muted">{t("noteVoided")}</p>:<p dir="auto">{row.privateBody}</p>}
    {row.revision>1&&<small>{t("noteRevision",{revision:row.revision})} · {date(row.revisedAt)}</small>}
    <div className="flex flex-wrap gap-2">
     {row.privateBody!==null&&<><ArkButton type="button" className="ccp-quiet-action" id={"student-journal-edit-"+row.noteId} disabled={busy||draft!==null} onClick={()=>edit(row)}>{t("editDatedNote")}</ArkButton>
      <ArkButton type="button" className="ccp-quiet-action" disabled={busy||draft!==null} onClick={async()=>{if(await confirm({message:t("voidConfirm"),confirmLabel:t("voidNote"),variant:"danger"}))void run(signal=>write(row.noteId,row.revision,null,signal))}}>{t("voidNote")}</ArkButton></>}
     {row.revision>1&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy||draft!==null} aria-expanded={history?.noteId===row.noteId} onClick={()=>history?.noteId===row.noteId?setHistory(null):void showHistory(row.noteId)}>{t("noteHistory")}</ArkButton>}
    </div>
    {history?.noteId===row.noteId&&<div className="space-y-2 border-t border-border pt-3">{history.entries.map(v=><div key={v.revision}><small>{t("noteRevision",{revision:v.revision})} · {date(v.revisedAt)}</small><p dir="auto">{v.privateBody??t("noteVoided")}</p></div>)}
     {history.next!==null&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>void showHistory(row.noteId,history.next!)}>{t("loadEarlier")}</ArkButton>}</div>}
    </>}
   </article>
  </div>}));
 return <StudentLessonNotes {...evidence} studentId={studentId} timeZone={timeZone} privateCards={cards}
 privateReady={entries!==null} privateBusy={busy} privateHasMore={next!==null} privateEditing={draft!==null}
 privateControls={<>  <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted">{t("datedPrivateHint")}</span>
   <ArkButton ref={add} type="button" className="ccp-quiet-action" aria-disabled={busy||draft!==null}
    onClick={()=>{if(!busy&&!draft){if(entries===null)void run(read);else edit()}}}>
    {t(entries===null?"showDatedNotes":"addDatedNote")}
   </ArkButton>
  </div>
  {busy&&<p role="status">{common("loading")}</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
{draft?.revision===0&&editor}</>}
 loadPrivate={()=>{if(next&&!draft)void run(signal=>read(signal,next))}}
 privateFooter={<>
  {entries!==null&&<ArkButton type="button" className="ccp-quiet-action" disabled={busy||draft!==null} onClick={()=>void run(read)}>{t("refreshDatedNotes")}</ArkButton>}
</>}/>;
}
