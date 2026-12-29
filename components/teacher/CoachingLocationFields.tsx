"use client";
import {ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useTranslations} from "next-intl";
import type {CoachingLocation} from "@/lib/coaching-location";
const field="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
const kinds=["physical_venue","student_home","coach_home","online","telephone","other","unspecified"] as const;
const modes=["in_person","video","telephone","hybrid","other","unspecified"] as const;
export function CoachingLocationFields({value,onChange,nullLabel="inherit",icon}:{icon?:React.ReactNode;value:CoachingLocation|null;onChange:(location:CoachingLocation|null)=>void;nullLabel?:"inherit"|"unknown"}){
 const t=useTranslations("nativeDefaults"),c=useTranslations("calendar");
 const patch=(next:Partial<CoachingLocation>)=>{if(value)onChange({...value,...next});};
 return <div className="grid gap-3 sm:grid-cols-2">
 <label className="block text-sm"><span>{icon}{t("location")}</span><ArkSelect aria-label={t("location")} className={field} value={value?.kind??""} onChange={e=>{
  const kind=kinds.find(k=>k===e.target.value);
  onChange(kind?{kind,delivery_mode:kind==="online"?"video":kind==="telephone"?"telephone":kind==="unspecified"?"unspecified":"in_person",label:null,address:null,remote_platform:null,meeting_url:null}:null);
 }}>
 <option value="">{nullLabel==="inherit"?t("inherit"):c("unknownObservation")}</option>
 {kinds.map(k=><option value={k} key={k}>{t(k)}</option>)}
 </ArkSelect></label>
 {value&&value.kind!=="unspecified"&&<>
 <label className="block text-sm">{t("delivery")}<ArkSelect aria-label={t("delivery")} className={field} value={value.delivery_mode} onChange={e=>{
  const mode=e.target.value as CoachingLocation["delivery_mode"];
  patch({delivery_mode:mode,...(["video","hybrid","other"].includes(mode)?{}:{remote_platform:null,meeting_url:null})});
 }}>
 {modes.filter(m=>value.kind==="online"?["video","other","unspecified"].includes(m):value.kind==="telephone"?["telephone","other","unspecified"].includes(m):true).map(m=><option value={m} key={m}>{t(m)}</option>)}
 </ArkSelect></label>
 <label className="block text-sm">{t("label")}<ArkInput className={field} maxLength={160} aria-label={t("label")} value={value.label??""} onChange={e=>patch({label:e.target.value||null})}/></label>
 {!["online","telephone"].includes(value.kind)&&<label className="block text-sm">{t("address")}<ArkInput className={field} maxLength={1000} aria-label={t("address")} value={value.address??""} onChange={e=>patch({address:e.target.value||null})}/></label>}
 {["video","hybrid","other"].includes(value.delivery_mode)&&<>
 <label className="block text-sm">{t("platform")}<ArkInput className={field} maxLength={120} aria-label={t("platform")} value={value.remote_platform??""} onChange={e=>patch({remote_platform:e.target.value||null})}/></label>
 <label className="block text-sm">{t("meeting")}<ArkInput className={field} type="url" pattern="https://.+" maxLength={2048} aria-label={t("meeting")} value={value.meeting_url??""} onChange={e=>patch({meeting_url:e.target.value||null})}/></label>
 </>}
 </>}
 </div>;
}
