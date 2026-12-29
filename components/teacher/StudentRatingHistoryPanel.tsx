"use client";
import {LibraryIcon} from "./LibraryIcon";
import {RatingTrend,RatingPeriodControl,filterRatingPeriod,type RatingPeriod} from "@/components/ui/student-visuals";
import {EditAction} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {useRouter} from "next/navigation";
import Image from "next/image";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {onlineRatingContextChanged,notifyOnlineRatingContextChanged} from "@/lib/online-rating-context";
import type {readOnlineRatingFreshness} from "@/lib/server/online-rating-freshness";
import {useEffect,useState,useRef} from "react";
import {useLocale,useTranslations} from "next-intl";

type Provider="lichess"|"chesscom";
type Control="bullet"|"blitz"|"rapid"|"classical"|"daily"|"puzzle";
type Rating={
 id:string;provider:Provider;time_control:Control;rating:number;
 rating_deviation:number|null;provisional:boolean|null;games:number|null;
 source:"teacher_manual"|"provider_api";observed_at:string;fetched_at:string|null;source_username:string|null;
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
const button="rounded-lg bg-primary px-3 py-2 text-white font-medium disabled:opacity-50";

export function StudentRatingHistoryPanel({studentId,handles,updatedAt}:{studentId:string;handles:Record<Provider,string|null>;updatedAt:string}){
 const t=useTranslations("ratingHistory"),locale=useLocale();
  const toUserError=useLocalizedApiError();
 const [provider,setProvider]=useState<Provider>("lichess");
 const [control,setControl]=useState<Control>("rapid");
 const router=useRouter(),st=useTranslations("students"),common=useTranslations("common");
 const [period,setPeriod]=useState<RatingPeriod>("month");
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState("");
 const accountTrigger=useRef<HTMLButtonElement>(null),accountInput=useRef<HTMLInputElement>(null);
 const [nextOffset,setNextOffset]=useState<number|null>(null);
 const [loadingMore,setLoadingMore]=useState(false);
 useEffect(()=>{if(editing)accountInput.current?.focus({preventScroll:true});},[editing]);
 function closeEditor(){setEditing(false);requestAnimationFrame(()=>accountTrigger.current?.focus());}
 async function saveHandle(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||!editing)return;setBusy(true);setError("");
  try{
   const res=await fetch("/api/students/"+studentId,{method:"PUT",headers:{"Content-Type":"application/json","If-Match":JSON.stringify(updatedAt)},body:JSON.stringify({[provider==="lichess"?"lichessUsername":"chesscomUsername"]:draft.trim()||null})});
   const body=await res.json().catch(()=>null);if(!res.ok)throw new Error(toUserError(body,st("saveProfileError")));
   closeEditor();setPreview(null);setExternalApproved(false);setHistory([]);setFreshness([]);notifyOnlineRatingContextChanged(studentId);router.refresh();
  }catch(e){setError(toUserError(e,st("saveProfileError")));}finally{setBusy(false);}
 }

 const [loaded,setLoaded]=useState(false);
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
  setLoaded(false);setHistory([]);setNextOffset(null);
  fetch("/api/students/"+encodeURIComponent(studentId)+"/ratings?limit=100&provider="+provider+"&timeControl="+control,{
   cache:"no-store",signal:request.signal,
  }).then(async res=>{
   if(!res.ok)throw new Error(t("loadError"));
   const body=await res.json() as {snapshots:Rating[];providerFreshness?:Freshness;nextOffset:number|null};
   if(!request.signal.aborted){
    setLoaded(true);setHistory(body.snapshots);setNextOffset(body.nextOffset);setFreshness(body.providerFreshness??[]);
   }
  }).catch(()=>{if(!request.signal.aborted){setFreshness([]);setError(t("loadError"));}});
  return ()=>request.abort();
 },[studentId,t,revision,provider,control,handles.lichess,handles.chesscom]);
 async function loadMore(){
  if(nextOffset===null||loadingMore)return;
  setLoadingMore(true);
  try{
   const res=await fetch("/api/students/"+studentId+"/ratings?limit=100&provider="+provider+"&timeControl="+control+"&offset="+nextOffset,{cache:"no-store"});
   if(!res.ok)throw new Error(t("loadError"));
   const body=await res.json() as {snapshots:Rating[];nextOffset:number|null};
   setHistory(old=>Array.from(new Map([...old,...body.snapshots].map(x=>[x.id,x])).values()));setNextOffset(body.nextOffset);
  }catch{setError(t("loadError"));}finally{setLoadingMore(false);}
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
 const points=filterRatingPeriod(history.filter(x=>x.provider===provider&&x.time_control===control&&x.source==="provider_api"&&handles[provider]!==null&&x.source_username===handles[provider]).map(x=>({date:x.observed_at,value:x.rating})),period);
 return <section aria-label={t("aria")} className="rounded-xl border border-border bg-surface p-4 space-y-3">
  <h2 className="sr-only">{t("title")}</h2>
  <div className="sp-providers flex gap-2 items-center flex-wrap">
   {(["lichess","chesscom"] as const).map(p=><ArkButton key={p} type="button" disabled={busy||loadingMore||editing} title={providerLabel[p]} aria-label={providerLabel[p]} aria-pressed={provider===p} className="ccp-edit-action" onClick={()=>{setProvider(p);setControl("rapid");setPreview(null);setCursor(null);setExternalApproved(false);}}><Image src={"/provider-marks/"+p+".svg"} alt="" width={30} height={32} unoptimized className={"ccp-provider-mark "+p}/></ArkButton>)}
   <form className="ccp-rating-account-identity" data-editing={editing} onSubmit={saveHandle} onKeyDown={e=>{if(e.key==="Escape"&&editing&&!busy){e.preventDefault();e.stopPropagation();closeEditor();}}}>
    <div className="ccp-rating-account-slot"><bdi aria-hidden={editing||undefined}>{handles[provider]?"@"+handles[provider]:"—"}</bdi>
    {editing&&<label className="ccp-rating-account-field"><span aria-hidden="true">@</span><ArkInput ref={accountInput} aria-label={t("username")} placeholder={t("username")} value={draft} maxLength={30} onChange={e=>setDraft(e.target.value)} dir="ltr" autoComplete="off" disabled={busy}/></label>}</div>
    <div className="ccp-rating-account-actions">{editing?<><EditAction kind="cancel" label={common("cancel")} type="button" disabled={busy} onClick={closeEditor}/><EditAction kind="save" label={st("saveProfile")} type="submit" disabled={busy}/></>:<ArkButton type="button" ref={accountTrigger} aria-label={t("editAccount")+" "+providerLabel[provider]} title={t("editAccount")+" "+providerLabel[provider]} disabled={busy||loadingMore} className="ccp-student-symbol-button" onClick={()=>{setDraft(handles[provider]??"");setEditing(true);}}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 20l4-1 12-12-4-4L4 15z M14 5l5 5"/></svg></ArkButton>}</div>
   </form>
  </div>
  <RatingPeriodControl value={period} onChange={setPeriod} label={t("period")} labels={{week:t("week"),month:t("month"),year:t("year"),all:t("allTime")}}/>
  <div className="flex gap-2 flex-wrap" role="group" aria-label={t("timeControl")}>{controls[provider].map(c=><ArkButton key={c} type="button" disabled={loadingMore} aria-pressed={control===c} className="rounded-xl px-3 py-2 min-h-11 border border-border" onClick={()=>setControl(c)}>{t(c)}</ArkButton>)}</div>

  {freshness.length>0&&<div className="space-y-1">
   <h3 className="sr-only">{t("automaticStatusTitle")}</h3>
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
  {loaded&&(points.length?<RatingTrend key={provider+control+period} points={points} locale={locale} label={t("historicalAccount")+" · "+providerLabel[provider]+" · "+t(control)} emptyLabel={t("noPeriod")} color={trendColors[provider]}/>:<p className="sp-empty">{t(history.length?"noPeriod":"noSnapshots")}</p>)}
  {nextOffset!==null&&<div className="space-y-1"><p className="text-sm text-muted">{t("partialHistory")}</p><ArkButton type="button" className="text-primary min-h-11" disabled={loadingMore} onClick={()=>void loadMore()}>{t("moreHistory")}</ArkButton></div>}
  <Disclosure inlineRecord className="sp-tool" label={<><LibraryIcon name="globe"/>{t("previewButton")}</>}>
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
  </Disclosure>
 {error&&<p role="alert" className="text-sm text-error">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  <Disclosure inlineRecord label={<><LibraryIcon name="clock"/>{t("recent")}</>} className="sp-tool space-y-2">
   {history.length===0?<p className="text-sm text-muted">{t("noSnapshots")}</p>:
    <div className="overflow-x-auto"><table aria-label={t("recent")} className="w-full text-xs">
     <thead><tr className="text-start"><th scope="col">{t("recorded")}</th><th scope="col">{t("provider")}</th><th scope="col">{t("control")}</th><th scope="col">{t("rating")}</th><th scope="col">{t("source")}</th><th scope="col">{t("status")}</th></tr></thead>
     <tbody>{history.map(x=><tr key={x.id} className="border-t border-border">
      <td>{new Date(x.observed_at).toLocaleDateString(locale)}</td><td><bdi>{providerLabel[x.provider]??t("unknown")}</bdi></td>
      <td>{t(x.time_control)}</td><td>{x.rating}</td><td>{t(sourceLabel[x.source]??"unknown")}</td>
      <td>{x.provisional===true?t("provisional"):x.provisional===false?t("established"):t("unknown")}</td>
     </tr>)}</tbody>
    </table></div>}
  </Disclosure>
 </section>;
}
