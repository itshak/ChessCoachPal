"use client";
import {startTransition,useOptimistic,useState,useSyncExternalStore,useRef,useLayoutEffect,type ReactNode,type KeyboardEvent} from "react";
import {useRouter} from "next/navigation";
import {Menu} from "@ark-ui/react/menu";
import {Portal} from "@ark-ui/react/portal";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {useTranslations} from "next-intl";
import "./workspace-layout.css";
import {available,focusElement,rowTarget,enterPane,nestedEscape,modalOpen} from "./workspace-focus";

type View={id:string;label:string;content:ReactNode;aliases?:string[];href?:string;icon?:string;secondary?:boolean};
function subscribe(callback:()=>void){
 window.addEventListener("hashchange",callback);window.addEventListener("popstate",callback);
 return ()=>{window.removeEventListener("hashchange",callback);window.removeEventListener("popstate",callback);};
}
const iconPaths:Record<string,string>={lichess:"M4 21h16C20 11 19 6 13 5L10 2v4l-7 7 3 3 6-3c0 4-6 3-8 8ZM10 9h.1",journal:"M4 3h16v18H4z M8 3v18 M11 8h6 M11 12h6 M11 16h4",materials:"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15",overview:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",lessons:"M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5",ratings:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 3",contacts:"M3 5h18v14H3z M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M5 16a3 3 0 0 1 6 0 M14 9h4 M14 13h4",finance:"M3 6h18v13H3z M16 11h5v4h-5z M3 6l14-3v3",progress:"M3 20h18 M6 16v-5 M12 16V8 M18 16V4",reports:"M5 3h11l3 3v15H5z M8 10h8 M8 14h8 M8 18h5"};
const hash=()=>window.location.hash.slice(1);
const serverHash=()=>"";
/** A section is a reading destination, not a hidden mounted collection of forms.
 * Existing fragment links remain resolvable through explicit aliases. */
