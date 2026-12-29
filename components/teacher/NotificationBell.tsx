"use client";

import {Popover} from "@ark-ui/react/popover";
import {Portal} from "@ark-ui/react/portal";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useLocale,useTranslations} from "next-intl";
import {useRouter} from "next/navigation";
import {ArkButton} from "@/components/ui/ark-controls";
import {focusElement,rowTarget} from "@/components/ui/workspace-focus";

type Notice={
 id:string; type:string; title:string; body:string; href:string|null;
 read_at:string|null; created_at:string;
};
const paths={
 bell:"M18 9a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 21h4",
 close:"M6 6l12 12M18 6 6 18",read:"m5 12 4 4L19 6",all:"m2 12 5 5L17 7m-6 9 2 2L23 8",
 history:"M4 10a9 9 0 1 1 1 7M4 4v6h6m2-3v6l3 2",
 settings:"M3 7h4m4 0h10M7 4v6h4V4zM3 17h10m4 0h4m-8-3v6h4v-6z",
 event_rsvp:"M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5 3 3 5-5",
 portal_cancel:"M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-10 3 4 5m0-5-4 5",
 invoice_paid:"M4 5h16v14H4zM4 9h16m-10 5 2 2 4-4",
 provider_refund_review:"M12 3 2 20h20L12 3Zm0 6v5m0 3v.2",
 welcome:"M4 19h16M5 16h14l2-10-5 4-4-6-4 6-5-4z",
};
function Glyph({name}:{name:string}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
  <path d={paths[name as keyof typeof paths]??paths.bell}/>
 </svg>;
}

