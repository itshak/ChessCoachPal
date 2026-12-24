"use client";

import {useLayoutEffect,useRef,type ReactNode} from "react";

// Presentation state only. Never store learner data or search text in browser
// storage. Bound the in-memory entries and reset them on owner changes.
let owner:string|undefined;
const positions=new Map<string,number>();

export function StudentDirectoryScroll({ownerId,scopeKey,children}:{ownerId:string;scopeKey:string;children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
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
