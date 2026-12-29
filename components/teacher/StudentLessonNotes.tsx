"use client";
import Link from "next/link";
import {ArkButton} from "@/components/ui/ark-controls";
import {useTranslations,useLocale} from "next-intl";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import "@/components/ui/student-visuals.css";
import {toLocalDateString} from "@/lib/schedule";
import {journalWindow,compareJournalTimeline,projectHistoricalGoals,type GoalHistoryRow} from "@/lib/student-journal-timeline";

export type StudentLessonNote={id:string;sessionId:string;title:string;body:string;privateBody:string;sharedWithContacts:boolean;emailedAt:string|null;lessonDate:string;updatedAt:string};
type MaterialNote={id:string;material_id:string;session_id:string|null;occurred_on:string;created_at:string;note:string;learning_materials:{title:string}|null};
export type ProgressNote={id:string;date:string;title:string;note:string};
type Page={entries:MaterialNote[];nextOffset:number|null};
export type StudentEvidenceJournalProps={notes:StudentLessonNote[];progressNotes:ProgressNote[];studentId:string;timeZone:string;partial?:boolean;unavailable?:boolean};
export type PrivateJournalCard={id:string;date:string;recordedAt:string;content:ReactNode};
export function StudentLessonNotes({notes,progressNotes,studentId,timeZone,partial=false,unavailable=false,privateCards,privateControls,privateFooter,loadPrivate,privateReady=false,privateBusy=false,privateHasMore=false,privateEditing=false}:StudentEvidenceJournalProps&{privateCards?:PrivateJournalCard[];privateControls?:ReactNode;privateFooter?:ReactNode;loadPrivate?:()=>void;privateReady?:boolean;privateBusy?:boolean;privateHasMore?:boolean;privateEditing?:boolean}){
 const t=useTranslations("studentJournal"),lesson=useTranslations("lessonNotes"),calendar=useTranslations("calendar"),detail=useTranslations("studentDetail"),material=useTranslations("materialHistory"),locale=useLocale();
 const [filter,setFilter]=useState<"all"|"lesson"|"material"|"progress"|"private">("all"),[rows,setRows]=useState<MaterialNote[]>([]),[next,setNext]=useState<number|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false);
 const students=useTranslations("students");
 const [goalRows,setGoalRows]=useState<GoalHistoryRow[]>([]),[goalNext,setGoalNext]=useState<number|null>(null),[goalLoading,setGoalLoading]=useState(true),[goalError,setGoalError]=useState(false);
 const readGoals=useCallback(async(offset:number,signal?:AbortSignal)=>{
  setGoalLoading(true);setGoalError(false);
  try{
   const response=await fetch("/api/students/"+encodeURIComponent(studentId)+"?chessHistory=true&limit=100&offset="+offset,{cache:"no-store",signal});
   if(!response.ok)throw Error();
   const page=await response.json() as {studentId:string;entries:GoalHistoryRow[];nextOffset:number|null};
   if(page.studentId!==studentId||!Array.isArray(page.entries))throw Error();
   if(signal?.aborted)return;
   setGoalRows(old=>offset===0?page.entries:[...new Map([...old,...page.entries].map(x=>[x.id,x])).values()]);setGoalNext(page.nextOffset);
  }catch{if(!signal?.aborted)setGoalError(true);}finally{if(!signal?.aborted)setGoalLoading(false);}
 },[studentId]);
 const read=useCallback(async(offset:number,signal?:AbortSignal)=>{
  setLoading(true);setError(false);
  try{const response=await fetch("/api/coaching/materials?studentId="+encodeURIComponent(studentId)+"&limit=100&offset="+offset,{cache:"no-store",signal});if(!response.ok)throw Error();
   const page=await response.json() as Page;if(signal?.aborted)return;
   setRows(old=>offset===0?page.entries:[...new Map([...old,...page.entries].map(x=>[x.id,x])).values()]);setNext(page.nextOffset);
  }catch{if(!signal?.aborted)setError(true);}finally{if(!signal?.aborted)setLoading(false);}
 },[studentId]);
 useEffect(()=>{const controller=new AbortController();void read(0,controller.signal);void readGoals(0,controller.signal);return()=>controller.abort();},[read,readGoals]);
 const [limit,setLimit]=useState(30);
 const sorted=[...notes.map(n=>({kind:"lesson" as const,id:n.id,date:n.lessonDate,n})),...rows.filter(r=>r.note?.trim()).map(n=>({kind:"material" as const,id:n.id,date:n.occurred_on,recordedAt:n.created_at,n})),...progressNotes.map(n=>({kind:"progress" as const,id:n.id,date:n.date,n})),...projectHistoricalGoals(goalRows,timeZone).map(n=>({kind:"goal" as const,id:n.id,date:n.date,recordedAt:n.recordedAt,n})),...(privateCards??[]).map(n=>({kind:"private" as const,id:n.id,date:n.date,recordedAt:n.recordedAt,n}))].filter(r=>filter==="all"||r.kind===filter||(filter==="progress"&&r.kind==="goal")).sort(compareJournalTimeline);
 const materialActive=filter==="all"||filter==="material";
 const goalsActive=filter==="all"||filter==="progress";
 const privateActive=filter==="all"||filter==="private";
 const lastGoal=goalRows.at(-1),lastMaterial=rows.at(-1),lastNote=privateCards?.at(-1);
 const {entries,advance,buffered}=journalWindow(sorted,limit,{
  ...(materialActive&&next!==null&&lastMaterial?{material:lastMaterial.occurred_on}:{}),
  ...(goalsActive&&goalNext!==null&&lastGoal?{goal:toLocalDateString(new Date(lastGoal.created_at),timeZone)}:{}),
  ...(privateActive&&privateReady&&privateHasMore&&lastNote?{private:lastNote.date}:{}),
 });
 function earlier(){
  setLimit(value=>value+30);
  if(advance.includes("material")&&next!==null)void read(next);
  if(advance.includes("goal")&&goalNext!==null)void readGoals(goalNext);
  if(advance.includes("private"))loadPrivate?.();
 }
 return <section aria-label={t("journal")} className="ccp-student-journal">
 {(filter==="all"||filter==="private")&&privateControls}
 <div className="ccp-journal-filters" role="group" aria-label={t("journal")}>{(["all","lesson","material","progress","private"] as const).filter(f=>f!=="private"||privateCards!==undefined).map(f=><ArkButton key={f} type="button" aria-pressed={filter===f} disabled={privateEditing} onClick={()=>{setFilter(f);setLimit(30)}}>{t(f==="all"?"allNotes":f==="lesson"?"lessonFilter":f==="material"?"materialFilter":f==="private"?"privateNotes":"progressFilter")}</ArkButton>)}</div>
 {entries.map((entry,i)=><div className="ccp-journal-entry" key={entry.kind+":"+entry.id}>
 {(i===0||entries[i-1].date!==entry.date)&&<time dateTime={entry.date}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.date+"T12:00:00Z"))}</time>}
 {entry.kind==="private"?entry.n.content:entry.kind==="goal"?<article className="ccp-journal-entry-card" data-student-goal-history={entry.id}>
 <div className="ccp-journal-origin"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg><strong>{t("previousGoals")}</strong><Link href="#student-progress" className="ccp-student-symbol-button" title={students("teachingGoals")} aria-label={students("teachingGoals")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></div>
 <small><time dateTime={entry.n.recordedAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone}).format(new Date(entry.n.recordedAt))}</time></small>
 <p dir="auto">{entry.n.body}</p></article>:entry.kind==="lesson"?<article className="ccp-journal-entry-card">
 <div className="ccp-journal-origin"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5"/></svg><strong dir="auto">{entry.n.title||detail("openLesson")}</strong><Link aria-label={detail("openLesson")} title={detail("openLesson")} href={"/coaching/lessons/"+entry.n.sessionId} className="ccp-student-symbol-button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></div>
 {entry.n.privateBody.trim()&&<div><small>{lesson("private")}</small><p dir="auto">{entry.n.privateBody}</p></div>}
 {entry.n.body.trim()&&<div><small>{calendar("familyNote")}{entry.n.emailedAt?" · "+lesson("emailed"):""}</small><p dir="auto">{entry.n.body}</p></div>}
 </article>:entry.kind==="progress"?<article className="ccp-journal-entry-card"><div className="ccp-journal-origin"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg><strong dir="auto">{entry.n.title||t("progressFilter")}</strong><Link href="#student-progress" className="ccp-student-symbol-button" title={t("progressFilter")} aria-label={t("progressFilter")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></div><p dir="auto">{entry.n.note}</p></article>:<article className="ccp-journal-entry-card">
 <div className="ccp-journal-origin"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15"/></svg><strong dir="auto">{entry.n.learning_materials?.title??material("unknownMaterial")}</strong><Link aria-label={detail("openMaterial")} title={detail("openMaterial")} href={"/learning?material="+entry.n.material_id+"#material-library"} className="ccp-student-symbol-button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 17 17 7M7 7h10v10"/></svg></Link></div><p dir="auto">{entry.n.note}</p>
 </article>}</div>)}
 {(loading||((filter==="all"||filter==="progress")&&goalLoading))&&<p role="status" className="text-sm text-muted">{t("loading")}</p>}
 {(error||unavailable||((filter==="all"||filter==="progress")&&goalError))&&<p role="status" className="text-sm text-error">{t("journalUnavailable")}</p>}
 {!loading&&!error&&!unavailable&&!((filter==="all"||filter==="progress")&&(goalLoading||goalError||goalNext!==null))&&!entries.length&&next===null&&!privateBusy&&!(privateHasMore&&(filter==="all"||filter==="private"))&&(filter!=="private"||privateReady)&&!(filter==="all"&&privateCards!==undefined&&!privateReady)&&<p className="text-muted">{t("journalEmpty")}</p>}
 {(buffered||advance.length>0)&&<ArkButton type="button" className="ccp-quiet-action min-h-11" disabled={loading||goalLoading||privateBusy||privateEditing} onClick={earlier}>{t("loadEarlier")}</ArkButton>}
 {error&&materialActive&&next===null&&<ArkButton type="button" className="ccp-quiet-action" disabled={loading} onClick={()=>void read(0)}>{t("loadEarlier")}</ArkButton>}
 {(filter==="all"||filter==="progress")&&goalError&&<ArkButton type="button" className="ccp-quiet-action" disabled={goalLoading} onClick={()=>void readGoals(goalNext??0)}>{t("retryGoals")}</ArkButton>}
 {(filter==="all"||filter==="private")&&privateFooter}
 {partial&&(filter==="all"||filter==="lesson")&&<p className="text-muted text-sm">{t("journalPartial")}</p>}
 </section>;
}
