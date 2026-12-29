"use client";
import {useState,useRef,useEffect} from "react";
import {useRouter} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import Link from "next/link";
import Image from "next/image";
import type {StudentStrengthSummary} from "@/lib/server/student-profile-service";
import {ArkButton} from "@/components/ui/ark-controls";
import {StrengthDial} from "@/components/ui/strength-dial";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

export function StudentStrength({studentId,initial,updatedAt,summary,candidate=false}:{studentId:string;initial:number|null;updatedAt:string;summary?:StudentStrengthSummary;candidate?:boolean}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),locale=useLocale(),router=useRouter(),toUserError=useLocalizedApiError();
 const [value,setValue]=useState(initial),[current,setCurrent]=useState(summary),[revision,setRevision]=useState(updatedAt),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{setValue(initial);setCurrent(summary);setRevision(updatedAt);},[initial,summary,updatedAt]);
 const auto=current?.mode==="auto";
 async function save(change:{strength:number|null}|{strengthMode:"manual"|"auto"}){
  if(lock.current||candidate&&!current)return;
  lock.current=true;setBusy(true);setError("");
  try{
   const res=await fetch("/api/students/"+encodeURIComponent(studentId),{method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(revision)},body:JSON.stringify(change)});
   const data=await res.json().catch(()=>null);
   if(!res.ok){setError(res.status===409?t("strengthConflict"):toUserError(data,st("saveProfileError")));return;}
   setValue(data.strength);setCurrent(data.strengthSummary);setRevision(data.updated_at);router.refresh();
  }catch{setError(st("saveProfileError"));}
  finally{lock.current=false;setBusy(false);}
 }
 const shown=candidate?(current?.effectiveStrength??null):value;
 return <div className="ccp-student-v3-tile ccp-student-strength-tile">
 <StrengthDial entry value={shown} label={t("strengthShort")} unsetLabel={st("notAssessed")} disabled={busy||candidate&&!current} readOnly={auto} decimals={auto?1:0} locale={locale} onCommit={next=>{if(!auto&&next!==value)void save({strength:next});}}/>
 {candidate&&current&&<><div role="group" aria-label={t("strengthMode")} className="ccp-rating-periods">
 <ArkButton type="button" disabled={busy} aria-pressed={!auto} onClick={()=>{if(auto)void save({strengthMode:"manual"});}}>{t("strengthManual")}</ArkButton>
 <ArkButton type="button" disabled={busy} aria-pressed={auto} onClick={()=>{if(!auto)void save({strengthMode:"auto"});}}>{t("strengthAuto")}</ArkButton>
 </div>{auto&&<small className="text-muted">{t("strengthCoverage",{assessed:current.assessed,required:current.required})}</small>}</>}
 {candidate&&!current&&<small role="status" className="text-error">{t("strengthUnavailable")}</small>}
 {error&&<p role="alert" className="text-xs text-error">{error}</p>}</div>;
}

const controls=["rapid","blitz","bullet","classical","daily","puzzle"] as const;
export function StudentRating({provider,value,ratings,href}:{href?:string;provider:"Lichess"|"Chess.com";value:number|null;ratings:unknown}){
 const t=useTranslations("studentDetail"),st=useTranslations("students"),locale=useLocale();
 const providerKey=provider==="Lichess"?"lichess":"chesscom";
 const all=ratings&&typeof ratings==="object"&&!Array.isArray(ratings)?ratings as Record<string,unknown>:{};
 const raw=all[providerKey];
 const byControl=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 const control=controls.find(c=>typeof byControl[c]==="number"&&Number.isFinite(byControl[c]));
 const actual=control?byControl[control] as number:value;
 const timeControl=control?st(control):null;
 const number=actual===null?"—":new Intl.NumberFormat(locale,{useGrouping:false}).format(actual);
 const label=actual===null?provider+" · "+st("notAssessed"):provider+" · "+(timeControl??t("unspecifiedControl"))+" · "+number;
 const content=<>
  <Image unoptimized width={48} height={52} src={"/provider-marks/"+providerKey+".svg"} alt="" className={"ccp-provider-mark "+providerKey}/>
  {actual===null?<span dir="ltr">{provider}</span>:<span className="ccp-student-v3-value"><strong>{number}</strong>{timeControl&&<small>{timeControl}</small>}</span>}
 </>;
 const props={"data-empty":actual===null||undefined,className:"ccp-student-v3-tile ccp-student-v3-rating","aria-label":label,title:label};
 return href?<Link {...props} href={href} prefetch={false}>{content}</Link>:<a {...props} href="#student-ratings">{content}</a>;
}
