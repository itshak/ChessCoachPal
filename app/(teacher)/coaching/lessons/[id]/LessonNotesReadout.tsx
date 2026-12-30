"use client";
import Link from "next/link";
import {ArkButton} from "@/components/ui/ark-controls";
import {useState,useRef,useEffect} from "react";
import {useTranslations} from "next-intl";

type Note={id:string;student_id:string|null;body:string;private_body?:string;shared_with_contacts:boolean;emailed_at:string|null};
export function LessonNotesReadout({sessionId,initialNotes,participants,scheduleHref,readOnly=false}:{readOnly?:boolean;scheduleHref:string;sessionId:string;initialNotes:Note[]|null;participants:{id:string;name:string}[]}){
 const t=useTranslations("lessonHistory"),c=useTranslations("calendar"),n=useTranslations("lessonNotes"),common=useTranslations("common");
 const [privateNotes,setPrivateNotes]=useState<Note[]|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const generation=useRef(0);
 useEffect(()=>()=>{generation.current++;},[]);
 async function reveal(){
  const attempt=++generation.current;setBusy(true);setError(false);
  try{
   const res=await fetch("/api/coaching/sessions/"+encodeURIComponent(sessionId)+"/notes?includePrivate=true&confirmed=true",{cache:"no-store"});
   if(!res.ok)throw Error();
   const rows=await res.json() as Note[];
   if(attempt===generation.current)setPrivateNotes(rows);
  }catch{if(attempt===generation.current)setError(true);}
  finally{if(attempt===generation.current)setBusy(false);}
 }
 const notes=(privateNotes??initialNotes)?.filter(row=>row.body.trim()||(privateNotes&&row.private_body?.trim()))??null;
 const revealLabel=busy?common("loading"):privateNotes?t("hidePrivate"):t("showPrivate");
 return <section className="ccp-session-note" aria-label={n("title")}>
  <div className="flex items-center gap-2">
   <h2 className="flex-1 text-lg font-semibold">{n("title")}</h2>
   <ArkButton type="button" className="ccp-student-symbol-button" aria-label={revealLabel} title={revealLabel}
    aria-disabled={busy} aria-expanded={privateNotes!==null} onClick={()=>{if(busy)return;if(privateNotes){generation.current++;setPrivateNotes(null);setError(false);}else void reveal();}}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
     <rect x="5" y="10" width="14" height="11" rx="3"/><path d={privateNotes?"M8 10V7a4 4 0 0 1 8 0":"M8 10V7a4 4 0 0 1 8 0v3"}/><path d="M12 14v3"/>
    </svg>
   </ArkButton>
   {!readOnly&&<Link href={scheduleHref} className="ccp-student-symbol-button" title={common("edit")+" · "+c("notes")} aria-label={common("edit")+" · "+c("notes")}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l4-1L20 7l-4-4L4 15zM13 6l4 4"/></svg>
   </Link>}
  </div>
  {error||notes===null?<p role="alert">{t("notesUnavailable")}</p>:notes.length===0?<span className="sr-only" role="status">{n("empty")}</span>:<div className="space-y-3">
   {notes.map(note=><article key={note.id} className="rounded-lg border border-border bg-background p-3 space-y-3">
    <h3 className="font-semibold"><bdi dir="auto">{note.student_id?participants.find(p=>p.id===note.student_id)?.name??common("unknown"):t("sessionWide")}</bdi></h3>
    {note.body&&<div className="space-y-1">
     <h4 className="text-sm font-semibold">{c("familyNote")}</h4>
     <p className="text-sm text-muted">{t(note.shared_with_contacts?"noteMarked":"noteNotMarked")}{note.emailed_at&&<>{" · "}{n("emailed")}</>}</p>
     <p className="whitespace-pre-wrap break-words" dir="auto">{note.body}</p>
    </div>}
    {privateNotes&&note.private_body&&<div className="rounded-lg border border-border p-3 space-y-1">
     <h4 className="text-sm font-semibold">{c("privateNote")}</h4>
     <p className="whitespace-pre-wrap break-words" dir="auto">{note.private_body}</p>
    </div>}
   </article>)}
  </div>}
 </section>;
}