export function WorkspaceViews({label,views,initialView,moreLabel,pendingHref}:{pendingHref?:string;label:string;views:View[];initialView?:string;moreLabel?:string}){
 const t=useTranslations("workspaceViews"),journal=useTranslations("studentJournal"),confirm=useConfirm();
 const router=useRouter();
 const currentFragment=useSyncExternalStore(subscribe,hash,serverHash);
 const [intent,choose]=useOptimistic<{href:string;id:string}|null>(null);
 const fragment=pendingHref?(intent?.href===pendingHref?intent.id:""):currentFragment;
 const selected=views.find(v=>v.id===fragment||v.aliases?.includes(fragment))??views.find(v=>v.id===initialView)??views[0];
 const dirty=useRef(false);
 const root=useRef<HTMLDivElement>(null),navRef=useRef<HTMLElement>(null),panel=useRef<HTMLDivElement>(null);
 const enterRequest=useRef<string|null>(null),entered=useRef<string|null>(null);
 const links=()=>Array.from(navRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]")??[]).filter(available);
 const secondaryRef=useRef<HTMLButtonElement>(null);
 const currentLink=()=>links().find(a=>a.getAttribute("aria-current")==="page");
 const selectedId=selected?.id;
 const [overflow,setOverflow]=useState(false);
 const hasSecondary=views.some(v=>v.secondary);
 const menuLabel=moreLabel??(hasSecondary?journal("otherSections"):t("moreSections"));
 useLayoutEffect(()=>{
  const nav=navRef.current;
  if(!nav)return;
  // Reveal the current destination on narrow screens without moving the page.
  function reveal(){
   const active=nav?.querySelector<HTMLElement>('a[aria-current="page"]');
   if(!nav||!active)return;
   // Measure intrinsic link strip separately so mounting the fallback menu
   // cannot keep itself visible after the viewport is wide enough.
   const style=getComputedStyle(nav),anchors=Array.from(nav.querySelectorAll<HTMLElement>("[data-view-id]"));
   const gap=Number.parseFloat(style.columnGap)||0;
   const linkWidth=anchors.reduce((width,item)=>width+item.getBoundingClientRect().width,0)+Math.max(0,anchors.length-1)*gap;
   const crowded=style.flexWrap==="nowrap"&&style.flexDirection==="row"&&linkWidth>nav.clientWidth+1;
   setOverflow(hasSecondary?nav.scrollWidth>nav.clientWidth+1:crowded);
   if(nav.scrollWidth<=nav.clientWidth)return;
   const bounds=nav.getBoundingClientRect(),tab=active.getBoundingClientRect();
   const more=secondaryRef.current;
   const inset=more&&getComputedStyle(more).position==="sticky"?more.offsetWidth+6:0;
   const rtl=nav.matches(":dir(rtl)");
   const left=bounds.left+(rtl?inset:0),right=bounds.right-(rtl?0:inset);
   if(tab.right>right)nav.scrollLeft+=tab.right-right;
   else if(tab.left<left)nav.scrollLeft-=left-tab.left;
  }
  // Read final geometry after this resize notification cycle. Updating
  // the overflow menu synchronously can trigger another layout in WebKit.
  let frame=0;
  const observer=new ResizeObserver(()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(reveal);
  });
  observer.observe(nav);
  for(const link of nav.querySelectorAll("a"))observer.observe(link);
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
 },[selectedId,hasSecondary,overflow]);
 useLayoutEffect(()=>{
  if(enterRequest.current!==selectedId)return;
  enterRequest.current=null;
  if(selectedId&&!modalOpen()&&enterPane(panel.current))entered.current=selectedId;
 },[selectedId]);
 async function select(v:View,enter:boolean){
  if(pendingHref){
   startTransition(()=>{
    choose({href:pendingHref,id:v.id});
    router.push(pendingHref+"#"+v.id,{scroll:false});
   });
   return;
  }
  if(v.id===selected?.id){if(enter&&enterPane(panel.current))entered.current=v.id;return;}
  if(v.href&&!v.href.startsWith("#")){window.location.assign(v.href);return;}
  if((dirty.current||panel.current?.querySelector("[data-student-draft]"))&&!await confirm({message:t("leaveDraft")}))return;
  dirty.current=false;entered.current=null;
  if(enter)enterRequest.current=v.id;
  const href=v.href??"#"+v.id;
  window.history.pushState(null,"",href);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
 }
 function navKeys(e:KeyboardEvent<HTMLElement>){
  const target=e.target;
  if(e.defaultPrevented||!(target instanceof HTMLAnchorElement)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!navRef.current?.contains(target))return;
  const all=links();
  const rtl=getComputedStyle(navRef.current).direction==="rtl";
  const key=e.key==="ArrowRight"?(rtl?"ArrowUp":"ArrowDown"):e.key==="ArrowLeft"?(rtl?"ArrowDown":"ArrowUp"):e.key;
  const next=rowTarget(target,all,key);
  if(next){e.preventDefault();focusElement(next);const v=views.find(v=>v.id===next.dataset.viewId);if(v&&!v.href)void select(v,false);return;}
  if(e.key==="Enter"||e.key===" "){const v=views.find(v=>v.id===target.dataset.viewId);if(v&&!v.href){e.preventDefault();void select(v,true);}}
 }
 function escape(e:KeyboardEvent<HTMLDivElement>){
  if(e.defaultPrevented||e.key!=="Escape"||!(e.target instanceof HTMLElement)||nestedEscape(e.target)||modalOpen())return;
  if(entered.current===selected?.id&&panel.current?.contains(e.target)&&focusElement(currentLink())){entered.current=null;e.preventDefault();e.stopPropagation();}
 }
 const currentPage="page" as const;
 if(!selected)return null;
 return <div ref={root} className="ccp-workspace-views" onKeyDown={escape}>
  <nav ref={navRef} aria-label={label} className="ccp-view-nav" onKeyDown={navKeys}>
   {[...views.filter(v=>!v.secondary),...(selected.secondary?[selected]:[])].map(v=><a data-view-id={v.id} key={v.id} href={v.href??((pendingHref??"")+"#"+v.id)} aria-current={selected.id===v.id?currentPage:undefined}
     onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||v.href&&!v.href.startsWith("#"))return;e.preventDefault();void select(v,false);}}>{v.icon&&iconPaths[v.icon]&&<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[v.icon]}/></svg>}{v.label}</a>)}
   {(hasSecondary||overflow)&&<Menu.Root positioning={{placement:"bottom-end"}} onSelect={e=>{const v=views.find(v=>v.id===e.value);if(v)void select(v,false);}}><Menu.Trigger ref={secondaryRef} className="ccp-secondary-views" aria-label={menuLabel} title={menuLabel}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M5 12h.01 M12 12h.01 M19 12h.01"/></svg></Menu.Trigger><Portal><Menu.Positioner style={{zIndex:1000}}><Menu.Content className="ccp-secondary-menu">{views.filter(v=>v.secondary||overflow&&v.id!==selectedId).map(v=><Menu.Item key={v.id} value={v.id}>{v.label}</Menu.Item>)}</Menu.Content></Menu.Positioner></Portal></Menu.Root>}
  </nav>
  <div ref={panel} key={selected.id} id={selected.id} tabIndex={-1} className="ccp-view-content" onChangeCapture={e=>{if(e.target instanceof HTMLElement&&e.target.closest("form"))dirty.current=true;}}>
   {selected.content}
  </div>
 </div>;
}
