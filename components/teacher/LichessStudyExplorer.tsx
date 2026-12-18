"use client";
import {LibraryIcon} from "./LibraryIcon";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useTranslations} from "next-intl";
import {MasterDetail,RecordRow,RecordTitle} from "@/components/ui/workspace-layout";
import {Disclosure} from "@/components/ui/disclosure";
import {available,firstAvailable,focusElement,rowTarget,nestedEscape} from "@/components/ui/workspace-focus";
import type {MaterialPosition} from "@/lib/material-replay";
import {MaterialReplayBoard,MaterialReplayPositions} from "@/components/teacher/MaterialReplayBoard";
import Link from "next/link";
import {LichessStudyImportPanel} from "@/components/teacher/LichessStudyImportPanel";

type Study={id:string;name:string;createdAt:number|null;updatedAt:number|null};
type Chapter={studyId:string;studyName:string;chapterNumber:number;chapterId:string|null;chapterName:string;chapterUrl:string;eco:string|null;opening:string|null;fen:string|null};
type Result={username:string;studies:Study[];matches:Chapter[];chapterCount:number;truncated:boolean};

/** The same owner-scoped metadata read is exposed to website and MCP.
 * Do not fetch private PGN in the client or imply a metadata read imported content. */
export function LichessStudyExplorer({importEnabled=false}:{importEnabled?:boolean}){
 const t=useTranslations("lichessExplorer"),common=useTranslations("common"),nav=useTranslations("nav"),catalog=useTranslations("materialCatalog"),library=useTranslations("materialLibrary");
 const toUserError=useLocalizedApiError(),imp=useTranslations("lichessImport");
 const [importMode,setImportMode]=useState<"study"|"chapter"|null>(null);
 const [query,setQuery]=useState(""),[studyId,setStudyId]=useState(""),[chapterNumber,setChapterNumber]=useState(""),[current,setCurrent]=useState<Study|null>(null);
 const [result,setResult]=useState<Result|null>(null),[selected,setSelected]=useState<Chapter|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [replay,setReplay]=useState<{key:string;digest:string;positions:MaterialPosition[]}|null>(null),[replayError,setReplayError]=useState(""),[replayBusy,setReplayBusy]=useState(false);
 const selectedKey=selected?.studyId+":"+selected?.chapterId;
 useEffect(()=>{if(!selected?.chapterId)return;const controller=new AbortController();let active=true;
  setReplay(null);setReplayError("");setReplayBusy(true);
  const params=new URLSearchParams({studyId:selected.studyId,chapterId:selected.chapterId});
  void fetch("/api/lichess/studies?"+params,{cache:"no-store",signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok||data.studyId!==selected.studyId||data.chapterId!==selected.chapterId||!Array.isArray(data.positions)||!data.positions.length)throw Error("Replay unavailable");if(active)setReplay({key:selectedKey,digest:data.digest,positions:data.positions})}).catch(()=>{if(active)setReplayError(t("replayUnavailable"))}).finally(()=>{if(active)setReplayBusy(false)});
  return ()=>{active=false;controller.abort()};
 },[selected,selectedKey,t]);
 const [detailOpen,setDetailOpen]=useState(true),[mobileDetail,setMobileDetail]=useState(false);
 const root=useRef<HTMLElement>(null),origin=useRef<HTMLElement|null>(null),abort=useRef<AbortController|null>(null),sequence=useRef(0),focusStudy=useRef<string|null>(null);
 useEffect(()=>()=>{abort.current?.abort()},[]);
 async function load(id:string,keywords:string,number:string,study:Study|null){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;const seq=++sequence.current;
  setImportMode(null);setCurrent(study);setStudyId(id);setSelected(null);setMobileDetail(false);setResult(null);setBusy(true);setError("");
  try{
   const params=new URLSearchParams({limit:"100"});if(id)params.set("studyId",id);if(keywords.trim())params.set("query",keywords.trim());if(number.trim())params.set("chapterNumber",number.trim());
   const res=await fetch("/api/lichess/studies?"+params,{credentials:"same-origin",cache:"no-store",signal:controller.signal});
   const data=await res.json();if(!res.ok)throw new Error(data.error??t("searchFailed"));if(seq===sequence.current&&!controller.signal.aborted)setResult(data as Result);
  }catch(e){if(seq===sequence.current&&!controller.signal.aborted)setError(toUserError(e,t("searchFailed")))}
  finally{if(seq===sequence.current&&!controller.signal.aborted)setBusy(false)}
 }
 function search(e:FormEvent){e.preventDefault();void load(studyId,query,chapterNumber,current?.id===studyId?current:null)}
 function openStudy(s:Study){setQuery("");setChapterNumber("");void load(s.id,"","",s)}
 function up(){focusStudy.current=current?.id??studyId;setQuery("");setChapterNumber("");void load("","","",null)}
 function choose(c:Chapter){setImportMode(null);origin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setSelected(c);setDetailOpen(true);setMobileDetail(true)}
 useEffect(()=>{
  if(!selected||!detailOpen||!mobileDetail)return;
  const row=root.current?.querySelector<HTMLElement>('.ccp-lichess-directory [aria-pressed="true"]');
  if(available(row))row.scrollIntoView({block:"nearest"});
 },[selected,detailOpen,mobileDetail]);
 function back(){setMobileDetail(false);requestAnimationFrame(()=>focusElement(origin.current))}
 useEffect(()=>{if(!result)return;const id=focusStudy.current;focusStudy.current=null;if(id){requestAnimationFrame(()=>focusElement(Array.from(root.current?.querySelectorAll<HTMLElement>("[data-study-id] button")??[]).find(e=>e.parentElement?.dataset.studyId===id)||firstAvailable(root.current,".ccp-lichess-directory .ccp-record-row")))}},[result]);
 const providerName="Lichess";
 const inStudy=!!studyId,displayName=current?.name??result?.matches[0]?.studyName??studyId;
 const master=<div className="ccp-lichess-directory space-y-3">
  <h2 className="sr-only">{providerName}</h2>
  <form onSubmit={search} className="space-y-2">
   <div className="ml-provider-tools flex gap-2"><ArkInput type="search" className="min-w-0 flex-1 rounded-md border border-border px-3 py-2" aria-label={t("keywords")} placeholder={common("search")} value={query} maxLength={120} disabled={busy} onChange={e=>setQuery(e.target.value)}/><ArkButton type="submit" className="ccp-library-up" aria-label={t("search")} title={t("search")} disabled={busy}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg></ArkButton>{result&&<ArkButton type="button" className="ccp-library-up" aria-label={library("refresh")} title={library("refresh")} disabled={busy} onClick={()=>void load(studyId,query,chapterNumber,current)}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg></ArkButton>}</div>
   <Disclosure label={t("advancedSearch")}><label className="block text-sm">{t("studyId")}<ArkInput className="w-full rounded-md border border-border p-2" value={studyId} disabled={busy} onChange={e=>{setStudyId(e.target.value);setCurrent(null);setSelected(null);setResult(null);setMobileDetail(false)}} maxLength={8} pattern="[a-zA-Z0-9]{8}"/></label><label className="block text-sm">{t("chapterNumber")}<ArkInput className="w-full rounded-md border border-border p-2" type="number" min={1} max={64} disabled={!studyId} value={chapterNumber} onChange={e=>setChapterNumber(e.target.value)}/></label></Disclosure>
  </form>
  {inStudy&&<div className="ccp-library-breadcrumb"><ArkButton type="button" className="ccp-library-up" aria-label={common("back")} title={common("back")} disabled={busy} onClick={up}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5m7-7-7 7 7 7"/></svg></ArkButton><strong><bdi>{displayName}</bdi></strong></div>}
  {importEnabled&&inStudy&&result&&<ArkButton type="button" className="ccp-library-button ml-import" onClick={()=>{origin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setSelected(null);setImportMode("study");setDetailOpen(true);setMobileDetail(true)}}><LibraryIcon name="download"/>{imp("study")}</ArkButton>}
  {busy&&<p role="status">{common("loading")}</p>}{error&&<p role="alert" className="text-error">{error}</p>}
  {!result&&!busy&&!error&&<ArkButton type="button" className="ccp-library-button ml-import" onClick={()=>void load("","","",null)}><LibraryIcon name="study_chapter"/>{t("browseStudies")}</ArkButton>}
  {result&&<div className="ccp-library-tree">{result.studies.map(s=><div key={s.id} data-study-id={s.id}><RecordRow title={<span className="ccp-folder-row-title"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 5h7l3 3h8v12H3z"/></svg><bdi>{s.name}</bdi></span>} onSelect={()=>openStudy(s)}/></div>)}
   {result.matches.map(c=><div key={c.studyId+":"+c.chapterNumber}><RecordRow title={<bdi>{c.chapterName}</bdi>} meta={c.chapterNumber} description={[c.eco,c.opening].filter(Boolean).join(" · ")||undefined} selected={selected?.studyId===c.studyId&&selected.chapterNumber===c.chapterNumber} onSelect={()=>choose(c)}/></div>)}
   {!result.studies.length&&!result.matches.length&&<p>{t("noMatches")}</p>}</div>}
  {result&&<p className="text-xs text-muted"><bdi dir="ltr">@{result.username}</bdi>{result.truncated?t("truncated"):""}</p>}
  <Link href="/account#connections" className="text-sm text-primary">{t("manageConnection")}</Link>
 </div>;
 const selectedChapter=selected?.chapterId?{chapterId:selected.chapterId,chapterName:selected.chapterName}:undefined;
 const chapterMode=importMode==="chapter"&&selected;
 const sourceId=chapterMode?selected.studyId:studyId;
 const sourceName=chapterMode?selected.studyName:displayName;
 const chapterTrigger=useRef<HTMLButtonElement>(null);
 function closeImport(){
  setImportMode(null);
  requestAnimationFrame(()=>focusElement(chapterMode?chapterTrigger.current:origin.current));
 }
 const importPanel=importEnabled&&importMode?<LichessStudyImportPanel key={sourceId+":"+importMode+":"+selected?.chapterId} studyId={sourceId} studyName={sourceName} chapter={importMode==="chapter"?selectedChapter:undefined} chapters={(result?.matches??[]).filter(c=>c.studyId===sourceId).flatMap(c=>c.chapterId?[{chapterId:c.chapterId,chapterName:c.chapterName}]:[])} onClose={closeImport}/>:null;
 const detail=selected?<div className="ml-preview"><RecordTitle title={<bdi>{selected.chapterName}</bdi>} subtitle={<bdi>{selected.studyName} · {t("chapter",{number:selected.chapterNumber})}</bdi>}/><div className="ml-stage">{replay?.key===selectedKey?<MaterialReplayPositions key={replay.digest} states={replay.positions}/>:<>{selected.fen&&<MaterialReplayBoard key={selectedKey} fen={selected.fen}/>} {selected.chapterId&&replayBusy&&<p role="status">{common("loading")}</p>}{selected.chapterId&&replayError&&<p role="status">{replayError}</p>}</>}<div className="ml-info"><p className="text-sm text-muted">{t(replay?.key===selectedKey?"liveReplay":"metadataOnly")}</p>{!importMode&&importEnabled&&selectedChapter&&<ArkButton ref={chapterTrigger} type="button" className="ccp-library-button ml-import" onClick={()=>setImportMode("chapter")}><LibraryIcon name="download"/>{imp("chapter")}</ArkButton>}{importPanel}<a className="text-primary underline" href={selected.chapterUrl} target="_blank" rel="noopener noreferrer">{catalog("originalSource")}</a></div></div></div>:<div className="ccp-material-folder-summary"><RecordTitle title={inStudy?<bdi>{displayName}</bdi>:t("browseStudies")}/>{inStudy&&result&&<p>{t("chapterCount",{count:result.chapterCount})}</p>}{importPanel}</div>;
 return <section ref={root} aria-label={t("aria")} className="ccp-material-workspace" onKeyDown={e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!(e.target instanceof HTMLElement))return;
  const row=e.target.closest<HTMLElement>(".ccp-lichess-directory .ccp-record-row");
  if(row===e.target){const rows=Array.from(root.current?.querySelectorAll<HTMLElement>(".ccp-lichess-directory .ccp-record-row")??[]).filter(available);const next=rowTarget(row,rows,e.key);if(next){e.preventDefault();focusElement(next);return}}
  if(e.key==="Escape"&&!importMode&&!nestedEscape(e.target)&&e.target.closest(".ccp-inspector")){e.preventDefault();e.stopPropagation();back()}
 }}><MasterDetail compactToggle master={master} detail={selected||importMode?detail:null} masterLabel={t("browseStudies")} detailLabel={catalog("materialDetails")} detailOpen={detailOpen} onDetailOpenChange={setDetailOpen} mobileDetail={mobileDetail} onBack={back} backLabel={common("back")} showDetailLabel={nav("showDetails")} hideDetailLabel={nav("hideDetails")}/></section>
}
