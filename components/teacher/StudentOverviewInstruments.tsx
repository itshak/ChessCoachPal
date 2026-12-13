"use client";
import {useState,useRef} from "react";
import {useRouter} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import {Button} from "@/components/ui/button";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

export function StudentStrength({studentId,initial,updatedAt}:{studentId:string;initial:number|null;updatedAt:string}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),common=useTranslations("common"),router=useRouter(),toUserError=useLocalizedApiError();
 const [value,setValue]=useState(initial),[revision,setRevision]=useState(updatedAt),[draft,setDraft]=useState<number|null>(initial);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false),trigger=useRef<HTMLButtonElement>(null);
 function close(){setOpen(false);setError("");requestAnimationFrame(()=>trigger.current?.focus());}
 async function save(){
  if(lock.current)return;
  if(draft===value){close();return;}
  lock.current=true;setBusy(true);setError("");
  try{
   const res=await fetch("/api/students/"+encodeURIComponent(studentId),{method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(revision)},body:JSON.stringify({strength:draft})});
   const data=await res.json().catch(()=>null);
   if(!res.ok){setError(res.status===409?t("strengthConflict"):toUserError(data,st("saveProfileError")));return;}
   setValue(data.strength);setRevision(data.updated_at);close();router.refresh();
  }catch{setError(st("saveProfileError"));}
  finally{lock.current=false;setBusy(false);}
 }
 const shown=open?draft:value;
 return <div className="ccp-student-instrument">
  <button type="button" ref={trigger} className="ccp-strength-trigger" aria-label={t("editStrength",{value:value??st("notAssessed")})} aria-expanded={open} onClick={()=>{if(!busy){setDraft(value);setError("");setOpen(v=>!v);}}}>
   <svg className="ccp-strength-ring" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" className="ccp-strength-track" strokeWidth="7"/>
    {shown!==null&&<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="7" pathLength="100" strokeDasharray={(shown*10)+" 100"} strokeLinecap="round" transform="rotate(-90 50 50)" className="ccp-strength-value"/>}
   </svg>
   <span className="ccp-strength-number">{shown??"—"}{shown!==null&&<small>/10</small>}</span>
  </button>
  <span className="ccp-student-metric-label">{t("strengthShort")}</span>
  {open&&<form className="ccp-strength-editor" aria-label={t("strengthShort")} onSubmit={e=>{e.preventDefault();void save();}} onKeyDown={e=>{if(e.key==="Escape"&&!busy){e.preventDefault();close();}}}>
   <div className="ccp-strength-options" role="group" aria-label={st("teacherStrength")}>{Array.from({length:10},(_,i)=><button type="button" key={i} aria-pressed={draft===i+1} disabled={busy} onClick={()=>setDraft(i+1)}>{i+1}</button>)}</div>
   <button type="button" className="ccp-quiet-action" disabled={busy} onClick={()=>setDraft(null)}>{st("notAssessed")}</button>
   {error&&<p role="alert" className="text-sm text-error">{error}</p>}
   <div className="flex flex-wrap gap-2"><Button size="sm" type="submit" disabled={busy}>{t("applyStrength")}</Button><Button size="sm" type="button" variant="ghost" disabled={busy} onClick={close}>{common("cancel")}</Button></div>
  </form>}
 </div>;
}
export function StudentRating({provider,value}:{provider:"Lichess"|"Chess.com";value:number|null}){
 const t=useTranslations("studentDetail"),locale=useLocale();
 return <a className="ccp-student-instrument ccp-student-metric-link" href="#student-ratings" aria-label={t("ratingDetails",{provider})}>
  <span className="ccp-student-rating-mark" aria-hidden="true">{provider==="Lichess"?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 21h14v-3l-5-4 2-4-2-4-5-3v5L4 13l3 3 4-3 1 4-7 2z"/></svg>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="6" r="3"/><path d="M8 10h8m-7 0c0 5-1 7-4 9v2h14v-2c-3-2-4-4-4-9"/></svg>}</span>
  <span className="ccp-student-metric-value">{value===null?"—":new Intl.NumberFormat(locale,{useGrouping:false}).format(value)}</span>
  <span className="ccp-student-metric-label">{provider}</span>
  <span className="ccp-student-metric-sub">{t("generalRating")}</span>
 </a>;
}
