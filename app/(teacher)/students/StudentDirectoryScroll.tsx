"use client";

import {useLinkStatus} from "next/link";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {useRouter} from "next/navigation";
import {PrefetchKind} from "next/dist/client/components/router-reducer/router-reducer-types";
import {shouldSpeculate} from "@/lib/navigation-performance";
import {useEffect,useLayoutEffect,useRef,type ReactNode} from "react";

// Presentation state only. Never store learner data or search text in browser
// storage. Bound the in-memory entries and reset them on owner changes.
let owner:string|undefined;
const positions=new Map<string,number>();

export function StudentDirectoryScroll({ownerId,scopeKey,children}:{ownerId:string;scopeKey:string;children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 const router=useRouter();
 // Warm only nearby learners and deliberate pointer/keyboard intent. Next owns
 // the short-lived route entries and invalidates them on refresh or sign-out.
 useEffect(()=>{
  const node=ref.current;
  if(!node||!shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection))return;
  const current=node.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
  // The first profile initializes the owner's skill dimensions. Do not
  // speculate from an untouched directory where that could trigger a write.
  if(!current)return;
  const warm=(item:Element|null)=>{
   if(document.visibilityState!=="visible"||item===current||!(item instanceof HTMLAnchorElement)||!item.matches("[data-student-directory-id]"))return;
   router.prefetch(item.pathname+item.search,{kind:PrefetchKind.FULL});
  };
  let timer:number|undefined;
  const stop=()=>window.clearTimeout(timer);
  const intent=(event:Event)=>{
   const link=event.target instanceof Element?event.target.closest("a"):null;
   if(!link||event instanceof PointerEvent&&event.relatedTarget instanceof Node&&link.contains(event.relatedTarget))return;
   stop();
   timer=window.setTimeout(()=>warm(link),75);
  };
  const next=window.setTimeout(()=>warm(current.nextElementSibling),120);
  const previous=window.setTimeout(()=>warm(current.previousElementSibling),320);
  node.addEventListener("pointerover",intent);
  node.addEventListener("pointerleave",stop);
  node.addEventListener("focusin",intent);
  return ()=>{
   stop();window.clearTimeout(previous);window.clearTimeout(next);
   node.removeEventListener("pointerover",intent);
   node.removeEventListener("pointerleave",stop);
   node.removeEventListener("focusin",intent);
  };
 },[router,ownerId,scopeKey]);
 useLayoutEffect(()=>{
  if(owner!==ownerId){positions.clear();owner=ownerId;}
  const node=ref.current;
  if(!node)return;
  node.scrollTop=positions.get(scopeKey)??0;
  // A grid and a single-column roster have different row offsets.
  // Keep the selected learner visible without moving the page or taking focus.
  const current=node.querySelector<HTMLElement>('[aria-current="page"]');
  if(current&&node.clientHeight){
   const viewport=node.getBoundingClientRect(),row=current.getBoundingClientRect();
   if(row.bottom>viewport.bottom)node.scrollTop+=row.bottom-viewport.bottom+6;
   else if(row.top<viewport.top)node.scrollTop-=viewport.top-row.top+6;
  }
  const hash=window.location.hash;
  if(hash.startsWith("#student-row-")){
   const target=node.querySelector<HTMLElement>(`#${CSS.escape(hash.slice(1))}`);
   if(target&&node.contains(target)){
    target.scrollIntoView({block:"nearest"});
    target.focus({preventScroll:true});
   }
  }
 },[ownerId,scopeKey]);
 return <div ref={ref} className="sd-scroll min-w-0 overflow-y-auto pe-1"
  onScroll={e=>{
   if(owner!==ownerId){positions.clear();owner=ownerId;}
   positions.delete(scopeKey);
   positions.set(scopeKey,e.currentTarget.scrollTop);
   if(positions.size>12){
    const first=positions.keys().next().value;
    if(first!==undefined)positions.delete(first);
   }
  }}>{children}</div>;
}

// Show progress on the actual destination only. The existing inspector stays
// paired with its selected learner until the new route is ready.
export function RowArrow(){
 const {pending}=useLinkStatus();
 return pending?<span className="sd-pending" aria-hidden="true"/>:<LibraryIcon name="next"/>;
}
