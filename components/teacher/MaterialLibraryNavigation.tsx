"use client";
import {focusElement} from "@/components/ui/workspace-focus";
import {LibraryIcon} from "./LibraryIcon";
import {Disclosure} from "@/components/ui/disclosure";
import {ArkButton,ArkInput,ArkSelect,ArkTextarea} from "@/components/ui/ark-controls";
import {shouldSpeculate} from "@/lib/navigation-performance";
import {MaterialReads,directoryKey,folderKey,placements,membershipKey} from "@/lib/material-preview-client";
import {useContext,useEffect,useRef,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {RecordRow,ContextActions} from "@/components/ui/workspace-layout";
import {libraryCall,LibraryClientError,type LibraryView,type LibraryCollection,type Page,type Plan,type Receipt,type LibraryExportRow,type LibraryMaterialSummary} from "@/lib/material-library-client";
import {libraryPublicPlanSchema} from "@/lib/material-library-preview-contract";
import {libraryTemplateNodeSchema,libraryExportRowSchema,libraryRestructurePreviewSchema} from "@/lib/material-library-review-contract";
import {z as validator} from "zod";
import type {z} from "zod";
import "./material-library.css";

type Node=z.infer<typeof libraryTemplateNodeSchema>;
type Template={id:"topics"|"levels"|"course";version:number;title:string;nodes:Node[]};
type Candidate={collectionId:string;path:string[];reason:string};
const field="w-full min-w-0 rounded-lg border border-border bg-surface p-2 text-foreground";
const btn="ccp-library-button";
const folderIcon={rename:"pencil",move:"external_link",archive:"archived"} as const;
const pathLabel=(path:string[])=>path.join(" / ");
function useLibraryError(){
 const t=useTranslations("materialLibrary");
 return (e:unknown)=>e instanceof LibraryClientError&&["STALE_CURSOR","STALE_REVISION","STALE_PREVIEW","PREVIEW_EXPIRED"].includes(e.code)
  ?t("stale"):e instanceof LibraryClientError&&e.code==="NAME_CONFLICT"?t("conflict"):t("failed");
}
function useCollectionPage(parentId:string|null,query:string,includeArchived:boolean,refresh:number,direct:boolean,initialFolders?:Page<LibraryCollection>){
 const reads=useContext(MaterialReads);
 const cache=direct&&!query&&!includeArchived?reads:null;
 const [retry,setRetry]=useState(0);
 const queryKey=JSON.stringify([parentId,query,includeArchived,refresh,retry]);
 const [cursorState,setCursorState]=useState<{queryKey:string;value:string|null}>({queryKey,value:null});
 const cursor=cursorState.queryKey===queryKey?cursorState.value:null;
 const requestKey=JSON.stringify([queryKey,cursor]);
 const [result,setResult]=useState<{key:string;page:Page<LibraryCollection>|null;failed:boolean}|null>(()=>{
  // An older prefetched root can paint immediately, but it must never
  // satisfy a fresh read, a search, a paged request, or another folder.
  const page=cache?.peek<Page<LibraryCollection>>(folderKey(parentId))??
    (cache&&!parentId&&!cursor&&!refresh?initialFolders:undefined);
  return page?{key:requestKey,page,failed:false}:null;
 });
 useEffect(()=>{
  const abort=new AbortController();let active=true;
  const fetchPage=()=>libraryCall<Page<LibraryCollection>>("collections_list",{limit:30,includeArchived,
   ...(query.trim()?{query:query.trim()}:{parentId}),...(cursor?{cursor}:{})},cache&&!cursor?undefined:abort.signal);
  void (cache&&!cursor?cache.read(folderKey(parentId),fetchPage):fetchPage())
   .then(page=>{if(active)setResult({key:requestKey,page,failed:false});})
   .catch(()=>{if(active)setResult({key:requestKey,page:null,failed:true});});
  return ()=>{active=false;abort.abort();};
 },[cache,parentId,query,includeArchived,cursor,requestKey]);
 const current=result?.key===requestKey?result:null;
 return {
  page:current?.page??null,
  loading:current===null,
  failed:current?.failed??false,
  next:()=>setCursorState({queryKey,value:current?.page?.nextCursor??null}),
  first:()=>{setCursorState({queryKey,value:null});setRetry(n=>n+1);},
  cursor,
 };
}
function CollectionRows({initialFolders,parentId,query="",includeArchived,refresh,selected,onSelect,disabled=false,depth=0,canSelect,direct=false}:{
 initialFolders?:Page<LibraryCollection>;parentId:string|null;query?:string;includeArchived:boolean;refresh:number;selected?:string;onSelect:(c:LibraryCollection)=>void;disabled?:boolean;depth?:number;direct?:boolean;canSelect?:(c:LibraryCollection)=>boolean;
}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common");
 const {page,loading,failed,next,first,cursor}=useCollectionPage(parentId,query,includeArchived,refresh,direct,initialFolders);
 const reads=useContext(MaterialReads);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 function warmFolder(folder:LibraryCollection){
  clearTimeout(timer.current);
  if(!reads||disabled||!direct||query||includeArchived||folder.archivedAt||
     !shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection))return;
  timer.current=setTimeout(()=>{
   void reads.read(folderKey(folder.id),()=>libraryCall<Page<LibraryCollection>>("collections_list",
    {parentId:folder.id,limit:30,includeArchived:false})).catch(()=>{});
   void reads.read(directoryKey(folder.id),()=>libraryCall<Page<LibraryMaterialSummary>>("materials_list",
    {view:"collection",collectionId:folder.id,descendants:false,includeArchivedCollection:false,archive:"active",limit:30})).catch(()=>{});
  },120);
 }
 const [expanded,setExpanded]=useState<Set<string>>(new Set());
 return <div className="ccp-library-tree" data-workspace-loading={loading||undefined} role="group" aria-label={t("collections")}>
  {loading&&<p role="status">{common("loading")}</p>}
  {failed&&<><p role="alert">{t("stale")}</p><ArkButton type="button" className={btn} onClick={first}>{t("refresh")}</ArkButton></>}
  {(!direct||!!query)&&!loading&&!failed&&page?.items.length===0&&<p className="text-sm text-muted">{t("emptyCollections")}</p>}
  {page?.items.map(c=><div key={c.id} className="min-w-0" onPointerEnter={()=>warmFolder(c)} onPointerLeave={()=>clearTimeout(timer.current)}
    onFocus={()=>warmFolder(c)} onBlur={()=>clearTimeout(timer.current)}>
   <div className="ccp-library-branch">
    {!direct&&!query&&depth<11&&(c.childCount>0||includeArchived)&&<ArkButton type="button" className={btn} disabled={disabled} aria-expanded={expanded.has(c.id)}
     aria-label={t(expanded.has(c.id)?"collapse":"expand",{name:c.name})} onClick={()=>setExpanded(old=>{const n=new Set(old);if(n.has(c.id))n.delete(c.id);else n.add(c.id);return n;})}>{expanded.has(c.id)?"−":"+"}</ArkButton>}
    <RecordRow title={<span className="ccp-folder-row-title">{direct&&<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 5h7l3 3h8v12H3z"/></svg>}<bdi dir="auto">{query?pathLabel(c.path):c.name}</bdi></span>} description={c.archivedAt?t("archived"):undefined}
     meta={c.directActiveMaterialCount} selected={selected===c.id} disabled={disabled||canSelect?.(c)===false} onSelect={()=>onSelect(c)}/>
   </div>
   {expanded.has(c.id)&&!query&&<div className="ccp-library-child"><CollectionRows parentId={c.id} includeArchived={includeArchived} refresh={refresh}
    selected={selected} onSelect={onSelect} disabled={disabled} depth={depth+1} canSelect={canSelect}/></div>}
  </div>)}
  <ContextActions>{cursor&&<ArkButton type="button" className={btn} onClick={first}>{t("firstPage")}</ArkButton>}
   {page?.nextCursor&&<ArkButton type="button" className={btn} onClick={next}>{common("next")}</ArkButton>}</ContextActions>
 </div>;
}
export function MaterialCollectionPicker({value,onPick,refresh,allowRoot=false,exclude,disabled=false,includeArchived=false,canSelect,emptyLabel}:{
 value:LibraryCollection|null;onPick:(c:LibraryCollection|null)=>void;refresh:number;allowRoot?:boolean;exclude?:string;disabled?:boolean;includeArchived?:boolean;canSelect?:(c:LibraryCollection)=>boolean;emptyLabel?:string;
}){
 const t=useTranslations("materialLibrary");
 const [query,setQuery]=useState(""),[open,setOpen]=useState(false);
 return <div className="space-y-2 min-w-0">
  <ArkButton type="button" className={btn} disabled={disabled} aria-expanded={open} onClick={()=>setOpen(!open)}>
   <bdi dir="auto">{value?pathLabel(value.path):emptyLabel??(allowRoot?t("root"):t("chooseCollection"))}</bdi></ArkButton>
  {open&&<div className="ccp-library-picker">
   {allowRoot&&<ArkButton type="button" className={btn} onClick={()=>{onPick(null);setOpen(false);}}>{t("root")}</ArkButton>}
   <ArkInput className={field} aria-label={t("searchCollections")} value={query} maxLength={160} onChange={e=>setQuery(e.target.value)}/>
   <CollectionRows parentId={null} query={query} includeArchived={includeArchived} refresh={refresh} selected={value?.id} canSelect={c=>c.id!==exclude&&canSelect?.(c)!==false} onSelect={c=>{
    if(c.id!==exclude&&canSelect?.(c)!==false){onPick(c);setOpen(false);}
   }}/>
  </div>}
 </div>;
}
function Review({plan,onApply,onCancel,busy}:{plan:Plan;onApply:()=>void;onCancel:()=>void;busy:boolean}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common");
 return <section className="ccp-library-review" aria-label={t("review")} tabIndex={-1}>
  <h3 className="font-semibold">{t("review")}</h3>
  {plan.committable?<><p>{t("impact",{collections:plan.affectedCollections,memberships:plan.affectedMemberships})}</p>
   <p className="text-sm text-muted">{t("noContentChange")}</p>
   <ol className="space-y-2">{plan.previewChanges.map((c,i)=><li key={i} className="text-sm">
    <strong>{t(`change.${c.type}` as const)}</strong>{" "}
    {"previousPath" in c&&<bdi dir="auto">{pathLabel(c.previousPath)}</bdi>}
    {"previousPath" in c&&"resultingPath" in c&&" → "}
    {"resultingPath" in c&&<bdi dir="auto">{pathLabel(c.resultingPath)}</bdi>}
   </li>)}</ol>{plan.moreChanges&&<p>{t("moreChanges")}</p>}</>:
   <div role="alert"><p>{t("conflict")}</p>{plan.conflicts.map((c,i)=><p key={i}><bdi dir="auto">{pathLabel(c.path)}</bdi></p>)}</div>}
  <ContextActions><ArkButton type="button" className={btn} disabled={!plan.committable||busy} onClick={onApply}>{t("apply")}</ArkButton>
   <ArkButton type="button" className={btn} disabled={busy} onClick={onCancel}>{common("cancel")}</ArkButton></ContextActions>
 </section>;
}
function MaterialPicker({value,onPick,refresh}:{value:string;onPick:(id:string)=>void;refresh:number}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common");
 const [query,setQuery]=useState(""),[cursor,setCursor]=useState<string|null>(null),[open,setOpen]=useState(false),[label,setLabel]=useState("");
 const requestKey=JSON.stringify([open,query,cursor,refresh]);
 const [result,setResult]=useState<{key:string;page:Page<LibraryMaterialSummary>|null;failed:boolean}|null>(null);
 useEffect(()=>{if(!open)return;let active=true;const controller=new AbortController();
  void libraryCall<Page<LibraryMaterialSummary>>("materials_list",{view:"all",archive:"active",limit:20,...(query.trim()?{query:query.trim()}:{}),...(cursor?{cursor}:{})},controller.signal)
   .then(x=>{if(active)setResult({key:requestKey,page:x,failed:false});})
   .catch(()=>{if(active)setResult({key:requestKey,page:null,failed:true});});
  return()=>{active=false;controller.abort();};
 },[open,query,cursor,requestKey]);
 const current=result?.key===requestKey?result:null;
 const page=current?.page??null,failed=current?.failed??false;
 return <div className="space-y-1"><ArkButton type="button" className={btn} aria-expanded={open} onClick={()=>setOpen(!open)}><bdi>{value?(label||value):t("chooseMaterial")}</bdi></ArkButton>
  {open&&<div className="ccp-library-picker"><ArkInput className={field} aria-label={t("searchMaterials")} value={query} onChange={e=>{setQuery(e.target.value);setCursor(null);}}/>
   {failed?<p role="alert">{t("stale")}</p>:!page?<p role="status">{common("loading")}</p>:page.items.map(m=><RecordRow key={m.id} title={<bdi>{m.title}</bdi>} selected={value===m.id} onSelect={()=>{onPick(m.id);setLabel(m.title);setOpen(false);}}/>)}
   {cursor&&<ArkButton type="button" className={btn} onClick={()=>setCursor(null)}>{t("firstPage")}</ArkButton>}
   {page?.nextCursor&&<ArkButton type="button" className={btn} onClick={()=>setCursor(page.nextCursor)}>{common("next")}</ArkButton>}
  </div>}</div>;
}
function BulkComposer({refresh,disabled,onAppend}:{refresh:number;disabled:boolean;onAppend:(value:Record<string,unknown>)=>void}){
 const t=useTranslations("materialLibrary");
 const [kind,setKind]=useState<"create"|"rename"|"move"|"add"|"remove">("create"),[source,setSource]=useState<LibraryCollection|null>(null),[parent,setParent]=useState<LibraryCollection|null>(null);
 const [before,setBefore]=useState<LibraryCollection|null>(null),[name,setName]=useState(""),[description,setDescription]=useState(""),[material,setMaterial]=useState("");
 function append(){
  const base={type:kind};
  if(kind==="create")onAppend({...base,localId:crypto.randomUUID(),parentId:parent?.id??null,name,description});
  else if(kind==="rename"&&source)onAppend({...base,id:source.id,name,description});
  else if(kind==="move"&&source)onAppend({...base,id:source.id,parentId:parent?.id??null,beforeId:before?.id??null});
  else if(source&&material)onAppend({...base,collectionId:source.id,materialId:material});
 }
 const allowed=kind==="create"?!!name.trim():kind==="rename"?!!source&&!!name.trim():kind==="move"?!!source:!!source&&!!material;
 return <fieldset className="ccp-library-review" disabled={disabled}><legend>{t("composeBulk")}</legend>
  <label>{t("operation")}<ArkSelect className={field} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setSource(null);setParent(null);setBefore(null);setName("");setDescription("");setMaterial("");}}>
   {(["create","rename","move","add","remove"] as const).map(k=><option key={k} value={k}>{t(`change.${k}` as const)}</option>)}</ArkSelect></label>
  {kind!=="create"&&<MaterialCollectionPicker value={source} onPick={c=>{setSource(c);if(kind==="rename"&&c){setName(c.name);setDescription(c.description);}}} refresh={refresh}/>}
  {(kind==="create"||kind==="rename")&&<><label>{t("name")}<ArkInput className={field} value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
   <label>{t("description")}<ArkTextarea className={field} value={description} maxLength={500} onChange={e=>setDescription(e.target.value)}/></label></>}
  {(kind==="create"||kind==="move")&&<><p>{t("destination")}</p><MaterialCollectionPicker value={parent} onPick={c=>{setParent(c);setBefore(null);}} refresh={refresh} allowRoot exclude={source?.id}/></>}
  {kind==="move"&&<><p>{t("before")}</p><MaterialCollectionPicker value={before} onPick={setBefore} refresh={refresh} allowRoot emptyLabel={t("appendLast")} exclude={source?.id} canSelect={c=>c.parentId===(parent?.id??null)}/></>}
  {(kind==="add"||kind==="remove")&&<MaterialPicker value={material} onPick={setMaterial} refresh={refresh}/>}
  <ArkButton type="button" className={btn} disabled={!allowed} onClick={append}>{t("appendChange")}</ArkButton>
 </fieldset>;
}
type Editor="create"|"rename"|"move"|"archive"|"restore"|"templates"|"bulk"|"import"|"export";
export function MaterialLibraryNavigation({initialFolders,view,onView,refresh,onChanged,disabled=false}:{
 initialFolders?:Page<LibraryCollection>;
 view:LibraryView;onView:(v:LibraryView)=>void;refresh:number;onChanged:()=>void;disabled?:boolean;
}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common"),locale=useLocale(),errorText=useLibraryError();
 const more=useTranslations("workspaceViews");
 const [query,setQuery]=useState(""),[archived,setArchived]=useState(false);
 const [editor,setEditor]=useState<Editor|null>(null),[name,setName]=useState(""),[description,setDescription]=useState("");
 const [parent,setParent]=useState<LibraryCollection|null>(null),[before,setBefore]=useState<LibraryCollection|null>(null);
 const [templates,setTemplates]=useState<Template[]>([]),[template,setTemplate]=useState<Template|null>(null);
 const [nodes,setNodes]=useState<Node[]>([]),[json,setJson]=useState(""),[mappings,setMappings]=useState("[]"),[collectionMappings,setCollectionMappings]=useState("[]");
 const [renames,setRenames]=useState("[]"),[renameTarget,setRenameTarget]=useState<LibraryCollection|null>(null),[renameValue,setRenameValue]=useState(""),[plan,setPlan]=useState<Plan|null>(null),[commitName,setCommitName]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const requestId=useRef<string|null>(null);
 const [editRevision,setEditRevision]=useState<number|null>(null);
 const [parentRequired,setParentRequired]=useState(false);
 const [importRows,setImportRows]=useState<LibraryExportRow[]>([]),[importOffset,setImportOffset]=useState(0);
 const [importCollectionMap,setImportCollectionMap]=useState<Record<string,string>>({}),[importMaterialMap,setImportMaterialMap]=useState<Record<string,string>>({});
 const [lastImportMappings,setLastImportMappings]=useState<{sourceId:string;targetId:string}[]>([]);
 const [importDone,setImportDone]=useState(0);
 const current=view.collection??null;
 const active=current&&!current.archivedAt;
 const latest=async()=> (await libraryCall<Page<LibraryCollection>>("collections_list",{limit:1})).libraryRevision;
 function clearReview(){setPlan(null);requestId.current=null;}
 function begin(mode:Editor){setEditor(mode);setName(mode==="rename"||mode==="restore"?current?.name??"":"");
  setDescription(mode==="rename"?current?.description??"":"");setParent(mode==="move"||mode==="restore"?null:active?current:null);
  setBefore(null);setRenames("[]");setRenameTarget(null);setRenameValue("");setJson(mode==="bulk"?"[]":"");setMappings("[]");setCollectionMappings("[]");setTemplate(null);setNodes([]);
  clearReview();setError("");setNotice("");setEditRevision(null);setParentRequired(false);setBusy(true);
  if(mode==="import"){setImportRows([]);setImportOffset(0);setImportDone(0);setImportCollectionMap({});setImportMaterialMap({});setLastImportMappings([]);}
  void (async()=>{
   const revision=await latest();
   if(current&&["create","rename","move","archive","restore","templates"].includes(mode)){
    const check=await libraryCall<{collection:LibraryCollection;libraryRevision:number}>("collection_get",{id:current.id});
    if(check.libraryRevision!==revision||check.collection.revision!==current.revision||JSON.stringify(check.collection.path)!==JSON.stringify(current.path))
     throw new LibraryClientError("STALE_REVISION");
   }
   if((mode==="restore"||mode==="move")&&current?.parentId){
    const result=await libraryCall<{collection:LibraryCollection;libraryRevision:number}>("collection_get",{id:current.parentId});
    if(result.libraryRevision!==revision)throw new LibraryClientError("STALE_REVISION");
    if(!result.collection.archivedAt)setParent(result.collection);
    else if(mode==="restore"){setParentRequired(true);setError(t("archivedParent"));}
   }
   setEditRevision(revision);
  })().catch(e=>setError(errorText(e))).finally(()=>setBusy(false));
  if(mode==="templates")void libraryCall<{templates:Template[]}>("templates_list",{locale:["en","he","ru"].includes(locale)?locale:"en"})
   .then(x=>setTemplates(x.templates)).catch(e=>setError(errorText(e)));
 }
 async function perform(action:()=>Promise<void>){setBusy(true);setError("");try{await action();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 function changed(receipt:Receipt){setNotice(t("saved"));clearReview();onChanged();
  if(receipt.operation==="import"){
   const mapped=receipt.collectionMappings??[];setLastImportMappings(old=>[...new Map([...old,...mapped].map(m=>[m.sourceId,m])).values()]);
   if(importRows.length)setImportDone(Math.min(importOffset+100,importRows.length));
   setImportCollectionMap(old=>({...old,...Object.fromEntries(mapped.map(m=>[m.sourceId,m.targetId]))}));
   if(importRows.length&&importOffset+100<importRows.length){setImportOffset(importOffset+100);setEditRevision(receipt.libraryRevision);return receipt;}
  }
  setEditor(null);
  if(current){void libraryCall<{collection:LibraryCollection}>("collection_get",{id:current.id}).then(r=>{
   if(r.collection.archivedAt&&!archived)onView({view:"root"});else onView({...view,collection:r.collection});
  }).catch(()=>onView({view:"root"}));}
  return receipt;
 }
 async function preview(suffix:string,input:Record<string,unknown>,commit:string){
  const reviewed=libraryPublicPlanSchema.parse(await libraryCall(suffix,input));
  setPlan(reviewed);setCommitName(commit);requestId.current=crypto.randomUUID();
 }
 const currentChunk=importRows.slice(importOffset,importOffset+100);
 const newSourceIds=new Set(currentChunk.flatMap(row=>row.type==="collection"?[row.sourceId]:[]));
 const collectionNeeds=[...new Set(currentChunk.flatMap(row=>row.type==="collection"?
   [...(row.parentSourceId?[row.parentSourceId]:[]),...(importCollectionMap[row.sourceId]?[row.sourceId]:[])]:[row.collectionSourceId]))]
   .filter(id=>!newSourceIds.has(id)||!!importCollectionMap[id]);
 const materialNeeds=[...new Set(currentChunk.flatMap(row=>row.type==="membership"?[row.materialSourceId]:[]))];
 async function loadImportFile(file:File){
  await perform(async()=>{
   if(file.size>32*1024*1024)throw new LibraryClientError("LIMIT_EXCEEDED");
   const parsed=validator.object({format:validator.literal("library-v1"),rows:validator.array(libraryExportRowSchema).min(1).max(102000)}).strict().safeParse(JSON.parse(await file.text()));
   if(!parsed.success||parsed.data.rows.some(r=>r.type==="collection"&&r.archivedAt!==null))throw new LibraryClientError("INVALID_INPUT");
   setImportRows(parsed.data.rows);setImportOffset(0);setImportCollectionMap({});setImportMaterialMap({});setLastImportMappings([]);clearReview();
  });
 }
 async function submit(){
  await perform(async()=>{
   if(editRevision===null)throw new LibraryClientError("STALE_REVISION");
   const rev=editRevision,base={expectedLibraryRevision:rev};
   if(editor==="create"||editor==="rename"){
    const input=editor==="create"?{...base,parentId:parent?.id??null,name,description,beforeId:null}:{...base,id:current!.id,name,description};
    const rid=requestId.current??crypto.randomUUID();requestId.current=rid;
    changed(await libraryCall<Receipt>(editor==="create"?"collection_create":"collection_rename",{...input,requestId:rid}));
   }else if(editor==="move")await preview("collection_move_preview",{...base,id:current!.id,parentId:parent?.id??null,beforeId:before?.id??null},"collection_move_commit");
   else if(editor==="archive")await preview("collection_archive_preview",{...base,id:current!.id},"collection_archive_commit");
   else if(editor==="restore")await preview("collection_restore_preview",{...base,id:current!.id,rootName:name,rootParentId:parent?.id??null,descendantRenames:JSON.parse(renames)},"collection_restore_commit");
   else if(editor==="templates"&&template)await preview("template_preview",{...base,templateId:template.id,version:template.version,locale:["en","he","ru"].includes(locale)?locale:"en",parentId:parent?.id??null,nodes},"template_apply");
   else if(editor==="bulk")await preview("restructure_preview",{...base,changes:JSON.parse(json)},"restructure_commit");
   else if(editor==="import"){
    if(importRows.length){
     const map=(ids:string[],values:Record<string,string>)=>ids.map(sourceId=>{
      const targetId=values[sourceId];if(!targetId)throw new LibraryClientError("INVALID_INPUT");return {sourceId,targetId};
     });
     await preview("import_preview",{...base,format:"library-v1",rows:currentChunk,materialMappings:map(materialNeeds,importMaterialMap),
      collectionMappings:map(collectionNeeds,importCollectionMap)},"import_commit");
    }else await preview("import_preview",{...base,format:"library-v1",rows:JSON.parse(json),materialMappings:JSON.parse(mappings),collectionMappings:JSON.parse(collectionMappings)},"import_commit");
   }
   else if(editor==="export"){
    let cursor:string|null=null;let snapshot:string|undefined;const rows:LibraryExportRow[]=[];
    do{
     const result:Page<LibraryExportRow>&{snapshotDigest:string}=await libraryCall("export_page",{format:"library-v1",confirmed:true,limit:100,...(cursor?{cursor}:{})});
     if(snapshot&&snapshot!==result.snapshotDigest)throw new LibraryClientError("STALE_CURSOR");
     snapshot=result.snapshotDigest;rows.push(...result.items);cursor=result.nextCursor;
     if(rows.length>102000)throw new LibraryClientError("LIMIT_EXCEEDED");
    }while(cursor);
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:"library-v1",rows},null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="chesscoachpal-library-v1.json";a.click();URL.revokeObjectURL(url);
    setNotice(t("exported"));setEditor(null);
   }
  });
 }
 const locked=disabled||busy||editor!==null;
 const folderBack=useRef<HTMLButtonElement>(null);
 const rootView=useRef<HTMLButtonElement>(null);
 const pick=(c:LibraryCollection)=>{
  onView({view:"collection",collection:c,descendants:false});
  requestAnimationFrame(()=>focusElement(folderBack.current));
 };
 async function goParent(){if(!current?.parentId){onView({view:"root"});requestAnimationFrame(()=>focusElement(rootView.current));return;}await perform(async()=>{const result=await libraryCall<{collection:LibraryCollection}>("collection_get",{id:current.parentId});pick(result.collection);});}
 const folderMode=view.view==="root"||view.view==="collection";
 return <section className="ccp-library-nav" aria-label={t("collections")}>
  <nav className="ccp-library-virtual" aria-label={t("views")}>
   {(["root","all","uncategorized","archived"] as const).map(v=><ArkButton type="button" key={v} ref={v==="root"?rootView:undefined} className={btn} title={t(v)} aria-label={t(v)}
    aria-pressed={v==="archived"?view.archive==="archived":view.view===v&&view.archive!=="archived"} disabled={locked}
    onClick={()=>{setQuery("");onView(v==="archived"?{view:"all",archive:"archived"}:{view:v})}}><LibraryIcon name={v}/></ArkButton>)}
  </nav>
  {current&&<nav className="ccp-library-breadcrumb" aria-label={t("path")}>
   <ArkButton type="button" ref={folderBack} className="ccp-library-up" aria-label={common("back")} title={common("back")} disabled={locked||view.view==="root"} onClick={()=>void goParent()}><svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg></ArkButton>
   <ArkButton type="button" className={btn} disabled={locked||view.view==="root"} onClick={()=>{setQuery("");onView({view:"root"})}}>{t("root")}</ArkButton>
   {current?.path.map((n,i)=><ArkButton type="button" className={btn} key={i} disabled={locked||i===current.path.length-1} onClick={()=>void perform(async()=>{
    const result=await libraryCall<{matches:LibraryCollection[];resolution:string}>("collection_resolve",{ref:{path:current.path.slice(0,i+1)},includeArchived:archived});
    if(result.resolution!=="unique")throw new LibraryClientError("NOT_FOUND");setQuery("");pick(result.matches[0]);
   })}><bdi dir="auto">{n}</bdi></ArkButton>)}
  </nav>}
  {folderMode&&<CollectionRows initialFolders={initialFolders} direct parentId={current?.id??null} includeArchived={archived} refresh={refresh} onSelect={c=>{setQuery("");pick(c)}} disabled={locked}/>}
  <ContextActions>
   <ArkButton type="button" className={btn} disabled={locked} title={t("create")} aria-label={t("create")} onClick={()=>begin("create")}><LibraryIcon name="addFolder"/></ArkButton>
   {active&&<>{(["rename","move","archive"] as const).map(m=><ArkButton type="button" className={btn} key={m} disabled={locked} title={t(m)} aria-label={t(m)} onClick={()=>begin(m)}><LibraryIcon name={folderIcon[m]}/></ArkButton>)}</>}
   {current?.archivedAt&&<ArkButton type="button" className={btn} disabled={locked} onClick={()=>begin("restore")}>{t("restore")}</ArkButton>}
  </ContextActions>
  <Disclosure className="ml-tools" label={<span title={more("collectionTools")}><LibraryIcon name="more"/><span className="sr-only">{more("collectionTools")}</span></span>}>
   <label className="block text-sm">{t("searchCollections")}<ArkInput className={field} value={query} maxLength={160} disabled={locked} onChange={e=>setQuery(e.target.value)}/></label>
   <label className="flex gap-2 items-center text-sm"><ArkInput type="checkbox" checked={archived} disabled={locked} onChange={e=>setArchived(e.target.checked)}/>{t("showArchivedCollections")}</label>
   {query.trim()&&<CollectionRows direct parentId={null} query={query} includeArchived={archived} refresh={refresh} onSelect={c=>{setQuery("");pick(c)}} disabled={locked}/>}
   <ContextActions>
   {(["templates","bulk","import","export"] as const).map(m=><ArkButton type="button" className={btn} key={m} disabled={locked} onClick={()=>begin(m)}>{t(m)}</ArkButton>)}
   </ContextActions>
  </Disclosure>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {error&&!editor&&<ArkButton type="button" className={btn} onClick={()=>{onChanged();if(current)void libraryCall<{collection:LibraryCollection}>("collection_get",{id:current.id}).then(x=>onView({...view,collection:x.collection})).catch(()=>onView({view:"all"}));setError("");}}>{t("refresh")}</ArkButton>}
  {importRows.length>0&&importDone>0&&<p role="status">{t("importProgress",{done:importDone,total:importRows.length})}</p>}
  {lastImportMappings.length>0&&<Disclosure  label={<>{t("importMappingsReceipt")}</>}><pre dir="ltr" className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(lastImportMappings,null,2)}</pre></Disclosure>}
  {editor&&<section className="ccp-library-review" aria-label={t(editor)}>
   <h3 className="font-semibold">{t(editor)}</h3>
   {!plan&&<>
    {(editor==="create"||editor==="rename"||editor==="restore")&&<label className="block">{t("name")}<ArkInput className={field} value={name} maxLength={80} disabled={busy} onChange={e=>{setName(e.target.value);requestId.current=null;}}/></label>}
    {(editor==="create"||editor==="rename")&&<label className="block">{t("description")}<ArkTextarea className={field} value={description} maxLength={500} disabled={busy} onChange={e=>{setDescription(e.target.value);requestId.current=null;}}/></label>}
    {(["create","move","restore","templates"] as Editor[]).includes(editor)&&<><p>{t("destination")}</p><MaterialCollectionPicker value={parent} onPick={c=>{setParent(c);setBefore(null);setParentRequired(false);requestId.current=null;}} allowRoot refresh={refresh} exclude={editor==="move"||editor==="restore"?current?.id:undefined} disabled={busy}/></>}
    {editor==="move"&&<><p>{t("before")}</p><MaterialCollectionPicker value={before} onPick={setBefore} allowRoot emptyLabel={t("appendLast")} refresh={refresh} exclude={current?.id} canSelect={c=>c.parentId===(parent?.id??null)} disabled={busy}/></>}
    {editor==="restore"&&current&&<section className="ccp-library-review">
     <h4 className="font-semibold">{t("renameDescendants")}</h4>
     <p className="text-sm text-muted">{t("renameDescendantsHint")}</p>
     <MaterialCollectionPicker value={renameTarget} onPick={c=>{setRenameTarget(c);setRenameValue(c?.name??"");}} refresh={refresh}
      includeArchived exclude={current.id} disabled={busy} canSelect={c=>!!c.archivedAt&&c.path.length>current.path.length&&current.path.every((n,i)=>c.path[i]===n)}/>
     <label>{t("name")}<ArkInput className={field} value={renameValue} maxLength={80} disabled={busy||!renameTarget} onChange={e=>setRenameValue(e.target.value)}/></label>
     <ArkButton type="button" className={btn} disabled={busy||!renameTarget||!renameValue.trim()} onClick={()=>{
      try{const old=validator.array(validator.object({id:validator.string().uuid(),name:validator.string()})).max(100).parse(JSON.parse(renames));
       const next=[...old.filter(r=>r.id!==renameTarget!.id),{id:renameTarget!.id,name:renameValue}];
       if(next.length>100)throw new LibraryClientError("LIMIT_EXCEEDED");
       setRenames(JSON.stringify(next,null,2));setRenameTarget(null);setRenameValue("");
      }catch(e){setError(errorText(e));}
     }}>{t("appendRename")}</ArkButton>
     <Disclosure  label={<>{t("descendantRenames")}</>}><ArkTextarea aria-label={t("descendantRenames")} className={field+" font-mono"} dir="ltr" value={renames} onChange={e=>setRenames(e.target.value)}/></Disclosure>
    </section>}
    {editor==="templates"&&<><p className="text-sm text-muted">{t("templateHint")}</p><ContextActions>{templates.map(x=><ArkButton key={x.id} type="button" className={btn} aria-pressed={template?.id===x.id} onClick={()=>{setTemplate(x);setNodes(x.nodes.map(n=>({...n})));}}>{x.title}</ArkButton>)}</ContextActions>
     {nodes.map(n=><div key={n.key} className="ccp-library-template-row"><label className="min-w-0 flex-1">{n.parentKey&&<bdi>{nodes.find(p=>p.key===n.parentKey)?.name}{" / "}</bdi>}{t("name")}<ArkInput className={field} value={n.name} maxLength={80} onChange={e=>setNodes(old=>old.map(x=>x.key===n.key?{...x,name:e.target.value}:x))}/></label>
      <ArkButton type="button" className={btn} onClick={()=>setNodes(old=>{const remove=new Set([n.key]);let again=true;while(again){again=false;for(const x of old)if(x.parentKey&&remove.has(x.parentKey)&&!remove.has(x.key)){remove.add(x.key);again=true;}}return old.filter(x=>!remove.has(x.key));})}>{t("omit")}</ArkButton></div>)}</>}
    {editor==="bulk"&&<BulkComposer refresh={refresh} disabled={busy} onAppend={change=>{try{const old=JSON.parse(json);const next=libraryRestructurePreviewSchema.parse({expectedLibraryRevision:editRevision??0,changes:[...old,change]}).changes;setJson(JSON.stringify(next,null,2));setError("");}catch(e){setError(errorText(e));}}}/>}
    {editor==="import"&&<><label className="block">{t("importFile")}<ArkInput type="file" accept="application/json,.json" disabled={busy} className={field} onChange={e=>{const file=e.target.files?.[0];if(file)void loadImportFile(file);}}/></label>
     {importRows.length>0&&<><p>{t("importProgress",{done:importOffset,total:importRows.length})}</p>
      <p className="text-sm">{t("importExplicitMappings")}</p>
      {collectionNeeds.map(id=><div key={id} className="space-y-1"><p className="text-sm">{t("collectionMapping")} <bdi dir="ltr">{id}</bdi></p><ArkInput aria-label={t("collectionMapping")+" "+id} className={field} dir="ltr" value={importCollectionMap[id]??""} onChange={e=>setImportCollectionMap(old=>({...old,[id]:e.target.value}))}/><MaterialCollectionPicker value={null} onPick={c=>{if(c)setImportCollectionMap(old=>({...old,[id]:c.id}));}} refresh={refresh} disabled={busy}/></div>)}
      {materialNeeds.map(id=><div key={id} className="space-y-1"><p className="text-sm">{t("materialMapping")} <bdi dir="ltr">{id}</bdi></p><MaterialPicker refresh={refresh} value={importMaterialMap[id]??""} onPick={targetId=>setImportMaterialMap(old=>({...old,[id]:targetId}))}/></div>)}
      <p className="text-sm text-muted">{t("chunkHint",{count:currentChunk.length})}</p></>}</>}
    {(editor==="bulk"||(editor==="import"&&!importRows.length))&&<><p className="text-sm">{t(editor==="bulk"?"bulkHint":"importHint")}</p>
     <label className="block">{t("rows")}<ArkTextarea className={field+" font-mono"} dir="ltr" rows={5} value={json} onChange={e=>setJson(e.target.value)}/></label></>}
    {editor==="import"&&!importRows.length&&<><label className="block">{t("materialMappings")}<ArkTextarea className={field+" font-mono"} dir="ltr" value={mappings} onChange={e=>setMappings(e.target.value)}/></label>
     <label className="block">{t("collectionMappings")}<ArkTextarea className={field+" font-mono"} dir="ltr" value={collectionMappings} onChange={e=>setCollectionMappings(e.target.value)}/></label></>}
    {editor==="export"&&<p>{t("exportHint")}</p>}
    <ContextActions><ArkButton type="button" className={btn} disabled={busy||editRevision===null||parentRequired||(["create","rename","restore"].includes(editor)&&!name.trim())||(editor==="templates"&&!nodes.length)} onClick={()=>void submit()}>
     {t(editor==="create"||editor==="rename"?"save":editor==="export"?"export":"preview")}</ArkButton>
     <ArkButton type="button" className={btn} disabled={busy} onClick={()=>{setEditor(null);clearReview();}}>{common("cancel")}</ArkButton></ContextActions>
   </>}
   {plan&&<Review plan={plan} busy={busy} onCancel={clearReview} onApply={()=>void perform(async()=>{
    if(!plan.committable||!requestId.current)return;
    changed(await libraryCall<Receipt>(commitName,{previewToken:plan.token,expectedLibraryRevision:plan.libraryRevision,requestId:requestId.current,confirmed:true}));
   })}/>}
  </section>}
 </section>;
}
export function MaterialLibraryPlacements({materialId,archived,refresh,onChanged,disabled=false}:{
 materialId:string;archived:boolean;refresh:number;onChanged:()=>void;disabled?:boolean;
}){
 const t=useTranslations("materialLibrary"),errorText=useLibraryError(),common=useTranslations("common");
 const cache=useContext(MaterialReads);
 const [page,setPage]=useState<Page<LibraryCollection>|null>(()=>cache?.peek<Page<LibraryCollection>>(membershipKey(materialId))??null),[target,setTarget]=useState<LibraryCollection|null>(null);
 const [suggestions,setSuggestions]=useState<Candidate[]|null>(null),[pending,setPending]=useState<LibraryCollection|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[cursor,setCursor]=useState<string|null>(null);
 const previousRefresh=useRef(refresh);
 const request=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{setTarget(null);setSuggestions(null);setPending(null);setCursor(null);request.current=null;},[materialId]);
 useEffect(()=>{let active=true;const abort=new AbortController();setPage(!cursor?cache?.peek<Page<LibraryCollection>>(membershipKey(materialId))??null:null);setError("");
  if(previousRefresh.current!==refresh){previousRefresh.current=refresh;if(cursor){setCursor(null);return ()=>abort.abort();}}
  void (cache&&!cursor?placements(cache,materialId):libraryCall<Page<LibraryCollection>>("memberships_list",{materialId,includeArchived:true,limit:30,...(cursor?{cursor}:{})},abort.signal))
   .then(x=>{if(active)setPage(x);}).catch(()=>{if(active)setError(t("stale"));});
  return()=>{active=false;abort.abort();};
 },[cache,materialId,refresh,cursor,t]);
 async function mutate(collectionId:string,remove:boolean){
  if(!page)return;setBusy(true);setError("");
  const key=JSON.stringify([materialId,collectionId,remove,page.libraryRevision]);
  if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
  try{
   await libraryCall(remove?"membership_remove":"membership_add",{requestId:request.current.id,
    expectedLibraryRevision:page.libraryRevision,materialId,collectionId,...(remove?{confirmed:true}:{})});
   request.current=null;setTarget(null);setSuggestions(null);setPending(null);setCursor(null);onChanged();
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 const locked=busy||disabled||!page;
 return <section className="ccp-record-section ml-placements" aria-label={t("placements")}>
  {error&&<><p role="alert">{error}</p><ArkButton type="button" className={btn} onClick={()=>{setCursor(null);onChanged();}}>{t("firstPage")}</ArkButton></>}
  {!page&&!error&&<p role="status">{common("loading")}</p>}
  {archived&&page?.items.length===0&&<p>{t("uncategorized")}</p>}
  {page&&page.items.length>0&&page.items.every(c=>!!c.archivedAt)&&<p className="text-sm text-muted">{t("noActivePlacements")}</p>}
  {page?.items.map(c=><div className="ccp-library-branch" key={c.id}><bdi className="min-w-0 break-words" dir="auto">{pathLabel(c.path)}{c.archivedAt?" · "+t("archived"):""}</bdi>
   {!c.archivedAt&&<ArkButton type="button" className={btn} disabled={locked} onClick={()=>setPending(c)}>{t("removePlacement")}</ArkButton>}</div>)}
  {pending&&<div className="ccp-library-review"><p>{t("removeConfirm",{name:pathLabel(pending.path)})}</p><ContextActions>
   <ArkButton className={btn} type="button" disabled={locked} onClick={()=>void mutate(pending.id,true)}>{t("apply")}</ArkButton>
   <ArkButton className={btn} type="button" disabled={busy} onClick={()=>setPending(null)}>{common("cancel")}</ArkButton></ContextActions></div>}
  {page?.nextCursor&&<ArkButton className={btn} type="button" disabled={busy} onClick={()=>setCursor(page.nextCursor)}>{common("next")}</ArkButton>}
  {cursor&&<ArkButton className={btn} type="button" onClick={()=>setCursor(null)}>{t("firstPage")}</ArkButton>}
  {!archived&&<Disclosure inlineRecord className="ml-data" label={<span title={t("addPlacement")}><LibraryIcon name="addFolder"/>{t("folders")}</span>}><MaterialCollectionPicker value={target} onPick={setTarget} refresh={refresh} disabled={locked}/>
   <ContextActions><ArkButton type="button" className={btn} disabled={locked||!target} onClick={()=>target&&void mutate(target.id,false)}>{t("addPlacement")}</ArkButton>
    <ArkButton type="button" className={btn} disabled={locked} onClick={()=>{setBusy(true);setError("");void libraryCall<{items:{candidates:Candidate[]}[]}>("classification_suggest",{materialIds:[materialId]})
     .then(x=>setSuggestions(x.items[0].candidates)).catch(e=>setError(errorText(e))).finally(()=>setBusy(false));}}>{t("suggest")}</ArkButton></ContextActions>
   {suggestions&&<div><p>{t("suggestHint")}</p>{suggestions.map(c=><div key={c.collectionId} className="ccp-library-branch"><div><bdi dir="auto">{pathLabel(c.path)}</bdi><p className="text-sm text-muted">{t(c.reason==="Collection name matches the material title."?"titleMatch":"kindMatch")}</p></div>
    <ArkButton type="button" className={btn} disabled={locked} onClick={()=>void mutate(c.collectionId,false)}>{t("addPlacement")}</ArkButton></div>)}
    {!suggestions.length&&<p>{t("noSuggestions")}</p>}</div>}</Disclosure>}
 </section>;
}