export function NotificationBell(){
 const t=useTranslations("bell"),common=useTranslations("common"),locale=useLocale(),router=useRouter();
 const [open,setOpen]=useState(false),[history,setHistory]=useState(false);
 const [items,setItems]=useState<Notice[]|null>(null);
 const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false);
 const reading=useRef<AbortController|null>(null),writing=useRef(false);
 const retryMark=useRef<{id?:string;href?:string|null}|null>(null);
 const panel=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null);
 const unread=items?.filter(row=>!row.read_at).length??0;
 const visible=items?.filter(row=>Boolean(row.read_at)===history)??[];
 const load=useCallback(async()=>{
  if(writing.current||document.hidden||reading.current&&!reading.current.signal.aborted)return;
  const request=new AbortController();
  reading.current=request;
  try{
   const res=await fetch("/api/notifications",{cache:"no-store",signal:request.signal});
   if(!res.ok)throw Error();
   const data=await res.json();
   if(!Array.isArray(data.notifications))throw Error();
   if(!request.signal.aborted){setItems(data.notifications);if(!retryMark.current)setFailed(false)}
  }catch{if(!request.signal.aborted)setFailed(true)}
  finally{if(reading.current===request)reading.current=null;}
 },[]);
 useEffect(()=>{
  // A short-lived document should not start a poll during its first
  // navigation. Opening the bell still requests the inbox immediately.
  let timer:number|undefined;
  const pause=()=>{
   window.clearTimeout(timer);
   reading.current?.abort();
  };
  const poll=()=>{
   if(document.hidden)return;
   void load();
   timer=window.setTimeout(poll,60000);
  };
  const resume=()=>{
   window.clearTimeout(timer);
   if(!document.hidden)timer=window.setTimeout(poll,500);
  };
  const visibility=()=>{if(document.hidden)pause();else resume();};
  resume();
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide",pause);
  window.addEventListener("pageshow",resume);
  return ()=>{
   pause();
   document.removeEventListener("visibilitychange",visibility);
   window.removeEventListener("pagehide",pause);
   window.removeEventListener("pageshow",resume);
  };
 },[load]);

 async function mark(id?:string,href?:string|null){
  if(writing.current)return;
  writing.current=true;
  reading.current?.abort();
  setBusy(true);setFailed(false);
  try{
   const result=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(id?{id}:{all:true})});
   if(!result.ok||(await result.json()).ok!==true)throw Error();
   retryMark.current=null;
   const focused=document.activeElement;
   const restore=!!focused&&panel.current?.contains(focused);
   setItems(old=>old?.map(n=>!n.read_at&&(!id||n.id===id)?{...n,read_at:new Date().toISOString()}:n)??null);
   if(href){setOpen(false);router.push(href)}
   else if(restore)requestAnimationFrame(()=>{
    if(document.activeElement===document.body)toggle.current?.focus({preventScroll:true});
   });
  }catch{retryMark.current={id,href};setFailed(true);return}
  finally{writing.current=false;setBusy(false)}
  void load();
 }

 const label=unread?t("unread",{count:unread}):t("title");
 const date=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
 const emptyIcon=history?"history":"all";
 const switchLabel=history?t("inbox"):t("history");
 return <Popover.Root open={open} onOpenChange={({open:next})=>{
  setOpen(next);
  if(next){retryMark.current=null;setHistory(false);void load()}
 }} positioning={{placement:"bottom-end",gutter:12,overflowPadding:10}} portalled lazyMount unmountOnExit>
  <Popover.Trigger asChild>
   <ArkButton type="button" className="ccp-top-action ccp-bell" aria-label={label} title={label}>
    <Glyph name="bell"/>{unread>0&&<span aria-hidden="true">{unread>9?"9+":unread}</span>}
   </ArkButton>
  </Popover.Trigger>
  <Portal><Popover.Positioner className="ccp-pop-position"><Popover.Content aria-label={t("title")} ref={panel} className="ccp-top-panel ccp-inbox">
   <header>
    <Popover.Title className="ccp-pop-title">{t("title")}</Popover.Title>
    <Link className="ccp-pop-action" href="/account" title={t("accountSettings")} aria-label={t("accountSettings")} onClick={()=>setOpen(false)}><Glyph name="settings"/></Link>
    <ArkButton type="button" ref={toggle} className="ccp-pop-action" title={switchLabel} aria-label={switchLabel}
      aria-pressed={history} onClick={()=>setHistory(!history)}><Glyph name="history"/></ArkButton>
    <Popover.CloseTrigger className="ccp-pop-action" aria-label={common("close")} title={common("close")}><Glyph name="close"/></Popover.CloseTrigger>
   </header>
   {failed&&<div role="alert" className="ccp-inbox-error">{t("failed")} <ArkButton type="button" onClick={()=>{const retry=retryMark.current;if(retry)void mark(retry.id,retry.href);else void load()}}>{common("retry")}</ArkButton></div>}
   <div className="ccp-inbox-list" aria-busy={busy} onKeyDown={e=>{
    if(!(e.target instanceof HTMLButtonElement)||!e.target.hasAttribute("data-notice"))return;
    const next=rowTarget(e.target,Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-notice]")),e.key);
    if(next){e.preventDefault();focusElement(next)}
   }}>
    {history&&<h3>{t("history")}</h3>}
    {!items&&!failed&&<p role="status">{common("loading")}</p>}
    {items&&!visible.length&&!failed&&<div role="status" className="ccp-inbox-empty">
      <Glyph name={emptyIcon}/>{t(history?"noHistory":!items.length?"empty":"caughtUp")}
    </div>}
    {visible.map(n=>{
     const title=n.type==="welcome"?t("welcomeTitle"):n.title;
     const body=n.type==="welcome"?t("welcomeBody"):n.body;
     const href=n.href&&/^\/(?![\/\\])/.test(n.href)?n.href:null;
     const text=<><strong><bdi dir="auto">{title}</bdi></strong>
      {body&&<bdi dir="auto" className="ccp-notice-body">{body}</bdi>}
      <time dateTime={n.created_at}>{date.format(new Date(n.created_at))}</time></>;
     return <article key={n.id} data-notice-id={n.id}>
      <span className="ccp-notice-type" data-kind={n.type}><Glyph name={n.type}/></span>
      {history&&!href?<div className="ccp-notice-copy">{text}</div>:
       <ArkButton data-notice type="button" className="ccp-notice-copy" aria-disabled={busy}
        onClick={()=>{if(history&&href){setOpen(false);router.push(href)}else void mark(n.id,href)}}>{text}</ArkButton>}
      {!history&&<ArkButton className="ccp-pop-action" type="button" title={t("markOne",{title})} aria-label={t("markOne",{title})}
        aria-disabled={busy} onClick={()=>void mark(n.id)}><Glyph name="read"/></ArkButton>}
     </article>;
    })}
   </div>
   {!history&&unread>0&&<footer>
    <ArkButton className="ccp-inbox-all" type="button" aria-disabled={busy} onClick={()=>void mark()}><Glyph name="all"/>{t("markAll")}</ArkButton>
   </footer>}
  </Popover.Content></Popover.Positioner></Portal>
 </Popover.Root>;
}
