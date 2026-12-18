"use client";
import {LibraryIcon} from "./LibraryIcon";
import {useEffect,useState,useRef} from "react";
import {useTranslations} from "next-intl";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {ContextActions} from "@/components/ui/workspace-layout";
import {MaterialCollectionPicker} from "@/components/teacher/MaterialLibraryNavigation";
import type {LibraryCollection} from "@/lib/material-library-client";
import {lichessImportPlanSchema,lichessImportReceiptSchema,type LichessImportPlan,type LichessImportReceipt} from "@/lib/lichess-import-contract";


type ChapterOption={chapterId:string;chapterName:string};
export function LichessStudyImportPanel({studyId,studyName,chapter,chapters,onClose}:{studyId:string;studyName:string;chapter?:ChapterOption;chapters:ChapterOption[];onClose:()=>void}){
 const t=useTranslations("lichessImport"),common=useTranslations("common"),library=useTranslations("materialLibrary");
 const [destination,setDestination]=useState<LibraryCollection|null>(null),[createFolder,setCreateFolder]=useState(!chapter);
 const [folderName,setFolderName]=useState(Array.from(studyName).slice(0,80).join(""));
 const [whole,setWhole]=useState(!chapter),[chosen,setChosen]=useState<string[]>(chapter?[chapter.chapterId]:chapters.map(c=>c.chapterId));
 const [plan,setPlan]=useState<LichessImportPlan|null>(null),[receipt,setReceipt]=useState<LichessImportReceipt|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),lock=useRef(false);
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>panel.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus());
  return ()=>cancelAnimationFrame(frame);
 },[]);
 const focusNext=useRef(false);
 useEffect(()=>{
  if(busy||!focusNext.current)return;
  focusNext.current=false;
  const root=panel.current;
  if(!root||!(document.activeElement===document.body||root.contains(document.activeElement)))return;
  root.querySelector<HTMLElement>("[data-review-entry]")?.focus();
 },[busy,plan,receipt]);
 function revise(){
  focusNext.current=true;
  setPlan(null);
  setError("");
 }
 async function submit(action:"preview"|"commit"){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError("");
  const input=action==="preview"?{studyId,...(!whole?{chapterIds:chosen}:{}),destination:{collectionId:destination?.id??null,...(createFolder?{newFolderName:folderName.trim()}: {})},confirmedExternal:true}:{reviewId:plan?.reviewId,confirmed:true};
  try{
   const response=await fetch("/api/lichess/import",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({action,input})});
   const data=await response.json();
   if(!response.ok){
    const stale=["STALE_REVISION","PREVIEW_EXPIRED","NAME_CONFLICT","RECONNECT_REQUIRED"].includes(data.code);
    if(stale)revise();
    setError(t(stale?"reviewAgain":"failed"));
    return;
   }
   if(action==="preview")setPlan(lichessImportPlanSchema.parse(data));
   else setReceipt(lichessImportReceiptSchema.parse(data));
   focusNext.current=true;
  }catch{setError(t("failed"))}finally{lock.current=false;setBusy(false)}
 }
 return <section ref={panel} className="ccp-library-review ccp-import" onKeyDown={event=>{
  if(event.key==="Escape"&&plan&&!receipt&&!busy&&!event.defaultPrevented){
   event.preventDefault();event.stopPropagation();revise();
  }
 }} aria-label={t("title")}>
  <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{t("title")}</h3>
   <ArkButton className="ccp-library-up" type="button" aria-label={common("close")} title={common("close")} disabled={busy} onClick={onClose}><span aria-hidden="true">×</span></ArkButton></div>
  {receipt?<><p role="status" data-review-entry tabIndex={-1}>{t("saved",{created:receipt.created,refreshed:receipt.refreshed,reused:receipt.reused})}</p>
   <div className="ccp-import-list">{receipt.chapters.map(c=><a key={c.chapterId} className="text-primary underline block" href={"/learning?material="+c.materialId+"#material-library"}><bdi>{plan?.chapters.find(p=>p.chapterId===c.chapterId)?.chapterName??c.chapterId}</bdi></a>)}</div></>:
   plan?<><p>{t("reviewHint")}</p><ul className="ccp-import-list" data-review-entry tabIndex={0} aria-label={studyName}>{plan.chapters.map(c=><li key={c.chapterId} className="flex flex-wrap justify-between gap-2"><bdi dir="auto">{c.chapterName}</bdi><span data-action={c.action}>{t(c.action)}</span></li>)}</ul>
    {!plan.committable&&<p role="alert">{t("archivedHint")}</p>}
    <ContextActions><ArkButton type="button" className="ccp-library-button ccp-import-apply" disabled={busy||!plan.committable} onClick={()=>void submit("commit")}><LibraryIcon name="download"/>{t("apply")}</ArkButton>
    <ArkButton type="button" className="ccp-library-button" disabled={busy} onClick={revise}>{common("back")}</ArkButton></ContextActions>
   </>:<>
    {!chapter&&<><label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={whole} disabled={busy} onChange={e=>setWhole(e.target.checked)}/>{t("wholeStudy")}</label>
     {!whole&&<div className="max-h-52 overflow-auto space-y-1">{chapters.map(c=><label key={c.chapterId} className="flex gap-2 items-center"><ArkInput type="checkbox" disabled={busy} checked={chosen.includes(c.chapterId)} onChange={e=>setChosen(old=>e.target.checked?[...old,c.chapterId]:old.filter(id=>id!==c.chapterId))}/><bdi>{c.chapterName}</bdi></label>)}</div>}</>}
    <label className="flex gap-2 items-center"><ArkInput type="checkbox" checked={createFolder} disabled={busy} onChange={e=>setCreateFolder(e.target.checked)}/>{t("newFolder")}</label>
    {createFolder&&<label>{library("name")}<ArkInput className="w-full border border-border rounded-lg p-2" value={folderName} maxLength={80} disabled={busy} onChange={e=>setFolderName(e.target.value)}/></label>}
    <p className="text-sm">{library("destination")}</p><MaterialCollectionPicker value={destination} onPick={setDestination} refresh={0} allowRoot={createFolder} disabled={busy}/>
    <p className="text-sm text-muted">{t("previewHint")}</p>
    <ArkButton type="button" className="ccp-library-button ml-import" data-review-entry disabled={busy||(!whole&&!chosen.length)||(!createFolder&&!destination)||(createFolder&&!folderName.trim())} onClick={()=>void submit("preview")}><LibraryIcon name="search"/>{library("preview")}</ArkButton>
   </>}
   {error&&<p role="alert">{error}</p>}{busy&&<p role="status">{common("loading")}</p>}
 </section>;
}
