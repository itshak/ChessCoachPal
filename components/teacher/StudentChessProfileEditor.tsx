"use client";

import {Disclosure} from "@/components/ui/disclosure";
import {ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {notifyOnlineRatingContextChanged} from "@/lib/online-rating-context";
import {useCallback,useEffect,useState} from "react";
import {useTranslations,useLocale} from "next-intl";
import {useRouter} from "next/navigation";
import {Card} from "@/components/ui/card";
import {Button} from "@/components/ui/button";

type Provider="lichess"|"chesscom";
type Control="bullet"|"blitz"|"rapid"|"classical"|"daily"|"puzzle";
const controls:Control[]=["bullet","blitz","rapid","classical","daily","puzzle"];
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
 const [aliases,setAliases]=useState(props.initialAliases.join(", "));
 const [strength,setStrength]=useState(props.initialStrength?.toString()??"");
 const [lichess,setLichess]=useState(props.initialLichessUsername??"");
 const [chesscom,setChesscom]=useState(props.initialChesscomUsername??"");
 const [lichessRating,setLichessRating]=useState(props.initialLichessRating?.toString()??"");
 const [chesscomRating,setChesscomRating]=useState(props.initialChesscomRating?.toString()??"");
 const [goals,setGoals]=useState(props.initialGoals);
 const [ratings,setRatings]=useState<Ratings>(props.initialRatings??{});
 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const field="w-full rounded-lg border border-border bg-background px-3 py-2 min-h-11 text-base text-foreground";
 const rating=(value:string)=>value.trim()?Number(value):null;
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
 function updateRating(provider:Provider,control:Control,value:string){
   setRatings(before=>({...before,[provider]:{
     ...(before[provider]??{}),[control]:rating(value),
   }}));
 }
 async function save(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();setBusy(true);setError("");
   try{
     const res=await fetch(`/api/students/${props.studentId}`,{
       method:"PUT",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({
         nameAliases:aliases.split(",").map(x=>x.trim()).filter(Boolean),
         strength:strength?Number(strength):null,
         lichessUsername:lichess.trim()||null,chesscomUsername:chesscom.trim()||null,
         lichessRating:rating(lichessRating),chesscomRating:rating(chesscomRating),
         chessGoals:goals,chessRatings:ratings,
       }),
     });
     if(!res.ok){
       const data=await res.json().catch(()=>null);
       setError(data?.error??t("saveProfileError"));return;
     }
     notifyOnlineRatingContextChanged(props.studentId);
     await loadHistory();router.refresh();
   }catch{setError(t("saveProfileError"));}
   finally{setBusy(false);}
 }
 const show=(v:unknown)=>v==null?"—":typeof v==="string"?v:JSON.stringify(v);
 return <Card padding="sm" className="mb-6">
   <div className="space-y-3">
     <h2 className="text-lg font-semibold">{t("chessProfile")}</h2>
     <p className="text-sm text-muted">{t("chessProfileCaution")}</p>
     <div className="grid gap-3 sm:grid-cols-2">
      <div><p className="text-sm text-muted">{t("lichessUsername")}</p><p className="font-medium break-words"><bdi dir="auto">{props.initialLichessUsername??common("unknown")}</bdi></p></div>
      <div><p className="text-sm text-muted">{t("chesscomUsername")}</p><p className="font-medium break-words"><bdi dir="auto">{props.initialChesscomUsername??common("unknown")}</bdi></p></div>
     </div>
     <div><h3 className="font-medium">{t("teachingGoals")}</h3><p className="whitespace-pre-wrap break-words" dir="auto">{props.initialGoals||common("unknown")}</p></div>
   </div>
   <Disclosure className="mt-4 rounded-lg border border-border p-3" triggerClassName="cursor-pointer min-h-11 content-center font-semibold text-primary" label={<>{common("edit")}{" · "}{t("chessProfile")}</>}>
     <form onSubmit={save} className="space-y-3 pt-3">
     <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
       <label className="text-sm">{t("aliasesProfile")}
         <ArkInput className={field} value={aliases} onChange={e=>setAliases(e.target.value)}
           maxLength={2400} placeholder={t("aliasesPlaceholder")}/>
       </label>
       <label className="text-sm">{t("teacherStrength")}
         <ArkSelect className={field} value={strength} onValueChange={selectedValue=>setStrength(selectedValue)}>
           <option value="">{t("notAssessed")}</option>
           {Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}
         </ArkSelect>
       </label>
       <label className="text-sm">{t("lichessUsername")}
         <ArkInput className={field} value={lichess} onChange={e=>setLichess(e.target.value)} maxLength={30}/>
       </label>
       <label className="text-sm">{t("chesscomUsername")}
         <ArkInput className={field} value={chesscom} onChange={e=>setChesscom(e.target.value)} maxLength={30}/>
       </label>
       <label className="text-sm">{t("lichessRating")}
         <ArkInput type="number" className={field} value={lichessRating}
           onChange={e=>setLichessRating(e.target.value)} min={100} max={4000}/>
       </label>
       <label className="text-sm">{t("chesscomRating")}
         <ArkInput type="number" className={field} value={chesscomRating}
           onChange={e=>setChesscomRating(e.target.value)} min={100} max={4000}/>
       </label>
     </div>
     <label className="text-sm block">{t("teachingGoals")}
       <ArkTextarea className={field} rows={3} maxLength={5000} value={goals}
         onChange={e=>setGoals(e.target.value)}
         placeholder={t("goalsPlaceholder")}/>
     </label>
     <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
       {(["lichess","chesscom"] as const).map(provider=>
         <fieldset key={provider} className="border border-border rounded-lg p-3">
           <legend className="text-sm font-semibold">
             {provider==="lichess"?"Lichess":"Chess.com"} {t("ratingsByControl")}
           </legend>
           <div className="grid grid-cols-2 gap-2">
             {controls.map(control=>
               <label key={control} className="text-xs capitalize">{t(control)}
                 <ArkInput type="number" min={100} max={4000} className={field}
                   aria-label={t("ratingAria",{provider,control:t(control)})}
                   value={ratings[provider]?.[control]??""}
                   onChange={e=>updateRating(provider,control,e.target.value)}/>
               </label>)}
           </div>
         </fieldset>)}
     </div>
     {error&&<p role="alert" className="text-sm text-error">{error}</p>}
     <Button type="submit" disabled={busy}>{busy?t("adding"):t("saveProfile")}</Button>
   </form>
   </Disclosure>
   <div className="mt-4 border-t border-border pt-3">
     <h3 className="text-sm font-semibold mb-2">{t("historyProfile")}</h3>
     {history.length===0?<p className="text-xs text-muted">{t("noHistoryProfile")}</p>:
       <ol className="space-y-2 max-h-64 overflow-y-auto" aria-label={t("historyProfile")}>
         {history.map(item=><li key={item.id} className="text-xs text-muted">
           <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(locale)}</time>
           {" · "}<strong>{item.field_name.replaceAll("_"," ")}</strong>
           {": "}{show(item.previous_value)}{" → "}{show(item.next_value)}
         </li>)}
       </ol>}
   </div>
 </Card>;
}
