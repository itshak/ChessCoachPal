"use client";
import {useCallback,useEffect,useRef,useTransition} from "react";
import {useRouter} from "next/navigation";
// Next 16.4 defaults manual prefetch to AUTO; request FULL explicitly.
import {PrefetchKind} from "next/dist/client/components/router-reducer/router-reducer-types";
import {createClient} from "@/lib/supabase/client";
import {useHasLessonDrafts} from "@/components/teacher/LessonDraftProvider";
import {canWarmWorkspace,CORE_WORKSPACES,NAVIGATION_CACHE_SECONDS,shouldSpeculate} from "@/lib/navigation-performance";

/** Only the authenticated tab's Next.js memory cache; no HTML or personal
 * records in localStorage, CacheStorage, service workers or server caches. */
export function useWorkspaceNavigation(ownerId:string,pathname:string,scope:string,navigating:boolean){
 const router=useRouter(),hasDrafts=useHasLessonDrafts();
 const [,startTransition]=useTransition();
 const previous=useRef(pathname);
 const warmed=useRef(new Map<string,number>());
 const epoch=useRef(0);
 const warm=useCallback((href:string)=>{
  if(!canWarmWorkspace(href)||document.visibilityState!=="visible")return;
  if(!shouldSpeculate((navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection))return;
  const now=Date.now(),prior=warmed.current.get(href);
  if(prior!==undefined&&now-prior<NAVIGATION_CACHE_SECONDS*1000)return;
  warmed.current.set(href,now);
  const current=epoch.current;
  router.prefetch(href,{kind:PrefetchKind.FULL,onInvalidate:()=>{if(epoch.current===current&&warmed.current.get(href)===now)warmed.current.delete(href);}});
 },[router]);
 useEffect(()=>{
  epoch.current++;
  warmed.current.clear();
 },[ownerId,scope]);
 // A tap should issue the navigation itself, never race an extra tree
 // request. Allow a deliberate hover or keyboard pause to warm the route.
 const timerRef=useRef<number|undefined>(undefined);
 const cancel=useCallback(()=>window.clearTimeout(timerRef.current),[]);
 const intent=useCallback((href:string)=>{
  cancel();
  timerRef.current=window.setTimeout(()=>warm(href),80);
 },[warm,cancel]);
 useEffect(()=>cancel,[cancel,pathname,ownerId,scope]);
 // Warm likely destinations in small staggered batches AFTER the initial
 // foreground route is ready. All other workspace links warm on intent.
 useEffect(()=>{
  if(navigating)return;
  let cancelled=false,timer:ReturnType<typeof setTimeout>|undefined,idle:number|undefined;
  // A cold navigation may have consumed the only copy of its source route.
  // Prioritize a return journey, without speculating on parameters or tokens.
  const back=previous.current;
  previous.current=pathname;
  const queue=[...new Set([back,...CORE_WORKSPACES])].filter(href=>href!==pathname&&canWarmWorkspace(href));
  let index=0;
  const next=()=>{
   if(cancelled||index>=queue.length)return;
   // Give an explicit profile selection priority over unrelated pages.
   if(document.querySelector("#workspace-main [data-opening-student]")){
    timer=setTimeout(next,350);return;
   }
   // Cached destinations should not cost a full prefetch slot on every click.
   while(index<queue.length){
    const href=queue[index++];
    const prior=warmed.current.get(href);
    if(prior!==undefined&&Date.now()-prior<NAVIGATION_CACHE_SECONDS*1000)continue;
    warm(href);
    timer=setTimeout(next,260);
    break;
   }
  };
  const ready=()=>{
   if(cancelled)return;
   if(document.querySelector("#workspace-main [data-workspace-loading]:not([hidden])")){
    timer=setTimeout(ready,300);return;
   }
   if("requestIdleCallback" in window)idle=window.requestIdleCallback(next,{timeout:1500});
   else timer=setTimeout(next,300);
  };
  timer=setTimeout(ready,100);
  return ()=>{cancelled=true;if(timer!==undefined)clearTimeout(timer);if(idle!==undefined)window.cancelIdleCallback(idle);};
 },[pathname,scope,warm,navigating]);
 // Returning from another tab (including an MCP/chat session) must not keep
 // an old prefetched snapshot alive. Do not disturb active lesson drafts.
 useEffect(()=>{
  let awayAt:number|null=null;
  const leave=()=>{awayAt??=Date.now();};
  const back=()=>{
   if(document.visibilityState!=="visible"||awayAt===null)return;
   const elapsed=Date.now()-awayAt;awayAt=null;
   if(elapsed<3000||hasDrafts()||document.querySelector("[data-student-draft]"))return;
   epoch.current++;warmed.current.clear();
   startTransition(()=>router.refresh());
  };
  const visibility=()=>document.visibilityState==="hidden"?leave():back();
  window.addEventListener("blur",leave);window.addEventListener("focus",back);
  document.addEventListener("visibilitychange",visibility);
  return()=>{window.removeEventListener("blur",leave);window.removeEventListener("focus",back);document.removeEventListener("visibilitychange",visibility);};
 },[router,hasDrafts,startTransition]);
 // A new identity must never reuse the previous identity's client route cache.
 useEffect(()=>{
  const {data:{subscription}}=createClient().auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||(session?.user.id&&session.user.id!==ownerId)){
    window.location.replace("/login");
   }
  });
  return()=>subscription.unsubscribe();
 },[ownerId]);
 return {warm,intent,cancel};
}
