"use client";
import {useEffect,useRef,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import {RecordRow,RecordSection,ContextActions} from "@/components/ui/workspace-layout";
import {libraryCall,LibraryClientError,type LibraryView,type LibraryCollection,type Page,type Plan,type Receipt,type LibraryExportRow} from "@/lib/material-library-client";
import {libraryPublicPlanSchema} from "@/lib/material-library-preview-contract";
import {libraryTemplateNodeSchema} from "@/lib/material-library-review-contract";
import type {z} from "zod";
import "./material-library.css";

type Node=z.infer<typeof libraryTemplateNodeSchema>;
type Template={id:"topics"|"levels"|"course";version:number;title:string;nodes:Node[]};
type Candidate={collectionId:string;path:string[];reason:string};
const field="w-full min-w-0 rounded-lg border border-border bg-surface p-2 text-foreground";
const btn="ccp-library-button";
const pathLabel=(path:string[])=>path.join(" / ");
function useLibraryError(){
 const t=useTranslations("materialLibrary");
 return (e:unknown)=>e instanceof LibraryClientError&&["STALE_CURSOR","STALE_REVISION","STALE_PREVIEW","PREVIEW_EXPIRED"].includes(e.code)
  ?t("stale"):e instanceof LibraryClientError&&e.code==="NAME_CONFLICT"?t("conflict"):t("failed");
}
function useCollectionPage(parentId:string|null,query:string,includeArchived:boolean,refresh:number){
 const [page,setPage]=useState<Page<LibraryCollection>|null>(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 const [cursor,setCursor]=useState<string|null>(null);
 const queryKey=JSON.stringify([parentId,query,includeArchived,refresh]);
 const previous=useRef(queryKey);
 useEffect(()=>{
  const abort=new AbortController();let active=true;
  const changed=previous.current!==queryKey;previous.current=queryKey;
  if(changed&&cursor!==null){setCursor(null);setPage(null);return ()=>abort.abort();}
  setLoading(true);setFailed(false);setPage(null);
  void libraryCall<Page<LibraryCollection>>("collections_list",{limit:30,includeArchived,
   ...(query.trim()?{query:query.trim()}:{parentId}),...(cursor?{cursor}:{})},abort.signal)
   .then(result=>{if(active)setPage(result);}).catch(()=>{if(active)setFailed(true);})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;abort.abort();};
 },[parentId,query,includeArchived,refresh,cursor,queryKey]);
 return {page,loading,failed,next:()=>setCursor(page?.nextCursor??null),first:()=>setCursor(null),cursor};
}
function CollectionRows({parentId,query="",includeArchived,refresh,selected,onSelect,disabled=false,depth=0}:{
 parentId:string|null;query?:string;includeArchived:boolean;refresh:number;selected?:string;onSelect:(c:LibraryCollection)=>void;disabled?:boolean;depth?:number;
}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common");
 const {page,loading,failed,next,first,cursor}=useCollectionPage(parentId,query,includeArchived,refresh);
 const [expanded,setExpanded]=useState<Set<string>>(new Set());
 return <div className="ccp-library-tree" role="group" aria-label={t("collections")}>
  {loading&&<p role="status">{common("loading")}</p>}
  {failed&&<p role="alert">{t("stale")}</p>}
  {!loading&&!failed&&page?.items.length===0&&<p className="text-sm text-muted">{t("emptyCollections")}</p>}
  {page?.items.map(c=><div key={c.id} className="min-w-0">
   <div className="ccp-library-branch">
    {!query&&depth<11&&(c.childCount>0||includeArchived)&&<button type="button" className={btn} disabled={disabled} aria-expanded={expanded.has(c.id)}
     aria-label={t(expanded.has(c.id)?"collapse":"expand",{name:c.name})} onClick={()=>setExpanded(old=>{const n=new Set(old);if(n.has(c.id))n.delete(c.id);else n.add(c.id);return n;})}>{expanded.has(c.id)?"−":"+"}</button>}
    <RecordRow title={<bdi dir="auto">{query?pathLabel(c.path):c.name}</bdi>} description={c.archivedAt?t("archived"):undefined}
     meta={c.directActiveMaterialCount} selected={selected===c.id} disabled={disabled} onSelect={()=>onSelect(c)}/>
   </div>
   {expanded.has(c.id)&&!query&&<div className="ccp-library-child"><CollectionRows parentId={c.id} includeArchived={includeArchived} refresh={refresh}
    selected={selected} onSelect={onSelect} disabled={disabled} depth={depth+1}/></div>}
  </div>)}
  <ContextActions>{cursor&&<button type="button" className={btn} onClick={first}>{t("firstPage")}</button>}
   {page?.nextCursor&&<button type="button" className={btn} onClick={next}>{common("next")}</button>}</ContextActions>
 </div>;
}
function Picker({value,onPick,refresh,allowRoot=false,exclude,disabled=false}:{
 value:LibraryCollection|null;onPick:(c:LibraryCollection|null)=>void;refresh:number;allowRoot?:boolean;exclude?:string;disabled?:boolean;
}){
 const t=useTranslations("materialLibrary");
 const [query,setQuery]=useState(""),[open,setOpen]=useState(false);
 return <div className="space-y-2 min-w-0">
  <button type="button" className={btn} disabled={disabled} aria-expanded={open} onClick={()=>setOpen(!open)}>
   <bdi dir="auto">{value?pathLabel(value.path):allowRoot?t("root"):t("chooseCollection")}</bdi></button>
  {open&&<div className="ccp-library-picker">
   {allowRoot&&<button type="button" className={btn} onClick={()=>{onPick(null);setOpen(false);}}>{t("root")}</button>}
   <input className={field} aria-label={t("searchCollections")} value={query} maxLength={160} onChange={e=>setQuery(e.target.value)}/>
   <CollectionRows parentId={null} query={query} includeArchived={false} refresh={refresh} selected={value?.id} onSelect={c=>{
    if(c.id!==exclude){onPick(c);setOpen(false);}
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
    <strong>{t("change."+c.type)}</strong>{" "}
    {"previousPath" in c&&<bdi dir="auto">{pathLabel(c.previousPath)}</bdi>}
    {"previousPath" in c&&"resultingPath" in c&&" → "}
    {"resultingPath" in c&&<bdi dir="auto">{pathLabel(c.resultingPath)}</bdi>}
   </li>)}</ol>{plan.moreChanges&&<p>{t("moreChanges")}</p>}</>:
   <div role="alert"><p>{t("conflict")}</p>{plan.conflicts.map((c,i)=><p key={i}><bdi dir="auto">{pathLabel(c.path)}</bdi></p>)}</div>}
  <ContextActions><button type="button" className={btn} disabled={!plan.committable||busy} onClick={onApply}>{t("apply")}</button>
   <button type="button" className={btn} disabled={busy} onClick={onCancel}>{common("cancel")}</button></ContextActions>
 </section>;
}
type Editor="create"|"rename"|"move"|"archive"|"restore"|"templates"|"bulk"|"import"|"export";
export function MaterialLibraryNavigation({view,onView,refresh,onChanged,disabled=false}:{
 view:LibraryView;onView:(v:LibraryView)=>void;refresh:number;onChanged:()=>void;disabled?:boolean;
}){
 const t=useTranslations("materialLibrary"),common=useTranslations("common"),locale=useLocale(),errorText=useLibraryError();
 const [query,setQuery]=useState(""),[archived,setArchived]=useState(false),[expanded,setExpanded]=useState(true);
 const [editor,setEditor]=useState<Editor|null>(null),[name,setName]=useState(""),[description,setDescription]=useState("");
 const [parent,setParent]=useState<LibraryCollection|null>(null),[before,setBefore]=useState<LibraryCollection|null>(null);
 const [templates,setTemplates]=useState<Template[]>([]),[template,setTemplate]=useState<Template|null>(null);
 const [nodes,setNodes]=useState<Node[]>([]),[json,setJson]=useState(""),[mappings,setMappings]=useState("[]"),[collectionMappings,setCollectionMappings]=useState("[]");
 const [renames,setRenames]=useState("[]"),[plan,setPlan]=useState<Plan|null>(null),[commitName,setCommitName]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const requestId=useRef<string|null>(null);
 const [editRevision,setEditRevision]=useState<number|null>(null);
 const current=view.collection??null;
 const active=current&&!current.archivedAt;
 const latest=async()=> (await libraryCall<Page<LibraryCollection>>("collections_list",{limit:1})).libraryRevision;
 function clearReview(){setPlan(null);requestId.current=null;}
 function begin(mode:Editor){setEditor(mode);setName(mode==="rename"||mode==="restore"?current?.name??"":"");
  setDescription(mode==="rename"?current?.description??"":"");setParent(mode==="move"||mode==="restore"?null:active?current:null);
  setBefore(null);setRenames("[]");setJson(mode==="bulk"?"[]":"");setMappings("[]");setCollectionMappings("[]");setTemplate(null);setNodes([]);
  clearReview();setError("");setNotice("");setEditRevision(null);setBusy(true);
  void (async()=>{
   const revision=await latest();
   if((mode==="restore"||mode==="move")&&current?.parentId){
    const result=await libraryCall<{collection:LibraryCollection;libraryRevision:number}>("collection_get",{id:current.parentId});
    if(result.libraryRevision!==revision)throw new LibraryClientError("STALE_REVISION");
    if(!result.collection.archivedAt)setParent(result.collection);
    else if(mode==="restore")setError(t("stale"));
   }
   setEditRevision(revision);
  })().catch(e=>setError(errorText(e))).finally(()=>setBusy(false));
  if(mode==="templates")void libraryCall<{templates:Template[]}>("templates_list",{locale:["en","he","ru"].includes(locale)?locale:"en"})
   .then(x=>setTemplates(x.templates)).catch(e=>setError(errorText(e)));
 }
 async function perform(action:()=>Promise<void>){setBusy(true);setError("");try{await action();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 function changed(receipt:Receipt){setNotice(t("saved"));setEditor(null);clearReview();onChanged();
  if(current){void libraryCall<{collection:LibraryCollection}>("collection_get",{id:current.id}).then(r=>{
   if(r.collection.archivedAt&&!archived)onView({view:"all"});else onView({...view,collection:r.collection});
  }).catch(()=>onView({view:"all"}));}
  return receipt;
 }
 async function preview(suffix:string,input:Record<string,unknown>,commit:string){
  const reviewed=libraryPublicPlanSchema.parse(await libraryCall(suffix,input));
  setPlan(reviewed);setCommitName(commit);requestId.current=crypto.randomUUID();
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
   else if(editor==="import")await preview("import_preview",{...base,format:"library-v1",rows:JSON.parse(json),materialMappings:JSON.parse(mappings),collectionMappings:JSON.parse(collectionMappings)},"import_commit");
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
 const pick=(c:LibraryCollection)=>onView({view:"collection",collection:c,descendants:false});
 return <section className="ccp-library-nav" aria-label={t("collections")}>
  <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{t("collections")}</h3>
   <button type="button" className={btn} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{t(expanded?"hideTree":"showTree")}</button></div>
  <nav className="ccp-library-virtual" aria-label={t("views")}>
   {(["all","uncategorized","archived"] as const).map(v=><button type="button" key={v} className={btn}
    aria-pressed={v==="archived"?view.archive==="archived":view.view===v&&view.archive!=="archived"} disabled={locked}
    onClick={()=>onView(v==="archived"?{view:"all",archive:"archived"}:{view:v})}>{t(v)}</button>)}
  </nav>
  {current&&<nav className="ccp-library-breadcrumb" aria-label={t("path")}>
   <button type="button" className={btn} disabled={locked} onClick={()=>onView({view:"all"})}>{t("root")}</button>
   {current.path.map((n,i)=><button type="button" className={btn} key={i} disabled={locked||i===current.path.length-1} onClick={()=>void perform(async()=>{
    const result=await libraryCall<{matches:LibraryCollection[];resolution:string}>("collection_resolve",{ref:{path:current.path.slice(0,i+1)},includeArchived:archived});
    if(result.resolution!=="unique")throw new LibraryClientError("NOT_FOUND");pick(result.matches[0]);
   })}><bdi dir="auto">{n}</bdi></button>)}
  </nav>}
  {expanded&&<><label className="block text-sm">{t("searchCollections")}<input className={field} value={query} maxLength={160} disabled={locked} onChange={e=>setQuery(e.target.value)}/></label>
   <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={archived} disabled={locked} onChange={e=>setArchived(e.target.checked)}/>{t("showArchivedCollections")}</label>
   <CollectionRows parentId={null} query={query} includeArchived={archived} refresh={refresh} selected={current?.id} onSelect={pick} disabled={locked}/></>}
  {current&&<label className="flex gap-2 items-center text-sm"><input type="checkbox" disabled={locked} checked={view.descendants??false} onChange={e=>onView({...view,descendants:e.target.checked})}/>{t("includeDescendants")}</label>}
  <ContextActions>
   <button type="button" className={btn} disabled={locked} onClick={()=>begin("create")}>{t("create")}</button>
   {active&&<>{(["rename","move","archive"] as const).map(m=><button type="button" className={btn} key={m} disabled={locked} onClick={()=>begin(m)}>{t(m)}</button>)}</>}
   {current?.archivedAt&&<button type="button" className={btn} disabled={locked} onClick={()=>begin("restore")}>{t("restore")}</button>}
   {(["templates","bulk","import","export"] as const).map(m=><button type="button" className={btn} key={m} disabled={locked} onClick={()=>begin(m)}>{t(m)}</button>)}
  </ContextActions>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {editor&&<section className="ccp-library-review" aria-label={t(editor)}>
   <h3 className="font-semibold">{t(editor)}</h3>
   {!plan&&<>
    {(editor==="create"||editor==="rename"||editor==="restore")&&<label className="block">{t("name")}<input className={field} value={name} maxLength={80} disabled={busy} onChange={e=>{setName(e.target.value);requestId.current=null;}}/></label>}
    {(editor==="create"||editor==="rename")&&<label className="block">{t("description")}<textarea className={field} value={description} maxLength={500} disabled={busy} onChange={e=>{setDescription(e.target.value);requestId.current=null;}}/></label>}
    {(["create","move","restore","templates"] as Editor[]).includes(editor)&&<><p>{t("destination")}</p><Picker value={parent} onPick={c=>{setParent(c);setBefore(null);requestId.current=null;}} allowRoot refresh={refresh} exclude={editor==="move"||editor==="restore"?current?.id:undefined} disabled={busy}/></>}
    {editor==="move"&&<><p>{t("before")}</p><Picker value={before} onPick={setBefore} allowRoot refresh={refresh} exclude={current?.id} disabled={busy}/></>}
    {editor==="restore"&&<label className="block">{t("descendantRenames")}<textarea className={field+" font-mono"} dir="ltr" value={renames} onChange={e=>setRenames(e.target.value)}/></label>}
    {editor==="templates"&&<><p className="text-sm text-muted">{t("templateHint")}</p><ContextActions>{templates.map(x=><button key={x.id} type="button" className={btn} aria-pressed={template?.id===x.id} onClick={()=>{setTemplate(x);setNodes(x.nodes.map(n=>({...n})));}}>{x.title}</button>)}</ContextActions>
     {nodes.map(n=><div key={n.key} className="ccp-library-template-row"><label className="min-w-0 flex-1">{n.parentKey&&<bdi>{nodes.find(p=>p.key===n.parentKey)?.name}{" / "}</bdi>}{t("name")}<input className={field} value={n.name} maxLength={80} onChange={e=>setNodes(old=>old.map(x=>x.key===n.key?{...x,name:e.target.value}:x))}/></label>
      <button type="button" className={btn} onClick={()=>setNodes(old=>{const remove=new Set([n.key]);let again=true;while(again){again=false;for(const x of old)if(x.parentKey&&remove.has(x.parentKey)&&!remove.has(x.key)){remove.add(x.key);again=true;}}return old.filter(x=>!remove.has(x.key));})}>{t("omit")}</button></div>)}</>}
    {(editor==="bulk"||editor==="import")&&<><p className="text-sm">{t(editor==="bulk"?"bulkHint":"importHint")}</p>
     <label className="block">{t("rows")}<textarea className={field+" font-mono"} dir="ltr" rows={5} value={json} onChange={e=>setJson(e.target.value)}/></label></>}
    {editor==="import"&&<><label className="block">{t("materialMappings")}<textarea className={field+" font-mono"} dir="ltr" value={mappings} onChange={e=>setMappings(e.target.value)}/></label>
     <label className="block">{t("collectionMappings")}<textarea className={field+" font-mono"} dir="ltr" value={collectionMappings} onChange={e=>setCollectionMappings(e.target.value)}/></label></>}
    {editor==="export"&&<p>{t("exportHint")}</p>}
    <ContextActions><button type="button" className={btn} disabled={busy||editRevision===null||(["create","rename","restore"].includes(editor)&&!name.trim())||(editor==="templates"&&!nodes.length)} onClick={()=>void submit()}>
     {t(editor==="create"||editor==="rename"?"save":editor==="export"?"export":"preview")}</button>
     <button type="button" className={btn} disabled={busy} onClick={()=>{setEditor(null);clearReview();}}>{common("cancel")}</button></ContextActions>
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
 const [page,setPage]=useState<Page<LibraryCollection>|null>(null),[target,setTarget]=useState<LibraryCollection|null>(null);
 const [suggestions,setSuggestions]=useState<Candidate[]|null>(null),[pending,setPending]=useState<LibraryCollection|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[cursor,setCursor]=useState<string|null>(null);
 const previousRefresh=useRef(refresh);
 const request=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{setTarget(null);setSuggestions(null);setPending(null);setCursor(null);request.current=null;},[materialId]);
 useEffect(()=>{let active=true;const abort=new AbortController();setPage(null);setError("");
  if(previousRefresh.current!==refresh){previousRefresh.current=refresh;if(cursor){setCursor(null);return ()=>abort.abort();}}
  void libraryCall<Page<LibraryCollection>>("memberships_list",{materialId,includeArchived:true,limit:30,...(cursor?{cursor}:{})},abort.signal)
   .then(x=>{if(active)setPage(x);}).catch(()=>{if(active)setError(t("stale"));});
  return()=>{active=false;abort.abort();};
 },[materialId,refresh,cursor,t]);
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
 return <RecordSection title={t("placements")}>
  {error&&<><p role="alert">{error}</p><button type="button" className={btn} onClick={()=>{setCursor(null);onChanged();}}>{t("firstPage")}</button></>}
  {!page&&!error&&<p role="status">{common("loading")}</p>}
  {page?.items.length===0&&<p>{t("uncategorized")}</p>}
  {page?.items.map(c=><div className="ccp-library-branch" key={c.id}><bdi className="min-w-0 break-words" dir="auto">{pathLabel(c.path)}{c.archivedAt?" · "+t("archived"):""}</bdi>
   {!c.archivedAt&&<button type="button" className={btn} disabled={locked} onClick={()=>setPending(c)}>{t("removePlacement")}</button>}</div>)}
  {pending&&<div className="ccp-library-review"><p>{t("removeConfirm",{name:pathLabel(pending.path)})}</p><ContextActions>
   <button className={btn} type="button" disabled={locked} onClick={()=>void mutate(pending.id,true)}>{t("apply")}</button>
   <button className={btn} type="button" disabled={busy} onClick={()=>setPending(null)}>{common("cancel")}</button></ContextActions></div>}
  {page?.nextCursor&&<button className={btn} type="button" disabled={busy} onClick={()=>setCursor(page.nextCursor)}>{common("next")}</button>}
  {cursor&&<button className={btn} type="button" onClick={()=>setCursor(null)}>{t("firstPage")}</button>}
  {!archived&&<><Picker value={target} onPick={setTarget} refresh={refresh} disabled={locked}/>
   <ContextActions><button type="button" className={btn} disabled={locked||!target} onClick={()=>target&&void mutate(target.id,false)}>{t("addPlacement")}</button>
    <button type="button" className={btn} disabled={locked} onClick={()=>{setBusy(true);setError("");void libraryCall<{items:{candidates:Candidate[]}[]}>("classification_suggest",{materialIds:[materialId]})
     .then(x=>setSuggestions(x.items[0].candidates)).catch(e=>setError(errorText(e))).finally(()=>setBusy(false));}}>{t("suggest")}</button></ContextActions>
   {suggestions&&<div><p>{t("suggestHint")}</p>{suggestions.map(c=><div key={c.collectionId} className="ccp-library-branch"><bdi dir="auto">{pathLabel(c.path)}</bdi>
    <button type="button" className={btn} disabled={locked} onClick={()=>void mutate(c.collectionId,false)}>{t("addPlacement")}</button></div>)}
    {!suggestions.length&&<p>{t("noSuggestions")}</p>}</div>}</>}
 </RecordSection>;
}
