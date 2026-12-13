"use client";

import {useConfirm} from "@/components/ui/confirm-dialog";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {useEffect,useId,useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import Link from "next/link";
import {Dialog} from "@ark-ui/react/dialog";
import {Portal} from "@ark-ui/react/portal";
import {useHasLessonDrafts} from "./LessonDraftProvider";

type Workplace={id:string;name:string};
export function WorkplaceSwitcher({selectedWorkplaceId,selectionWasStale,workplaces}:{
 selectedWorkplaceId:string|null;selectionWasStale:boolean;workplaces:Workplace[];
}){
 const confirmAction=useConfirm();
 const t=useTranslations("nav"),common=useTranslations("common"),views=useTranslations("workspaceViews"),dashboard=useTranslations("dashboard"),locale=useLocale();
 const router=useRouter(),hasDrafts=useHasLessonDrafts();
 const fallbackId=useId(),errorId=useId(),trigger=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null);
 const [current,setCurrent]=useState(selectedWorkplaceId),[open,setOpen]=useState(false),[query,setQuery]=useState("");
 const [pending,setPending]=useState(false),[refreshing,startRefresh]=useTransition(),[error,setError]=useState(false);
 const previousSelection=useRef(selectedWorkplaceId);
 const [lostDisplayedSelection,setLostDisplayedSelection]=useState(false);
 useEffect(()=>{
   const prior=previousSelection.current;
   if(selectedWorkplaceId!==null)setLostDisplayedSelection(false);
   else if(prior!==null)setLostDisplayedSelection(!workplaces.some(w=>w.id===prior));
   previousSelection.current=selectedWorkplaceId;
   setCurrent(selectedWorkplaceId);
 },[selectedWorkplaceId,workplaces]);
 const busy=pending||refreshing;
 useEffect(()=>{if(!busy&&!error&&current===selectedWorkplaceId&&!selectionWasStale)setOpen(false);},[busy,error,current,selectedWorkplaceId,selectionWasStale]);
 const fallback=selectionWasStale||lostDisplayedSelection;
 const title=workplaces.find(w=>w.id===current)?.name??t("allWorkplaces");
 const items=[{id:"all",name:t("allWorkplaces")},...workplaces];
 const matches=items.filter(w=>w.name.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)));
 async function change(selected:string){
   if(busy)return;
   const desired=selected==="all"?null:selected;
   if(current===desired&&!fallback&&!error){setOpen(false);return;}
   if(hasDrafts()&&!(await confirmAction({message:views("leaveDraft")})))return;
   const previous=current;
   setPending(true);setError(false);
   try{
     const response=await fetch("/api/teacher/workplace-context",{
       method:"PUT",headers:{"Content-Type":"application/json"},
       body:JSON.stringify({selectedWorkplaceId:desired,expectedSelectedWorkplaceId:previous,confirmed:true}),
     });
     if(!response.ok)throw new Error("CONTEXT_CHANGE_FAILED");
     const data=await response.json() as {selectedWorkplaceId:string|null};
     previousSelection.current=data.selectedWorkplaceId;
     setLostDisplayedSelection(false);
     setCurrent(data.selectedWorkplaceId);
     startRefresh(()=>router.refresh());
   }catch{
     setError(true);setCurrent(previous);startRefresh(()=>router.refresh());
   }finally{setPending(false);}
 }
 const alertRole="alert" as const;
 const described=[fallback?fallbackId:"",error?errorId:""].filter(Boolean).join(" ")||undefined;
 return <div className="ccp-workplace-switcher">
   <Dialog.Root open={open} onOpenChange={e=>{if(!busy){setOpen(e.open);if(e.open)setQuery("");}}}
    closeOnEscape={!busy} closeOnInteractOutside={!busy} initialFocusEl={()=>search.current} finalFocusEl={()=>trigger.current} lazyMount unmountOnExit>
    <ArkButton ref={trigger} id="global-workplace-switch" type="button" aria-haspopup="dialog" aria-expanded={open} aria-busy={busy}
     aria-describedby={described} data-selected-workplace={current??"all"} disabled={busy} onClick={()=>{setQuery("");setOpen(true);}}
     className="ccp-workplace-select">
      <span className="ccp-workplace-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9h16v11H4z M9 9V5h6v4 M4 13h16 M10 13v2h4v-2"/></svg></span>
      <span className="ccp-workplace-title"><span className="ccp-workplace-label">{t("workplaceFilter")}</span><bdi dir="auto" title={title}>{title}</bdi></span>
      <svg className="ccp-workplace-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 9 6 6 6-6"/></svg>
    </ArkButton>
    <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/><Dialog.Positioner className="ccp-dialog-positioner"><Dialog.Content className="ccp-dialog">
     <div className="ccp-dialog-header"><Dialog.Title>{t("workplaceFilter")}</Dialog.Title><Dialog.CloseTrigger type="button" className="ccp-edit-action" data-action="cancel" disabled={busy} aria-label={common("close")} title={common("close")}><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18"/></svg></Dialog.CloseTrigger></div>
     {items.length>5&&<ArkInput ref={search} type="search" autoComplete="off" aria-label={common("search")} className="ccp-page-search" value={query} onChange={e=>setQuery(e.target.value)}/>}
     <div className="ccp-dialog-links">{matches.map(w=><ArkButton key={w.id} type="button" className="ccp-record-row" data-workplace-option={w.id}
      aria-pressed={w.id===(current??"all")} disabled={busy} onClick={()=>void change(w.id)}><bdi dir="auto">{w.name}</bdi>{w.id===(current??"all")&&<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 12 4 4L19 6"/></svg>}</ArkButton>)}
      {!matches.length&&<p role="status">{common("noResults")}</p>}
     </div>
     {error&&<p role="alert" className="text-error">{t("workplaceFilterFailed")}</p>}
     <Link href="/coaching#manage-workplaces" onClick={()=>setOpen(false)} className="ccp-quiet-action">{dashboard("manageWorkplaces")}</Link>
    </Dialog.Content></Dialog.Positioner></Portal>
   </Dialog.Root>
   {fallback&&<span id={fallbackId} className="max-w-full text-xs text-muted" role="status">{t("workplaceFilterFallback")}</span>}
   {error&&<span id={errorId} className="text-xs text-error" role={open?undefined:alertRole}>{t("workplaceFilterFailed")}</span>}
 </div>;
}
