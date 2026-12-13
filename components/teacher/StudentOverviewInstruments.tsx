"use client";
import {useState,useRef,useEffect} from "react";
import {useRouter} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import Image from "next/image";
import {StrengthDial} from "@/components/ui/strength-dial";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

export function StudentStrength({studentId,initial,updatedAt}:{studentId:string;initial:number|null;updatedAt:string}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),router=useRouter(),toUserError=useLocalizedApiError();
 const [value,setValue]=useState(initial),[revision,setRevision]=useState(updatedAt),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{setValue(initial);setRevision(updatedAt);},[initial,updatedAt]);
 async function save(next:number|null){
  if(lock.current||next===value)return;
  const previous=value;lock.current=true;setBusy(true);setError("");setValue(next);
  try{
   const res=await fetch("/api/students/"+encodeURIComponent(studentId),{method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(revision)},body:JSON.stringify({strength:next})});
   const data=await res.json().catch(()=>null);
   if(!res.ok){setValue(previous);setError(res.status===409?t("strengthConflict"):toUserError(data,st("saveProfileError")));return;}
   setValue(data.strength);setRevision(data.updated_at);router.refresh();
  }catch{setValue(previous);setError(st("saveProfileError"));}
  finally{lock.current=false;setBusy(false);}
 }
 return <div className="ccp-student-v3-tile ccp-student-strength-tile"><StrengthDial entry value={value} label={t("strengthShort")} unsetLabel={st("notAssessed")} disabled={busy} onCommit={next=>void save(next)}/>{error&&<p role="alert" className="text-xs text-error">{error}</p>}</div>;
}

const controls=["rapid","blitz","bullet","classical","daily","puzzle"] as const;
export function StudentRating({provider,value,ratings}:{provider:"Lichess"|"Chess.com";value:number|null;ratings:unknown}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),locale=useLocale();
 const providerKey=provider==="Lichess"?"lichess":"chesscom";
 const all=ratings&&typeof ratings==="object"&&!Array.isArray(ratings)?ratings as Record<string,unknown>:{};
 const raw=all[providerKey];
 const byControl=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 const control=controls.find(c=>typeof byControl[c]==="number"&&Number.isFinite(byControl[c]));
 const actual=control?byControl[control] as number:value;
 const timeControl=control?st(control):null;
 const number=actual===null?"—":new Intl.NumberFormat(locale,{useGrouping:false}).format(actual);
 const label=provider+" · "+(timeControl??t("unspecifiedControl"))+" · "+number;
 return <a className="ccp-student-v3-tile ccp-student-v3-rating" href="#student-ratings" aria-label={label} title={label}>
  <Image unoptimized width={48} height={52} src={"/provider-marks/"+providerKey+".svg"} alt="" className={"ccp-provider-mark "+providerKey}/>
  <span className="ccp-student-v3-value"><strong>{number}</strong>{timeControl&&<small>{timeControl}</small>}</span>
 </a>;
}
