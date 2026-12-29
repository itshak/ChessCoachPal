"use client";
import {WorkspaceDestination} from "./workspace-destination";
import {useStudentNavigation} from "./student-navigation";
import {ArkButton,ArkInput} from "@/components/ui/ark-controls";
import {startTransition,useOptimistic,useEffect,useRef,useState,type ReactNode,type KeyboardEvent as ReactKeyboardEvent} from "react";
import Link from "next/link";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import {Dialog} from "@ark-ui/react/dialog";
import {LocaleProvider} from "@ark-ui/react/locale";
import {Tooltip} from "@ark-ui/react/tooltip";
import {Portal} from "@ark-ui/react/portal";
import {useWorkspaceNavigation} from "./use-workspace-navigation";
import {BrandMark,Wordmark} from "@/components/brand/BrandMark";
import "./workspace-shell.css";
import {available,firstAvailable,focusElement,rowTarget,nestedEscape,modalOpen,enterPane} from "./workspace-focus";
import "./workspace-layout.css";

const brandLabel="ChessCoachPal";
const paths={
 panel:"M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M9 3v18 M16 9l-3 3 3 3",

 home:"M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
 calendar:"M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5",
 students:"M16 21v-3a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v3 M9 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 3a4 4 0 0 1 0 8 M22 21v-3a5 5 0 0 0-4-5",
 capture:"M12 5v14 M5 12h14", more:"M5 12h.01 M12 12h.01 M19 12h.01",
 lessons:"M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M2 8h4 M2 16h4 M10 8h6 M10 12h4",
 learning:"M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4Q16 3 12 6v15",
 settings:"M3 7h5m6 0h7M3 17h10m6 0h2M8 7a3 3 0 1 0 6 0 3 3 0 0 0-6 0M13 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0",
 reports:"M4 20V4 M4 20h16 M8 16v-5 M13 16V7 M18 16v-8",
 search:"M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M15 15l6 6",
 close:"M6 6l12 12 M6 18 18 6", next:"M9 5l7 7-7 7",
} as const;
type IconName=keyof typeof paths;
function Icon({name}:{name:IconName}){return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==="more"?3.7:1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;}
const primary=[
 {href:"/dashboard",key:"home",icon:"home",tour:"dashboard"},
 {href:"/schedule",key:"calendar",icon:"calendar",tour:"schedule"},
 {href:"/students",key:"students",icon:"students",tour:"students"},
 {href:"/coaching",key:"lessons",icon:"lessons",tour:"coaching"},
 {href:"/learning",key:"learning",icon:"learning",tour:"learning"},
 {href:"/settings",key:"settings",icon:"settings",tour:"settings"},
] as const;
const secondary=[
 {href:"/reports",key:"reports",icon:"reports",tour:"reports"},
 {href:"/contacts",key:"contacts",icon:"students",tour:"families"},
 {href:"/events",key:"events",icon:"calendar",tour:"events"},
 {href:"/billing",key:"billing",icon:"reports",tour:"billing"},
 {href:"/ai-connections",key:"connections",icon:"settings",tour:"account"},
] as const;
const capture={href:"/coaching?capture=1",key:"capture",icon:"capture",tour:"coaching"} as const;
const mobile=[...primary.slice(0,3),capture] as const;
const destinations=[...primary,...secondary,{href:"/account",key:"account",icon:"settings",tour:"account"},{href:"/help",key:"help",icon:"learning",tour:"help"}] as const;
type Destination=(typeof destinations)[number]|(typeof mobile)[number];
function active(path:string,href:string){const route=href.split("?")[0];return path===route||path.startsWith(route+"/");}
export function WorkspaceShell({workspace,utilities,children,ownerId,scope}:{workspace:ReactNode;utilities:ReactNode;children:ReactNode;ownerId:string;scope:string}){
 const t=useTranslations("nav"),locale=useLocale(),pathname=usePathname()||"",searchParams=useSearchParams();
 const [compact,setCompact]=useState(false);
 const preference="ccp.sidebar.compact."+ownerId;
 useEffect(()=>{
  try{setCompact(localStorage.getItem(preference)==="1");}catch{/* Storage is optional. */}
 },[preference]);
 function toggleSidebar(){
  setCompact(!compact);
  try{localStorage.setItem(preference,compact?"0":"1");}catch{/* Keep this session usable. */}
 }
 function hint(label:string,child:ReactNode,enabled=compact){
  return <Tooltip.Root disabled={!enabled} openDelay={220} closeDelay={0} positioning={{placement:locale==="he"?"left":"right"}}>
   <Tooltip.Trigger asChild>{child}</Tooltip.Trigger>
   <Portal><Tooltip.Positioner><Tooltip.Content className="ccp-rail-hint">{label}</Tooltip.Content></Tooltip.Positioner></Portal>
  </Tooltip.Root>;
 }
 const router=useRouter();
 const [target,choose]=useOptimistic<Destination|null>(null);
 const {warm,intent,cancel}=useWorkspaceNavigation(ownerId,pathname,scope,!!target);
 // Let Link handle modified clicks and draft guards before changing selection.
 // Keep the current page mounted until the real destination can take over.
 function navigation(destination:Destination){
  const {href}=destination;
  return {
   onPointerEnter:()=>intent(href),onPointerLeave:cancel,onFocus:()=>intent(href),onBlur:cancel,
   onNavigate:(event:{preventDefault:()=>void})=>{
    event.preventDefault();
    cancel();
    setDialog(null);
    startTransition(()=>{
     choose(destination);
     router.push(href);
    });
   },
  };
 }
 const [dialog,setDialog]=useState<"search"|"more"|null>(null),[query,setQuery]=useState("");
 const search=useRef<HTMLButtonElement>(null),trigger=useRef<HTMLElement|null>(null),input=useRef<HTMLInputElement>(null);
 function open(kind:"search"|"more",element:HTMLElement|null){trigger.current=element;setQuery("");setDialog(kind);}
 useEffect(()=>{function key(e:KeyboardEvent){if(!e.defaultPrevented&&!modalOpen()&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&!e.repeat){e.preventDefault();trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:search.current;setQuery("");setDialog("search");}}window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);},[]);
 function navigationKeys(e:ReactKeyboardEvent<HTMLElement>){
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!(e.target instanceof HTMLElement))return;
  const target=e.target.closest<HTMLElement>(".ccp-nav-link");
  if(!target||!e.currentTarget.contains(target))return;
  const rows=Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".ccp-nav-link")).filter(available);
  const next=rowTarget(target,rows,e.key);
  if(next){e.preventDefault();focusElement(next);return;}
  if((e.key==="Enter"||e.key===" ")&&target.getAttribute("aria-current")==="page"){
   const main=document.getElementById("workspace-main");
   const entry=firstAvailable(main,'[data-student-directory-id][aria-current="page"]')??firstAvailable(main,"[data-student-directory-id]")??firstAvailable(main,"[data-focus-entry]");
   if(focusElement(entry)||enterPane(main)){e.preventDefault();e.stopPropagation();}
  }
 }
 function mainKeys(e:ReactKeyboardEvent<HTMLElement>){
  if(e.defaultPrevented||e.key!=="Escape"||!(e.target instanceof HTMLElement)||nestedEscape(e.target)||modalOpen())return;
  const target=firstAvailable(document,'.ccp-nav-link[aria-current="page"]')??firstAvailable(document,'.ccp-nav-link[data-active="true"]');
  if(focusElement(target)){e.preventDefault();e.stopPropagation();}
 }
 const student=useStudentNavigation(ownerId+":"+scope,children);
 const activePath=target?.href.split("?")[0]??(student.opening?"/students":pathname);
 const isMore=secondary.some(x=>active(activePath,x.href))||active(activePath,"/account")||active(activePath,"/help");
 const captureActive=target?target.href===capture.href:activePath==="/coaching"&&searchParams?.get("capture")==="1";
 const isMobileMore=isMore||(!captureActive&&primary.slice(3).some(x=>active(activePath,x.href)));
 const navLink=(x:Destination,compact=false)=> {
  const selected=captureActive?x.key==="capture":x.key!=="capture"&&active(activePath,x.href);
  return <Link key={x.href} href={x.href} prefetch={false} {...navigation(x)} data-tour={x.tour} data-section={x.key} aria-label={compact?t(x.key):undefined} aria-current={selected?("page" as const):undefined} className="ccp-nav-link" data-opening={target?.href===x.href||undefined}><Icon name={x.icon}/><span>{compact&&x.key==="calendar"?t("calendarShort"):t(x.key)}</span></Link>;};
 // A menu is intent to leave the primary rail. Stagger only while open.
 useEffect(()=>{
  if(dialog!=="more")return;
  if(target)return;
  const targets=destinations.filter(x=>!primary.some(p=>p.href===x.href)&&x.href!==pathname);
  const timers=targets.map((x,index)=>window.setTimeout(()=>warm(x.href),index*450));
  return ()=>timers.forEach(id=>window.clearTimeout(id));
 },[dialog,pathname,warm,scope,target]);
 const more=(mobileTab=false)=><ArkButton type="button" className="ccp-nav-link" aria-haspopup="dialog" aria-expanded={dialog==="more"} aria-label={mobileTab?t("toggleNavigation"):t("moreOptions")} data-active={(mobileTab?isMobileMore:isMore)||undefined} onClick={e=>open("more",e.currentTarget)}><Icon name="more"/><span>{t("more")}</span></ArkButton>;
 const brand=<Link className="ccp-shell-brand" href="/dashboard" prefetch={false} {...navigation(primary[0])} aria-label={brandLabel}><BrandMark size={36}/><Wordmark/></Link>;
 const focused=["/settings","/account","/ai-connections"].some(x=>active(pathname,x));
 const matches=destinations.filter(x=>t(x.key).toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)));
 const bestMatch=dialog==="search"&&query.trim()?matches[0]?.href:undefined;
 useEffect(()=>{
  if(!bestMatch||bestMatch===pathname)return;
  const timer=window.setTimeout(()=>warm(bestMatch),120);
  return ()=>window.clearTimeout(timer);
 },[bestMatch,pathname,warm,scope]);
 return <LocaleProvider locale={locale}><div className="ccp-shell" data-compact={compact}>
  <a className="ccp-skip" href="#workspace-main">{t("skipToContent")}</a>
  <div className="ccp-shell-sidebar" id="workspace-sidebar">
   {brand}
   <nav aria-label={t("navigation")} onKeyDown={navigationKeys}>
    {primary.map(x=><div key={x.key}>{hint(t(x.key),navLink(x))}</div>)}
    <div className="ccp-rail-actions">
     {hint(t("capture"),navLink(capture))}
     {hint(t("moreOptions"),more(),true)}
    </div>
   </nav>
  </div>
  <div className="ccp-shell-topbar">
   {target&&<span className="ccp-page-progress" role="status"><span className="sr-only">{t(target.key)}</span></span>}
   <ArkButton type="button" className="ccp-top-action ccp-rail-toggle" onClick={toggleSidebar}
    aria-controls="workspace-sidebar" aria-expanded={!compact} aria-label={t(compact?"expandSidebar":"collapseSidebar")}
    title={t(compact?"expandSidebar":"collapseSidebar")}><Icon name="panel"/></ArkButton>
   <div className="ccp-top-brand">{brand}</div><div className="ccp-workspace-context">{workspace}</div><div className="ccp-top-utilities"><ArkButton ref={search} className="ccp-search-trigger" type="button" aria-haspopup="dialog" aria-label={t("searchPages")} title={t("searchPages")} aria-keyshortcuts="Control+K Meta+K" onClick={e=>open("search",e.currentTarget)}><Icon name="search"/></ArkButton>{utilities}</div></div>
  <nav className="ccp-tablet-nav" aria-label={t("navigation")} onKeyDown={navigationKeys}>{primary.map(x=>navLink(x))}{navLink(capture)}{more()}</nav>
  <main aria-busy={target?true:undefined} id="workspace-main" onKeyDown={mainKeys} className="ccp-shell-main" data-focused={focused||undefined} data-settings={active(pathname,"/settings")||undefined} tabIndex={-1}>
   <WorkspaceDestination.Provider value={target&&!student.opening?{href:target.href,owner:ownerId,scope}:null}>
    {student.workspace}
   </WorkspaceDestination.Provider>
  </main>
  <nav className="ccp-mobile-nav" aria-label={t("mobileNavigation")} onKeyDown={navigationKeys}>{mobile.map(x=>navLink(x,true))}{more(true)}</nav>
  <Dialog.Root open={dialog!==null} onOpenChange={e=>{if(!e.open)setDialog(null);}} closeOnEscape initialFocusEl={()=>dialog==="search"?input.current:null} finalFocusEl={()=>trigger.current} lazyMount unmountOnExit>
   <Portal><Dialog.Backdrop className="ccp-dialog-backdrop"/><Dialog.Positioner className="ccp-dialog-positioner"><Dialog.Content className="ccp-dialog ccp-navigation-dialog">
    <div className="ccp-dialog-header"><Dialog.Title>{dialog==="search"?t("searchPages"):t("more")}</Dialog.Title><Dialog.CloseTrigger type="button" className="ccp-icon-button" aria-label={t("closeSearch")}><Icon name="close"/></Dialog.CloseTrigger></div>
    {dialog==="search"&&<ArkInput ref={input} placeholder={t("searchPages")} aria-label={t("searchPages")} className="ccp-page-search" value={query} onChange={e=>setQuery(e.target.value)} type="search" autoComplete="off"/>}
    <div className="ccp-dialog-links">{(dialog==="search"?matches:destinations).map(x=>navLink(x))}{dialog==="search"&&!matches.length&&<p role="status">{t("searchNoResults")}</p>}</div>
   </Dialog.Content></Dialog.Positioner></Portal>
  </Dialog.Root>
 </div></LocaleProvider>;
}
