"use client";

import {available,firstAvailable,focusElement,nestedEscape,rowTarget} from "@/components/ui/workspace-focus";
import {MaterialUsage} from "./MaterialUsage";
import {CompactEmptyState} from "@/components/ui/compact-empty-state";
import {LibraryIcon} from "./LibraryIcon";
import {MaterialReplayBoard,StoredLichessChapterReplay} from "@/components/teacher/MaterialReplayBoard";
import {MaterialReadCache} from "@/lib/material-read-cache";
import {MaterialReads,activity,placements,folderKey,directoryKey,type RootDirectory} from "@/lib/material-preview-client";
import {isFreshHydration,shouldSpeculate} from "@/lib/navigation-performance";
import {RecordDialog} from "@/components/ui/record-dialog";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {useLocalizedApiError} from "@/i18n/use-localized-api-error";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {useTranslations} from "next-intl";
import {MasterDetail,RecordRow,RecordTitle,RecordProse} from "@/components/ui/workspace-layout";
import {MaterialLibraryNavigation,MaterialLibraryPlacements} from "@/components/teacher/MaterialLibraryNavigation";
import {libraryCall,materialFilters,type LibraryView,type Page,type LibraryMaterialSummary} from "@/lib/material-library-client";

type MaterialKind="game"|"puzzle"|"drill"|"study_chapter"|"external_link";
export type Material={
  id:string;kind:MaterialKind;title:string;description:string;source_url:string|null;revision:number;current_content_revision?:number;archived_at:string|null;
  chess_games:{pgn:string;white_player:string;black_player:string;result:string}|null;
  chess_puzzles:{fen:string;solution:string|null;themes:string[]}|null;
  chess_drills:{instructions:string;mode:string;repetitions:number|null}|null;
  chess_study_chapters:{provider:string;study_id:string;chapter_id:string|null}|null;
};
const field="w-full rounded-lg border border-border bg-surface p-2 text-foreground";
const button="rounded-lg bg-primary px-4 py-2 text-white font-semibold disabled:opacity-50";
const notation={game:"PGN",puzzle:"FEN"};
const kinds:MaterialKind[]=["game","puzzle","drill","study_chapter","external_link"];
export type MaterialCatalogInitial={materials:Material[];total:number;nextOffset:number|null;loadedAt:number};
function summary(m:LibraryMaterialSummary):Material{
 return {id:m.id,kind:m.kind,title:m.title,description:"",source_url:null,revision:m.revision,
  archived_at:m.archivedAt,chess_games:null,chess_puzzles:null,chess_drills:null,chess_study_chapters:null};
}
function detailKey(material:Pick<Material,"id"|"revision">){return "detail:"+material.id+":"+material.revision;}
function canWarm(){
 return !document.hidden&&shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection);
}
async function readDetail(id:string,priority:RequestPriority="auto"){
 const response=await fetch("/api/training/materials?id="+encodeURIComponent(id),{cache:"no-store",priority});
 if(!response.ok)throw Error("material");
 const result=await response.json() as Material;
 if(result.id!==id)throw Error("material");
 return result;
}
export function LearningMaterialsCatalog({workplaceId,directory,initial=null,linkedMaterial=null,linkedUnavailable=false,importEnabled=false}:{workplaceId:string|null;directory:RootDirectory|null;importEnabled?:boolean;initial?:MaterialCatalogInitial|null;linkedMaterial?:Material|null;linkedUnavailable?:boolean}){
  const t=useTranslations("materialCatalog"),nav=useTranslations("nav"),common=useTranslations("common");
  const toUserError=useLocalizedApiError(),confirm=useConfirm(),views=useTranslations("workspaceViews");
  const editorOrigin=useRef<HTMLElement|null>(null);
  const [editorDirty,setEditorDirty]=useState(false);
  const labels:Record<MaterialKind,string>={
    game:t("kindGame"),puzzle:t("kindPuzzle"),drill:t("kindDrill"),
    study_chapter:t("kindChapter"),external_link:t("kindExternal")
  };
  const [cache]=useState(()=>{
    const reads=new MaterialReadCache();
    if(directory&&isFreshHydration(directory.loadedAt)){
      reads.seed(directoryKey(null),directory.materials,directory.loadedAt);
      reads.seed(folderKey(null),directory.folders,directory.loadedAt);
    }
    return reads;
  });
  const [items,setItems]=useState<Material[]>(()=>linkedMaterial?initial?.materials??[]:directory?.materials.items.map(summary)??[]);
  const [linkedDetail,setLinkedDetail]=useState(linkedMaterial);
  const [libraryView,setLibraryView]=useState<LibraryView>({view:linkedMaterial?"all":"root"}),[libraryRefresh,setLibraryRefresh]=useState(0);
  const [cursor,setCursor]=useState<string|null>(null),[nextCursor,setNextCursor]=useState<string|null>(directory?.materials.nextCursor??null);
  const [scopedDetail,setScopedDetail]=useState<Material|null>(null),[detailLoading,setDetailLoading]=useState(false);
  const scoped=libraryView.view!=="all"||libraryView.archive==="archived";
  const detailSequence=useRef(0),selectedRef=useRef<string|null>(linkedMaterial?.id??null);
  const libraryLabels=useTranslations("materialLibrary");
  const [selectedId,setSelectedId]=useState<string|null>(linkedMaterial?.id??null);
  const [formOpen,setFormOpen]=useState(false),[detailOpen,setDetailOpen]=useState(true),[mobileDetail,setMobileDetail]=useState(Boolean(linkedMaterial));
  const [loading,setLoading]=useState(!directory&&(!initial||!linkedMaterial)),[listUnavailable,setListUnavailable]=useState(false);
  const initialRevalidation=useRef(Boolean(initial||directory));
  const listRequest=useRef(0),origin=useRef<HTMLElement|null>(null);
  const selected=!loading&&!listUnavailable?(scoped?(scopedDetail?.id===selectedId?scopedDetail:null):items.find(item=>item.id===selectedId)??(linkedDetail?.id===selectedId?linkedDetail:null)):null;
  const [editing,setEditing]=useState<{id:string;revision:number}|null>(null);
  const [relationSource,setRelationSource]=useState<Material|null>(null);
  const [targetMaterialId,setTargetMaterialId]=useState("");
  const [relationType,setRelationType]=useState<"extracted_from"|"derived_from"|"prerequisite">("derived_from");
  const [relationAction,setRelationAction]=useState<"link"|"unlink">("link");
  const [relations,setRelations]=useState<Array<{from_material_id:string;to_material_id:string;relation_type:string}>>([]);
  const [total,setTotal]=useState(initial?.total??0);
  const [offset,setOffset]=useState(0),[nextOffset,setNextOffset]=useState<number|null>(initial?.nextOffset??null);
  const [kind,setKind]=useState<MaterialKind>("game");
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [sourceUrl,setSourceUrl]=useState("");
  const [pgn,setPgn]=useState("");
  const [white,setWhite]=useState("");
  const [black,setBlack]=useState("");
  const [result,setResult]=useState<"1-0"|"0-1"|"1/2-1/2"|"*">("*");
  const [fen,setFen]=useState("");
  const [solution,setSolution]=useState("");
  const [themes,setThemes]=useState("");
  const [instructions,setInstructions]=useState("");
  const [mode,setMode]=useState<"calculation"|"repetition"|"endgame"|"opening"|"other">("other");
  const [repetitions,setRepetitions]=useState("");
  const [provider,setProvider]=useState<"lichess"|"other">("lichess");
  const [studyId,setStudyId]=useState("");
  const [chapterId,setChapterId]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState<MaterialKind|"">("");
  const [showArchived,setShowArchived]=useState(false);
  const [archivePreview,setArchivePreview]=useState<{
    materialId:string;title:string;revision:number;archived:boolean;
    assignmentCount:number;relationshipCount:number;canArchive:boolean;
  }|null>(null);
  const load=useCallback(async(force=false)=>{
    if(force){cache.clear();detailSequence.current++;setDetailLoading(false);}
    const plain=scoped&&!cursor&&!filter&&!showArchived&&!search.trim()&&(libraryView.view==="root"||libraryView.view==="collection")&&!libraryView.descendants&&!libraryView.collection?.archivedAt;
    const listKey=directoryKey(libraryView.collection?.id??null);
    const sequence=++listRequest.current;
    const background=initialRevalidation.current&&!force&&(!scoped||libraryView.view==="root"&&!cursor)&&!filter&&!search.trim()&&!showArchived&&offset===0&&libraryRefresh===0;
    initialRevalidation.current=false;
    if(!background&&!(plain&&cache.peek(listKey)))setLoading(true);
    setListUnavailable(false);
    if(scoped){
      try{
       const request=()=>libraryCall<Page<LibraryMaterialSummary>>("materials_list",{...materialFilters(libraryView,search),
        ...(showArchived&&libraryView.archive!=="archived"?{archive:"all"}:{}),limit:30,...(cursor?{cursor}:{}),
        ...(filter?{kind:filter}:{}),...(search.trim()?{query:search.trim()}: {})});
       const data=await (plain?cache.read(listKey,request):request());
       if(sequence!==listRequest.current)return;
       setItems(data.items.map(summary));
       setTotal(data.items.length);setNextCursor(data.nextCursor);setNextOffset(null);setLoading(false);
       if(selectedRef.current&&!data.items.some(m=>m.id===selectedRef.current)){setSelectedId(null);selectedRef.current=null;setScopedDetail(null);}
       const activeId=selectedRef.current;
       const active=data.items.find(item=>item.id===activeId);
       if(active){
        const detail=await cache.read(detailKey(active),()=>readDetail(active.id));
        if(sequence===listRequest.current&&selectedRef.current===active.id)setScopedDetail(detail);
       }
      }catch(e){if(sequence===listRequest.current){setLoading(false);setListUnavailable(true);if(cursor)setCursor(null);}throw e;}
      return;
    }
    const params=new URLSearchParams({limit:"100",offset:String(offset),includeArchived:showArchived?"true":"false"});
    if(filter)params.set("kind",filter);
    if(search.trim())params.set("query",search.trim());
    const response=await fetch("/api/training/materials?"+params,{cache:"no-store"});
    if(!response.ok){if(sequence===listRequest.current){setLoading(false);setListUnavailable(true);}throw new Error(t("loadFailed"));}
    const data=await response.json() as {materials:Material[];total:number;nextOffset:number|null};
    if(sequence!==listRequest.current)return;
    setItems(data.materials);setTotal(data.total);setNextOffset(data.nextOffset);
    if(linkedMaterial&&selectedRef.current===linkedMaterial.id){
     const inPage=data.materials.find(m=>m.id===linkedMaterial.id);
     if(inPage)setLinkedDetail(inPage);
     else{
      const res=await fetch("/api/training/materials?id="+encodeURIComponent(linkedMaterial.id),{cache:"no-store"});
      if(sequence!==listRequest.current)return;
      setLinkedDetail(res.ok?await res.json():null);
      if(!res.ok)setError(t("loadError"));
     }
    }
    setLoading(false);
  },[cache,filter,search,showArchived,offset,t,scoped,libraryView,cursor,libraryRefresh,linkedMaterial]);
  const firstLoad=useRef(load);
  useEffect(()=>{
    let active=true;
    if(firstLoad.current===load&&((!scoped&&isFreshHydration(initial?.loadedAt))||
      (scoped&&cache.peek(directoryKey(null))&&isFreshHydration(directory?.loadedAt))))return;
    const run=()=>void load().catch(()=>{if(active){setError(t("loadError"));setLoading(false);setListUnavailable(true);}});
    const timer=search.trim()?setTimeout(run,160):undefined;
    if(!timer)run();
    return()=>{active=false;clearTimeout(timer);listRequest.current+=1;};
  },[cache,directory,load,t,initial,scoped,search]);
  useEffect(()=>{
    let away:number|undefined;
    function leave(){away??=Date.now();}
    function resume(){
      if(document.hidden||away===undefined)return;
      const elapsed=Date.now()-away;away=undefined;
      if(elapsed>=3000){cache.clear();setLibraryRefresh(n=>n+1);}
    }
    function visibility(){if(document.hidden)leave();else resume();}
    window.addEventListener("blur",leave);
    window.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",visibility);
    return()=>{window.removeEventListener("blur",leave);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",visibility);};
  },[cache]);
  const workspace=useRef<HTMLElement>(null);
  const warmTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(warmTimer.current),[]);
  function warm(material:Material){
    clearTimeout(warmTimer.current);
    if(reviewOpen||!scoped||!canWarm())return;
    warmTimer.current=setTimeout(()=>{
      void cache.read(detailKey(material),()=>readDetail(material.id)).catch(()=>{});
    },100);
  }
  // Prime only the first two likely board previews, never learner activity.
  useEffect(()=>{
    if(loading||selectedId||search||filter||showArchived||libraryView.view!=="root"||!canWarm())return;
    const candidates=items.slice(0,8).filter(m=>m.kind==="puzzle"||m.kind==="game").slice(0,2);
    if(!candidates.length)return;
    const timer=setTimeout(()=>{
      if(!canWarm())return;
      for(const material of candidates){
        void cache.read(detailKey(material),()=>readDetail(material.id,"low")).catch(()=>{});
      }
    },300);
    return ()=>clearTimeout(timer);
  },[cache,items,loading,selectedId,search,filter,showArchived,libraryView]);
  const pendingEntry=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    const from=pendingEntry.current;
    if(!from||detailLoading)return;
    pendingEntry.current=null;
    if(!selected||document.activeElement!==from)return;
    const pane=workspace.current?.querySelector<HTMLElement>(".ccp-inspector");
    focusElement(firstAvailable(pane,".ml-step:not(:disabled),.ml-flip")??firstAvailable(pane));
  },[selected,detailLoading,mobileDetail,detailOpen]);
  function reveal(){origin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setDetailOpen(true);setMobileDetail(true);}
  function back(){
    setMobileDetail(false);
    requestAnimationFrame(()=>{
      if(!focusElement(origin.current))focusElement(firstAvailable(workspace.current,"[data-material-id] [aria-pressed=true]")??firstAvailable(workspace.current,".ml-search input"));
    });
  }
  function choose(material:Material){
    if(formOpen||busy||relationSource||archivePreview)return;
    clearTimeout(warmTimer.current);
    setSelectedId(material.id);selectedRef.current=material.id;setError("");setStatus("");reveal();
    void activity(cache,material.id,workplaceId).catch(()=>{});
    void placements(cache,material.id).catch(()=>{});
    if(!scoped)return;
    const seq=++detailSequence.current;
    const key=detailKey(material);
    const hit=cache.peek<Material>(key);
    setScopedDetail(hit??null);setDetailLoading(!hit);
    if(hit)return;
    void cache.read(key,()=>readDetail(material.id)).then(data=>{
      if(seq===detailSequence.current)setScopedDetail(data);
    }).catch(()=>{if(seq===detailSequence.current)setError(t("loadError"));})
      .finally(()=>{if(seq===detailSequence.current)setDetailLoading(false);});
  }
  function changeLibraryView(v:LibraryView){detailSequence.current++;setDetailLoading(false);selectedRef.current=null;setSelectedId(null);setScopedDetail(null);setOffset(0);setCursor(null);setLibraryView(v);setSearch("");setMobileDetail(false);}
  function refreshLibrary(){cache.clear();setCursor(null);setLibraryRefresh(n=>n+1);setError("");}
  function beginEdit(material:Material){
    editorOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setEditorDirty(false);
    setFormOpen(true);
    setEditing({id:material.id,revision:material.revision});
    setKind(material.kind);setTitle(material.title);setDescription(material.description);
    setSourceUrl(material.source_url??"");
    setPgn(material.chess_games?.pgn??"");
    setWhite(material.chess_games?.white_player??"");
    setBlack(material.chess_games?.black_player??"");
    setResult((material.chess_games?.result??"*") as typeof result);
    setFen(material.chess_puzzles?.fen??"");
    setSolution(material.chess_puzzles?.solution??"");
    setThemes(material.chess_puzzles?.themes.join(", ")??"");
    setInstructions(material.chess_drills?.instructions??"");
    setMode((material.chess_drills?.mode??"other") as typeof mode);
    setRepetitions(material.chess_drills?.repetitions?.toString()??"");
    setProvider((material.chess_study_chapters?.provider??"lichess") as typeof provider);
    setStudyId(material.chess_study_chapters?.study_id??"");
    setChapterId(material.chess_study_chapters?.chapter_id??"");
    setStatus("");setError("");
  }
  async function previewMaterialArchive(material:Material){
    setBusy(true);setArchivePreview(null);setError("");setStatus("");
    try{
      const response=await fetch("/api/training/materials/lifecycle?"+
        new URLSearchParams({materialId:material.id}),{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(toUserError(data, t("inspectError")));
      setArchivePreview(data);
    }catch(e){setError(toUserError(e, t("archiveUnavailable")));}
    finally{setBusy(false);}
  }
  async function changeMaterialLifecycle(materialId:string,revision:number,action:"archive"|"restore"){
    setBusy(true);setError("");setStatus("");
    try{
      const response=await fetch("/api/training/materials/lifecycle",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({materialId,expectedRevision:revision,action,
          requestId:crypto.randomUUID(),confirmed:true}),
      });
      const data=await response.json();
      if(!response.ok)throw new Error(toUserError(data, t("lifecycleError")));
      setStatus(action==="archive"?t("archived"):t("restored"));
      setArchivePreview(null);await load(true);
    }catch(e){setError(toUserError(e, t("lifecycleFailed")));}
    finally{setBusy(false);}
  }
  async function selectRelationshipSource(material:Material){
    setRelationSource(material);setTargetMaterialId("");setRelations([]);setError("");setStatus("");setBusy(true);
    try{
      const response=await fetch("/api/training/materials/relations?"+
        new URLSearchParams({materialId:material.id}),{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(toUserError(data, t("fetchRelations")));
      setRelations(data.relations??[]);
    }catch(e){setError(toUserError(e, t("fetchRelations")));}
    finally{setBusy(false);}
  }
  async function changeRelation(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!relationSource)return;
    setBusy(true);setError("");setStatus("");
    try{
      const response=await fetch("/api/training/materials/relations",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          fromMaterialId:relationSource.id,toMaterialId:targetMaterialId,
          relationType,action:relationAction,expectedRevision:relationSource.revision,
          requestId:crypto.randomUUID(),confirmed:true,
        }),
      });
      const data=await response.json();
      if(!response.ok)throw new Error(toUserError(data, t("changeRelation")));
      setStatus(relationAction==="link"?t("relationLinked"):t("relationUnlinked"));
      setRelationSource(null);setRelations([]);setTargetMaterialId("");
      await load(true);
    }catch(e){setError(toUserError(e, t("relationFailed")));}
    finally{setBusy(false);}
  }
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError("");setStatus("");
    const details:Record<string,unknown>=kind==="game"
      ?{pgn,whitePlayer:white,blackPlayer:black,result}
      :kind==="puzzle"?{fen,solution:solution||null,themes:themes.split(",").map(x=>x.trim()).filter(Boolean)}
      :kind==="drill"?{instructions,mode,repetitions:repetitions?Number(repetitions):null}
      :kind==="study_chapter"?{provider,studyId,chapterId:chapterId||null}
      :{};
    const payload={
      kind,title:title.trim(),description,sourceUrl:sourceUrl.trim()||null,details,
      requestId:crypto.randomUUID(),
      ...(editing?{materialId:editing.id,expectedRevision:editing.revision,confirmed:true}:{}),
    };
    try {
      const response=await fetch("/api/training/materials",{
        method:editing?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),
      });
      const data=await response.json();
      if(!response.ok)throw new Error(toUserError(data, t("createError")));
      setStatus(editing?t("corrected"):t("saved"));
      if(data?.material?.id){setSelectedId(data.material.id);selectedRef.current=data.material.id;if(scoped)setScopedDetail(data.material);}
      setEditing(null);setFormOpen(false);setEditorDirty(false);setDetailOpen(true);setMobileDetail(true);
      setTitle("");setDescription("");setPgn("");setFen("");setInstructions("");
      setSourceUrl("");setStudyId("");setChapterId("");setThemes("");setSolution("");
      await load(true);
    }catch(e){setError(toUserError(e, t("saveFailed")));}
    finally{setBusy(false);}
  }
  const reviewOpen=Boolean(formOpen||relationSource||archivePreview||busy);
  async function closeEditor(){
    if(busy||editorDirty&&!await confirm({message:views("leaveDraft")}))return;
    setEditing(null);setFormOpen(false);setEditorDirty(false);
    setTitle("");setDescription("");setPgn("");setFen("");setInstructions("");setSourceUrl("");
    setStudyId("");setChapterId("");setThemes("");setSolution("");setStatus("");setError("");
  }
  function openEditor(){
    if(reviewOpen)return;
    editorOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    setEditorDirty(false);setError("");setStatus("");setFormOpen(true);
  }
  const emptyCreate=!loading&&!listUnavailable&&!items.length&&!linkedDetail&&!offset&&!cursor&&!search.trim()&&!filter&&["all","uncategorized"].includes(libraryView.view)&&!showArchived;
  const editor=<RecordDialog open={formOpen} title={editing?t("correctMaterial"):t("addMaterial")} busy={busy} dirty={editorDirty} wide onClose={closeEditor} finalFocusEl={()=>editorOrigin.current}>
    <form onSubmit={create} onChangeCapture={()=>{setEditorDirty(true);}} className="ccp-record-form">
      <div className="ccp-form-grid">
        <label className="text-sm">{t("materialType")}
          <ArkSelect className={field} value={kind} disabled={!!editing} onChange={e=>setKind(e.target.value as MaterialKind)}>
            {kinds.map(k=><option key={k} value={k}>{labels[k]}</option>)}
          </ArkSelect>
        </label>
        <label className="text-sm">{t("titleField")}
          <ArkInput className={field} value={title} maxLength={160} required onChange={e=>setTitle(e.target.value)}/>
        </label>
      </div>
      <label className="block text-sm">{t("description")}
        <ArkTextarea className={field} rows={2} maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/>
      </label>
      <label className="block text-sm">{t("sourceUrl")} {kind==="study_chapter"||kind==="external_link"?t("required"):t("optional")}
        <ArkInput dir="ltr" className={field} type="url" value={sourceUrl} required={kind==="study_chapter"||kind==="external_link"} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://lichess.org/study/..."/>
      </label>
      {kind==="game"&&<div className="space-y-2">
        <label className="block text-sm">{t("gamePgn")}
          <ArkTextarea dir="ltr" className={field} rows={5} value={pgn} required onChange={e=>setPgn(e.target.value)} placeholder={"1. e4 e5 2. Nf3 Nc6 *"}/>
        </label>
        <div className="ccp-form-grid">
          <label className="text-sm">{t("white")}<ArkInput className={field} value={white} maxLength={120} onChange={e=>setWhite(e.target.value)}/></label>
          <label className="text-sm">{t("black")}<ArkInput className={field} value={black} maxLength={120} onChange={e=>setBlack(e.target.value)}/></label>
          <label className="text-sm">{t("result")}
            <ArkSelect className={field} value={result} onChange={e=>setResult(e.target.value as typeof result)}>
              {["*","1-0","0-1","1/2-1/2"].map(v=><option key={v} value={v}>{v}</option>)}
            </ArkSelect>
          </label>
        </div>
        <p className="text-xs text-muted">{t("pgnWarning")}</p>
      </div>}
      {kind==="puzzle"&&<div className="space-y-2">
        <label className="block text-sm">{t("puzzleFen")}
          <ArkInput dir="ltr" className={field} value={fen} required onChange={e=>setFen(e.target.value)} placeholder="... w KQkq - 0 1"/>
        </label>
        <label className="block text-sm">{t("solution")}
          <ArkTextarea dir="ltr" className={field} rows={2} value={solution} onChange={e=>setSolution(e.target.value)}/>
        </label>
        <label className="block text-sm">{t("themes")}
          <ArkInput className={field} value={themes} onChange={e=>setThemes(e.target.value)} placeholder={t("themesExample")}/>
        </label>
      </div>}
      {kind==="drill"&&<div className="space-y-2">
        <label className="block text-sm">{t("drillInstructions")}
          <ArkTextarea className={field} rows={3} required value={instructions} onChange={e=>setInstructions(e.target.value)}/>
        </label>
        <div className="ccp-form-grid">
          <label className="text-sm">{t("mode")}
            <ArkSelect className={field} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
              {(["other","calculation","repetition","endgame","opening"] as const).map(v=>
                <option key={v} value={v}>{t(v==="other"?"modeOther":v==="calculation"?"modeCalculation":
                  v==="repetition"?"modeRepetition":v==="endgame"?"modeEndgame":"modeOpening")}</option>)}
            </ArkSelect>
          </label>
          <label className="text-sm">{t("repetitions")}
            <ArkInput className={field} type="number" min={1} max={10000} value={repetitions} onChange={e=>setRepetitions(e.target.value)}/>
          </label>
        </div>
      </div>}
      {kind==="study_chapter"&&<div className="ccp-form-grid">
        <label className="text-sm">{t("provider")}
          <ArkSelect className={field} value={provider} onChange={e=>setProvider(e.target.value as typeof provider)}>
            <option value="lichess">Lichess</option><option value="other">{t("providerOther")}</option>
          </ArkSelect>
        </label>
        <label className="text-sm">{t("studyId")}
          <ArkInput dir="ltr" className={field} maxLength={128} value={studyId} required onChange={e=>setStudyId(e.target.value)}/>
        </label>
        <label className="text-sm">{t("chapterId")}
          <ArkInput dir="ltr" className={field} maxLength={128} value={chapterId} onChange={e=>setChapterId(e.target.value)}/>
        </label>
      </div>}
      {error&&<p role="alert" className="text-sm text-error">{error}</p>}
      <div className="ccp-record-dialog-actions">
        <Button variant="secondary" type="button" disabled={busy} onClick={closeEditor}>{editing?t("cancelCorrection"):common("cancel")}</Button>
        <Button type="submit" disabled={busy}>{busy?t("saving"):editing?t("saveCorrection"):t("saveMaterial")}</Button>
      </div>
    </form></RecordDialog>;
  const detail=<div className="space-y-4 ccp-material-detail">
    {archivePreview&&<div className="rounded-xl border border-border p-4 space-y-2" aria-label={t("archiveAria")}>
      <h3 className="font-semibold">{t("archivePreview",{name:archivePreview.title})}</h3>
      <p className="text-sm text-muted">{t("archiveImpact",{
      assignments:archivePreview.assignmentCount,relations:archivePreview.relationshipCount})}</p>
      {!archivePreview.canArchive&&<p role="alert" className="text-sm text-red-500">{t("archiveBlocked")}</p>}
      <div className="flex gap-2">
        <ArkButton type="button" className={button} disabled={busy||!archivePreview.canArchive} onClick={()=>{void changeMaterialLifecycle(archivePreview.materialId,archivePreview.revision,"archive");}}>{t("confirmArchive")}</ArkButton>
        <ArkButton type="button" className="rounded-lg border border-border px-3 py-2 text-sm" onClick={()=>setArchivePreview(null)}>{t("cancel")}</ArkButton>
      </div>
    </div>}
    {relationSource&&<form onSubmit={changeRelation} className="rounded-xl border border-border p-4 space-y-3" aria-label={t("relationshipsAria")}>
      <h3 className="font-semibold">{t("relationshipsTitle",{name:relationSource.title})}</h3>
      <p className="text-xs text-muted">{t("relationshipsHint")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">{t("operation")}
          <ArkSelect className={field} value={relationAction} onChange={e=>setRelationAction(e.target.value as "link"|"unlink")}>
            <option value="link">{t("link")}</option><option value="unlink">{t("unlink")}</option>
          </ArkSelect>
        </label>
        <label className="text-sm">{t("relationship")}
          <ArkSelect className={field} value={relationType} onChange={e=>setRelationType(e.target.value as typeof relationType)}>
            <option value="derived_from">{t("derivedFrom")}</option>
            <option value="extracted_from">{t("extractedFrom")}</option>
            <option value="prerequisite">{t("prerequisite")}</option>
          </ArkSelect>
        </label>
        <label className="text-sm">{t("targetMaterial")}
          <ArkSelect className={field} required value={targetMaterialId} onChange={e=>setTargetMaterialId(e.target.value)}>
            <option value="">{t("chooseMaterial")}</option>
            {items.filter(m=>m.id!==relationSource.id).map(m=><option key={m.id} value={m.id}>{labels[m.kind]}: {m.title}</option>)}
          </ArkSelect>
        </label>
      </div>
      <div className="flex gap-2">
        <ArkButton type="submit" className={button} disabled={busy||!targetMaterialId}>{relationAction==="link"?t("saveRelationship"):t("removeRelationship")}</ArkButton>
        <ArkButton type="button" className="rounded-lg border border-border px-3 py-2 text-sm" onClick={()=>{setRelationSource(null);setRelations([]);}}>{t("cancel")}</ArkButton>
      </div>
      <p className="text-xs text-muted">{t("existingRelations",{count:relations.length})}</p>
    </form>}
    {!relationSource&&!archivePreview&&selected&&<div className="ml-preview">
      {(()=>{const material=selected;return <>
        <RecordTitle title={<bdi dir="auto">{material.title}</bdi>} actions={<>
        <ArkButton className="rounded border border-border px-3 py-2 min-h-11 text-sm" type="button" disabled={busy} onClick={()=>beginEdit(material)} aria-label={t("correctAria",{name:material.title})} title={t("correctButton")}><LibraryIcon name="pencil"/></ArkButton>
        <ArkButton className="rounded border border-border px-3 py-2 min-h-11 text-sm" type="button" disabled={busy} onClick={()=>{void selectRelationshipSource(material);}} aria-label={t("linkAria",{name:material.title})} title={t("relationsButton")}><LibraryIcon name="link"/></ArkButton>
        {material.archived_at
          ?<ArkButton type="button" className="rounded border border-border px-3 py-2 min-h-11 text-sm" disabled={busy} onClick={()=>{void changeMaterialLifecycle(material.id,material.revision,"restore");}} aria-label={t("restoreAria",{name:material.title})} title={t("restoreButton")}><LibraryIcon name="restore"/></ArkButton>
          :<ArkButton type="button" className="rounded border border-border px-3 py-2 min-h-11 text-sm" disabled={busy} onClick={()=>{void previewMaterialArchive(material);}} aria-label={t("archiveButtonAria",{name:material.title})} title={t("archiveButton")}><LibraryIcon name="archived"/></ArkButton>}
        </>}/>
        <div className="ml-stage">
        {material.chess_puzzles&&<MaterialReplayBoard key={material.id} fen={material.chess_puzzles.fen}/>}
        {material.chess_games&&<MaterialReplayBoard key={material.id} pgn={material.chess_games.pgn}/>}
        {importEnabled&&material.chess_study_chapters?.provider==="lichess"&&material.current_content_revision&&<StoredLichessChapterReplay key={material.id+":"+material.current_content_revision} materialId={material.id} contentRevision={material.current_content_revision}/>}
        <div className="ml-info ml-insights">
        <MaterialUsage key={material.id+":"+workplaceId} materialId={material.id} workplaceId={workplaceId}>
        {material.description&&<RecordProse>{material.description}</RecordProse>}
        {material.chess_games&&(material.chess_games.white_player||material.chess_games.black_player)&&<p className="text-xs text-muted"><bdi dir="auto">{material.chess_games.white_player}</bdi>
         {" – "}<bdi dir="auto">{material.chess_games.black_player}</bdi>
         {" ("}<bdi dir="ltr">{material.chess_games.result}</bdi>{")"}</p>}
        {material.chess_drills&&<RecordProse>{material.chess_drills.instructions}</RecordProse>}
        {material.chess_games&&<Disclosure inlineRecord className="ml-data" label={<span title={t("gamePgn")}><LibraryIcon name="code"/>{notation.game}</span>}><pre dir="ltr" className="whitespace-pre-wrap break-all text-sm">{material.chess_games.pgn}</pre></Disclosure>}
        {material.chess_puzzles&&<><Disclosure inlineRecord className="ml-data" label={<span title={t("puzzleFen")}><LibraryIcon name="code"/>{notation.puzzle}</span>}><p className="text-sm font-mono break-all" dir="ltr">{material.chess_puzzles.fen}</p></Disclosure>{material.chess_puzzles.solution&&<Disclosure  label={<>{t("solution")}</>}><RecordProse>{material.chess_puzzles.solution}</RecordProse></Disclosure>}</>}
        <MaterialLibraryPlacements key={material.id} materialId={material.id} archived={!!material.archived_at} refresh={libraryRefresh} onChanged={refreshLibrary} disabled={busy}/>
        {material.chess_study_chapters&&<p className="text-xs text-muted">{t("studyChapterSummary",{
        study:material.chess_study_chapters.study_id,
        chapter:material.chess_study_chapters.chapter_id||t("notSpecified")})}</p>}
        {material.source_url&&<a className="text-sm underline" href={material.source_url} target="_blank" rel="noopener noreferrer">{t("originalSource")}</a>}
        </MaterialUsage></div></div>
      </>;})()}
    </div>}
    {!relationSource&&!archivePreview&&!selected&&(detailLoading?<p role="status" className="text-muted">{common("loading")}</p>:<p className="text-muted">{t("selectMaterial")}</p>)}
  </div>;
  const hasDetail=Boolean(relationSource||archivePreview||selected||detailLoading||(selectedId&&loading));
  const displayedItems=linkedDetail&&selectedId===linkedDetail.id&&!scoped&&!items.some(item=>item.id===linkedDetail.id)?[linkedDetail,...items]:items;
  const master=<><div className="space-y-3 ccp-library-catalog-list">
    <div className="ml-toolbar">
      <div className="ml-search"><LibraryIcon name="search"/>
        <ArkInput type="search" className={field} aria-label={t("searchAria")} value={search} maxLength={120} disabled={reviewOpen} onChange={e=>{setOffset(0);setCursor(null);setSearch(e.target.value);}} placeholder={common("search")}/>
      </div>
      <Disclosure className="ml-filter" label={<span title={t("filterAria")} data-filtered={!!filter||showArchived}><LibraryIcon name="filter"/><span className="sr-only">{t("filterAria")}</span></span>}>
        <ArkSelect className={field+" sm:max-w-xs"} aria-label={t("filterAria")} value={filter} disabled={reviewOpen} onChange={e=>{setOffset(0);setCursor(null);setFilter(e.target.value as MaterialKind|"");}}>
          <option value="">{t("allTypes")}</option>{kinds.map(k=><option key={k} value={k}>{labels[k]}</option>)}
        </ArkSelect>
      <label className="flex items-center gap-2 text-sm">
        <ArkInput type="checkbox" checked={showArchived} disabled={reviewOpen} onChange={e=>{setOffset(0);setCursor(null);setShowArchived(e.target.checked);}}/>{t("includeArchived")}
      </label>
      </Disclosure>
      {!emptyCreate&&<ArkButton type="button" className="ml-add" title={t("addMaterial")} aria-label={t("addMaterial")} disabled={reviewOpen} onClick={openEditor}><span aria-hidden="true">+</span></ArkButton>}
    </div>
      <MaterialLibraryNavigation initialFolders={directory?.folders} view={libraryView} onView={changeLibraryView} refresh={libraryRefresh} onChanged={refreshLibrary} disabled={reviewOpen}/>
      <p className="sr-only">{scoped?libraryLabels("pageCount",{count:items.length}):t("showing",{shown:items.length,total})}</p>
    <div className="ml-files">
    {loading&&<p role="status">{common("loading")}</p>}
    {!loading&&listUnavailable&&<p role="alert">{t("loadError")}</p>}
    {emptyCreate?<CompactEmptyState icon="root" message={t("emptyView")} action={<Button type="button" className="coach-create" disabled={reviewOpen} onClick={openEditor}><LibraryIcon name="plus"/>{t("addMaterial")}</Button>}/>:!loading&&!listUnavailable&&!displayedItems.length&&<p role="status">{common("noResults")}</p>}
    {!loading&&!listUnavailable&&displayedItems.map(material=><div key={material.id} data-material-id={material.id} onPointerEnter={()=>warm(material)} onPointerLeave={()=>clearTimeout(warmTimer.current)} onFocus={()=>warm(material)} onBlur={()=>clearTimeout(warmTimer.current)} className="min-w-0"><RecordRow title={<span className="ml-file"><span className="ml-glyph" data-kind={material.kind} title={labels[material.kind]}><LibraryIcon name={material.kind}/></span><bdi dir="auto">{material.title}</bdi></span>} description={<span className="sr-only">{labels[material.kind]}</span>} selected={selectedId===material.id} disabled={reviewOpen||loading} onSelect={()=>choose(material)}/></div>)}
    </div>
    {scoped&&!listUnavailable&&!loading&&(cursor||nextCursor)&&<nav aria-label={t("title")} className="flex gap-3"><ArkButton type="button" className="ccp-quiet-action" disabled={reviewOpen||!cursor} onClick={()=>{setSelectedId(null);selectedRef.current=null;setCursor(null);}}>{libraryLabels("firstPage")}</ArkButton><ArkButton type="button" className="ccp-quiet-action" disabled={reviewOpen||!nextCursor} onClick={()=>{setSelectedId(null);selectedRef.current=null;setCursor(nextCursor);}}>{common("next")}</ArkButton></nav>}
    {!scoped&&!listUnavailable&&!loading&&(offset>0||nextOffset!==null)&&<nav aria-label={t("title")} className="flex gap-3"><ArkButton type="button" disabled={reviewOpen||offset===0} onClick={()=>{setSelectedId(null);setOffset(Math.max(0,offset-100));}} className="ccp-quiet-action disabled:opacity-50">{common("previous")}</ArkButton><ArkButton type="button" disabled={reviewOpen||nextOffset===null||nextOffset>100000} onClick={()=>{if(nextOffset!==null){setSelectedId(null);setOffset(nextOffset);}}} className="ccp-quiet-action disabled:opacity-50">{common("next")}</ArkButton></nav>}
  </div></>;
  return <MaterialReads.Provider value={cache}><section ref={workspace} onKeyDown={event=>{
      const target=event.target;
      if(event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||!(target instanceof HTMLElement))return;
      if(target.matches(".ccp-record-row")){
        const rows=Array.from(event.currentTarget.querySelectorAll<HTMLElement>(".ccp-master .ccp-record-row")).filter(available);
        const next=rowTarget(target,rows,event.key);
        if(next){event.preventDefault();focusElement(next);return;}
        if(event.key==="Enter"&&target.closest("[data-material-id]")){
          if(target.getAttribute("aria-pressed")==="true"&&detailOpen&&mobileDetail){
            const pane=event.currentTarget.querySelector<HTMLElement>(".ccp-inspector");
            if(focusElement(firstAvailable(pane,".ml-step:not(:disabled),.ml-flip")??firstAvailable(pane)))event.preventDefault();
          }else pendingEntry.current=target;
        }
      }
      if(event.key==="Escape"&&!reviewOpen&&!nestedEscape(target)&&target.closest(".ccp-inspector")){
        event.preventDefault();event.stopPropagation();back();
      }
    }} className="space-y-4 ccp-material-workspace" aria-label={t("aria")} data-workspace-loading={loading||undefined}>
    {linkedUnavailable&&<p role="status" className="text-sm text-muted">{t("loadFailed")}</p>}
    {error&&!formOpen&&<p role="alert" className="text-sm text-error">{error}</p>}
    {status&&<p role="status" className="text-sm text-success">{status}</p>}
    {editor}
    <MasterDetail compactToggle master={master} detail={hasDetail?detail:null} masterLabel={t("title")} detailLabel={t("materialDetails")} detailOpen={detailOpen} onDetailOpenChange={setDetailOpen} mobileDetail={mobileDetail} onBack={back} backLabel={common("back")} showDetailLabel={nav("showDetails")} hideDetailLabel={nav("hideDetails")}/>
  </section></MaterialReads.Provider>;
}
