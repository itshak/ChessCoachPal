"use client";

import {RatingTrend} from "@/components/ui/student-visuals";
import {ArkButton,ArkInput,ArkSelect} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {onlineRatingContextChanged} from "@/lib/online-rating-context";
import type {readOnlineRatingFreshness} from "@/lib/server/online-rating-freshness";
import {useEffect,useState} from "react";
import {useLocale,useTranslations} from "next-intl";

type Provider="lichess"|"chesscom";
type Control="bullet"|"blitz"|"rapid"|"classical"|"daily"|"puzzle";
type Rating={
 id:string;provider:Provider;time_control:Control;rating:number;
 rating_deviation:number|null;provisional:boolean|null;games:number|null;
 source:"teacher_manual"|"provider_api";observed_at:string;fetched_at:string|null;
};
type Freshness=Awaited<ReturnType<typeof readOnlineRatingFreshness>>["providers"];
type ProviderRating={provider:Provider;timeControl:Control;rating:number|null;
 ratingDeviation:number|null;provisional:boolean|null;games:number|null;};
type Preview={studentId:string;provider:Provider;username:string;
 expectedDigest:string;ratings:ProviderRating[];readOnly:boolean;
 accountOwnershipVerified:boolean;teacherStrengthChanged:boolean;note:string};
const trendColors={lichess:"#a99ae8",chesscom:"#79ba69"};
const providerLabel:Record<Provider,string>={lichess:"Lichess",chesscom:"Chess.com"};
const sourceLabel:Record<Rating["source"],"providerApi"|"teacherManual">={
 provider_api:"providerApi",teacher_manual:"teacherManual",
};
const controls:Record<Provider,Control[]>={
 lichess:["bullet","blitz","rapid","classical","puzzle"],
 chesscom:["bullet","blitz","rapid","daily","puzzle"],
};
const field="w-full rounded-lg border border-border bg-background p-2 text-foreground text-sm";
const button="rounded-lg bg-primary px-3 py-2 text-white font-medium disabled:opacity-50";

