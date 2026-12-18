"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkTextarea} from "@/components/ui/ark-controls";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {useTranslations,useLocale} from "next-intl";
import {useRouter} from "next/navigation";
import {Card} from "@/components/ui/card";
import "@/components/ui/student-visuals.css";
import {focusElement} from "@/components/ui/workspace-focus";
import {EditAction} from "@/components/ui/button";

type Provider="lichess"|"chesscom";
type Control="bullet"|"blitz"|"rapid"|"classical"|"daily"|"puzzle";
type Ratings=Partial<Record<Provider,Partial<Record<Control,number|null>>>>;
type HistoryItem={
 id:string;field_name:string;previous_value:unknown;next_value:unknown;created_at:string;
};
type Props={
 studentId:string;initialAliases:string[];initialStrength:number|null;
 initialLichessUsername:string|null;initialChesscomUsername:string|null;
 initialLichessRating:number|null;initialChesscomRating:number|null;
 initialGoals:string;initialRatings:Ratings;
};
export function StudentChessProfileEditor(props:Props){
 const router=useRouter();
 const t=useTranslations("students"),locale=useLocale();
 const common=useTranslations("common");
 const [goals,setGoals]=useState(props.initialGoals),[editing,setEditing]=useState(false),[recorded,setRecorded]=useState(props.initialGoals);
 const trigger=useRef<HTMLButtonElement>(null),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{setRecorded(props.initialGoals);},[props.initialGoals]);
 useLayoutEffect(()=>{if(editing){input.current?.focus({preventScroll:true});input.current?.setSelectionRange(goals.length,goals.length);}},[editing]);
 function finish(){setEditing(false);requestAnimationFrame(()=>focusElement(trigger.current));}

 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");

 const loadHistory=useCallback(async()=>{
   const res=await fetch(`/api/students/${props.studentId}?chessHistory=true&limit=30`,{
     cache:"no-store",
   });
   if(res.ok){
     const data=await res.json();
     setHistory(data.entries??[]);
   }
 },[props.studentId]);
 useEffect(()=>{void loadHistory();},[loadHistory]);
 async function save(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();await saveGoals();
 }
 async function saveGoals(){
   if(busy||!editing)return;setBusy(true);setError("");
   try{
     const res=await fetch(`/api/students/${props.studentId}`,{
       method:"PUT",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({chessGoals:goals}),
     });
     if(!res.ok){
       const data=await res.json().catch(()=>null);
       setError(data?.error??t("saveProfileError"));return;
     }
     setRecorded(goals);finish();router.refresh();void loadHistory();
   }catch{setError(t("saveProfileError"));}
   finally{setBusy(false);}
 }
 const show=(v:unknown)=>v==null?"—":typeof v==="string"?v:JSON.stringify(v);
 return <Card padding="sm" className="mb-6">
 <form className="ccp-goals-journal" data-editing={editing} aria-label={t("teachingGoals")} onSubmit={save} onKeyDown={e=>{
  if(editing&&e.key==="Escape"&&!busy){e.preventDefault();e.stopPropagation();setError("");finish();}
  if(editing&&e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();void saveGoals();}
 }}>
  <div className="ccp-goals-toolbar"><h2><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.8" fill="none"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>{t("teachingGoals")}</h2>
   <div>{editing?<><EditAction kind="cancel" label={common("cancel")} type="button" disabled={busy} onClick={()=>{setError("");finish()}}/><EditAction kind="save" label={t("saveProfile")} type="submit" disabled={busy}/></>:<ArkButton ref={trigger} type="button" className="ccp-edit-action" aria-label={common("edit")+" "+t("teachingGoals")} onClick={()=>{setGoals(recorded);setEditing(true);}}><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="1.8" fill="none"><path d="M4 20l4-1L20 7l-4-4L4 15zM14 5l5 5"/></svg></ArkButton>}</div>
  </div><div className="ccp-goals-writing"><p aria-hidden={editing||undefined} dir="auto">{(editing?goals:recorded)||common("unknown")}</p>{editing&&<ArkTextarea ref={input} aria-label={t("teachingGoals")} dir="auto" rows={1} maxLength={5000} value={goals} disabled={busy} onChange={e=>setGoals(e.target.value)} placeholder={common("unknown")}/>}</div>
 {error&&<p role="alert" className="text-sm text-error">{error}</p>}
 </form>
   <Disclosure className="mt-4" label={t("historyProfile")}>
     {history.length===0?<p className="text-xs text-muted">{t("noHistoryProfile")}</p>:
       <ol className="space-y-2 max-h-64 overflow-y-auto" aria-label={t("historyProfile")}>
         {history.map(item=><li key={item.id} className="text-xs text-muted">
           <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(locale)}</time>
           {" · "}<strong>{item.field_name.replaceAll("_"," ")}</strong>
           {": "}{show(item.previous_value)}{" → "}{show(item.next_value)}
         </li>)}
       </ol>}
   </Disclosure>
 </Card>;
}
