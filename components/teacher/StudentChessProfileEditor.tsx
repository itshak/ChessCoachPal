"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {ArkTextarea} from "@/components/ui/ark-controls";
import {useCallback,useEffect,useState} from "react";
import {useTranslations,useLocale} from "next-intl";
import {useRouter} from "next/navigation";
import {Card} from "@/components/ui/card";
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
 const [goals,setGoals]=useState(props.initialGoals);
 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const field="w-full rounded-lg border border-border bg-background px-3 py-2 min-h-11 text-base text-foreground";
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
   e.preventDefault();setBusy(true);setError("");
   try{
     const res=await fetch(`/api/students/${props.studentId}`,{
       method:"PUT",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({chessGoals:goals}),
     });
     if(!res.ok){
       const data=await res.json().catch(()=>null);
       setError(data?.error??t("saveProfileError"));return;
     }
     await loadHistory();router.refresh();
   }catch{setError(t("saveProfileError"));}
   finally{setBusy(false);}
 }
 const show=(v:unknown)=>v==null?"—":typeof v==="string"?v:JSON.stringify(v);
 return <Card padding="sm" className="mb-6">
 <h2 className="text-lg font-semibold">{t("teachingGoals")}</h2>
 <p className="whitespace-pre-wrap break-words text-base" dir="auto">{props.initialGoals||common("unknown")}</p>
 <Disclosure className="mt-3" label={common("edit")}><form onSubmit={save} className="space-y-3 pt-2"><ArkTextarea aria-label={t("teachingGoals")} className={field} rows={3} maxLength={5000} value={goals} onChange={e=>setGoals(e.target.value)}/>
 {error&&<p role="alert" className="text-sm text-error">{error}</p>}<EditAction kind="save" label={t("saveProfile")} type="submit" disabled={busy}/></form></Disclosure>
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