export function StudentRatingHistoryPanel({studentId}:{studentId:string}){
 const t=useTranslations("ratingHistory"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const [provider,setProvider]=useState<Provider>("lichess");
 const [control,setControl]=useState<Control>("rapid");
 const [manual,setManual]=useState("");
 const [history,setHistory]=useState<Rating[]>([]);
 const [freshness,setFreshness]=useState<Freshness>([]);
 const [revision,setRevision]=useState(0);
 const [preview,setPreview]=useState<Preview|null>(null);
 const [externalApproved,setExternalApproved]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [cursor,setCursor]=useState<string|null>(null);
 useEffect(()=>{
  function invalidate(event:Event){
   if(!(event instanceof CustomEvent)||event.detail!==studentId)return;
   setFreshness([]);setRevision(n=>n+1);
  }
  window.addEventListener(onlineRatingContextChanged,invalidate);
  return ()=>window.removeEventListener(onlineRatingContextChanged,invalidate);
 },[studentId]);
 useEffect(()=>{
  const request=new AbortController();
  fetch("/api/students/"+encodeURIComponent(studentId)+"/ratings?limit=100",{
   cache:"no-store",signal:request.signal,
  }).then(async res=>{
   if(!res.ok)throw new Error(t("loadError"));
   const body=await res.json() as {snapshots:Rating[];providerFreshness?:Freshness};
   if(!request.signal.aborted){
    setHistory(body.snapshots);setFreshness(body.providerFreshness??[]);
   }
  }).catch(()=>{if(!request.signal.aborted){setFreshness([]);setError(t("loadError"));}});
  return ()=>request.abort();
 },[studentId,t,revision]);
 async function manualRecord(){
  const value=Number(manual);
  if(!Number.isInteger(value)||value<100||value>4000){setError(t("rangeError"));return;}
  setBusy(true);setError("");setNotice("");
  try{
   const res=await fetch("/api/students/"+studentId+"/ratings",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"manual",provider,timeControl:control,rating:value,
     ratingDeviation:null,provisional:null,games:null,observedAt:new Date().toISOString(),
     requestId:crypto.randomUUID(),confirmed:true}),
   });
   if(!res.ok)throw new Error((await res.json()).error??t("manualError"));
   setManual("");setNotice(t("manualSaved"));
   setRevision(n=>n+1);
  }catch(e){setError(toUserError(e, t("saveError")));}
  finally{setBusy(false);}
 }
 async function inspectProvider(){
  if(!externalApproved){setError(t("approveLookup"));return;}
  setBusy(true);setError("");setNotice("");setPreview(null);
  try{
   const res=await fetch("/api/students/"+studentId+"/ratings",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"refreshPreview",provider,confirmedExternal:true}),
   });
   const data=await res.json();
   if(!res.ok)throw new Error(toUserError(data, t("lookupUnavailable")));
   setPreview(data as Preview);setCursor(null);
  }catch(e){setError(toUserError(e, t("lookupFailed")));}
  finally{setBusy(false);}
 }
 async function acceptProvider(){
  if(!preview||!externalApproved||preview.provider!==provider)return;
  setBusy(true);setError("");setNotice("");
  if(!cursor)setCursor(crypto.randomUUID());
  const requestId=cursor??crypto.randomUUID();
  if(!cursor)setCursor(requestId);
  try{
   const res=await fetch("/api/students/"+studentId+"/ratings",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"refreshCommit",provider:preview.provider,
     expectedDigest:preview.expectedDigest,requestId,confirmed:true,
     confirmedExternal:true}),
   });
   const body=await res.json();
   if(!res.ok)throw new Error(toUserError(body, t("importRejected")));
   setPreview(null);setCursor(null);
   setNotice(t("importSaved"));
   setRevision(n=>n+1);
  }catch(e){setError(toUserError(e, t("importFailed")));}
  finally{setBusy(false);}
 }
 return <section aria-label={t("aria")} className="rounded-xl border border-border bg-surface p-4 space-y-3">
  <h2 className="font-semibold text-lg">{t("title")}</h2>
  <p className="text-sm text-muted">{t("intro")}</p>
  {freshness.length>0&&<div className="space-y-1">
   <h3 className="font-semibold text-sm">{t("automaticStatusTitle")}</h3>
   <ul className="space-y-1 text-sm">
    {freshness.map(item=><li key={item.provider}>
     <bdi>{providerLabel[item.provider]}</bdi>{": "}{t(`automaticStatus.${item.status}`)}
     {item.lastObservation&&<>{" "}{t("lastChecked",{
      date:new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"})
       .format(new Date(item.lastObservation.fetchedAt)),
     })}</>}
     {item.latestRefresh&&item.latestRefresh.status!=="none"&&<>
      {" "}{t(`refreshStatus.${item.latestRefresh.status}`)}
      {"reason" in item.latestRefresh&&item.latestRefresh.reason&&<>{" "}{t(`refreshReason.${item.latestRefresh.reason}`)}</>}
     </>}
    </li>)}
   </ul>
  </div>}
  <RatingTrend key={provider+control} points={history.filter(x=>x.provider===provider&&x.time_control===control).map(x=>({date:x.observed_at,value:x.rating}))} locale={locale} label={t("title")+" · "+providerLabel[provider]+" · "+t(control)} emptyLabel={t("noSnapshots")} color={trendColors[provider]}/>
  <div className="grid gap-3 sm:grid-cols-3">
   <label className="text-sm">{t("platform")}
    <ArkSelect className={field} value={provider} onChange={e=>{const p=e.target.value as Provider;
      setProvider(p);setControl("rapid");setPreview(null);setCursor(null);}}>
     <option value="lichess">{providerLabel.lichess}</option><option value="chesscom">{providerLabel.chesscom}</option>
    </ArkSelect>
   </label>
   <label className="text-sm">{t("timeControl")}
    <ArkSelect className={field} value={control} onChange={e=>setControl(e.target.value as Control)}>
     {controls[provider].map(x=><option key={x} value={x}>{t(x)}</option>)}
    </ArkSelect>
   </label>
   <label className="text-sm">{t("teacherRating")}
    <ArkInput type="number" min={100} max={4000} className={field} value={manual}
      onChange={e=>setManual(e.target.value)} />
   </label>
  </div>
  <ArkButton type="button" className={button} onClick={()=>void manualRecord()} disabled={busy}>
   {t("recordManual")}
  </ArkButton>
  <div className="border-t border-border pt-3 space-y-2">
   <label className="flex gap-2 items-start text-sm">
    <ArkInput type="checkbox" checked={externalApproved}
     onChange={e=>{setExternalApproved(e.target.checked);setPreview(null);setCursor(null);}} />
    {t("externalConsent")}
   </label>
   <ArkButton type="button" className={button} disabled={!externalApproved||busy}
    onClick={()=>void inspectProvider()}>{t("previewButton")}</ArkButton>
  </div>
  {preview&&<div className="border border-border rounded-lg p-3 space-y-2 text-sm">
   <h3 className="font-semibold" dir="auto">{t("review",{
     username:preview.username,provider:providerLabel[preview.provider]??t("unknown")
   })}</h3>
   <ul className="list-disc ps-5">
    {preview.ratings.map(x=><li key={x.timeControl}>
     {t(x.timeControl)}: {x.rating??t("unavailable")}{x.provisional===true?" "+t("provisionalSuffix"):""}
     {x.games!==null?" · "+t("games",{count:x.games}):""}
    </li>)}
   </ul>
   <p dir="auto">{preview.note}</p>
   <ArkButton type="button" className={button} disabled={busy||!externalApproved}
    onClick={()=>void acceptProvider()}>{t("importConfirm")}</ArkButton>
  </div>}
  {error&&<p role="alert" className="text-sm text-error">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  <div className="space-y-2">
   <h3 className="font-semibold text-sm">{t("recent")}</h3>
   {history.length===0?<p className="text-sm text-muted">{t("noSnapshots")}</p>:
    <div className="overflow-x-auto"><table aria-label={t("recent")} className="w-full text-xs">
     <thead><tr className="text-start"><th scope="col">{t("recorded")}</th><th scope="col">{t("provider")}</th><th scope="col">{t("control")}</th><th scope="col">{t("rating")}</th><th scope="col">{t("source")}</th><th scope="col">{t("status")}</th></tr></thead>
     <tbody>{history.map(x=><tr key={x.id} className="border-t border-border">
      <td>{new Date(x.observed_at).toLocaleDateString(locale)}</td><td><bdi>{providerLabel[x.provider]??t("unknown")}</bdi></td>
      <td>{t(x.time_control)}</td><td>{x.rating}</td><td>{t(sourceLabel[x.source]??"unknown")}</td>
      <td>{x.provisional===true?t("provisional"):x.provisional===false?t("established"):t("unknown")}</td>
     </tr>)}</tbody>
    </table></div>}
  </div>
 </section>;
}
