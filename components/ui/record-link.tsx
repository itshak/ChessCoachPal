"use client";

import {useOpenStudent,type StudentSource} from "./student-navigation";
import Link,{useLinkStatus} from "next/link";
import {useCallback,useEffect,useRef,useState,type ComponentProps} from "react";
import {useRouter} from "next/navigation";
import {PrefetchKind} from "next/dist/client/components/router-reducer/router-reducer-types";
import {useTranslations} from "next-intl";
import {shouldSpeculate} from "@/lib/navigation-performance";

function canWarm(){
 const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
 return document.visibilityState==="visible"&&shouldSpeculate(connection);
}

// Start one likely learner read while the teacher is approaching a lesson.
// A sweep across a calendar must not enqueue every learner on the way.
export function useStudentIntent(){
 const router=useRouter();
 const timer=useRef<number|undefined>(undefined);
 const cancel=useCallback(()=>window.clearTimeout(timer.current),[]);
 useEffect(()=>cancel,[cancel]);
 const prime=useCallback((id:string)=>{
  if(canWarm())router.prefetch("/students/"+encodeURIComponent(id),{kind:PrefetchKind.FULL});
 },[router]);
 const start=useCallback((id?:string,delay=95)=>{
  cancel();
  if(!id||!canWarm())return;
  const warm=()=>prime(id);
  if(delay===0)warm();
  else timer.current=window.setTimeout(warm,delay);
 },[prime,cancel]);
 return {start,cancel,prime};
}

type Props=Omit<ComponentProps<typeof Link>,"prefetch"|"href">&{href:string;rank?:number;student?:StudentSource};
function Progress(){
 const {pending}=useLinkStatus();
 const common=useTranslations("common");
 return pending?<span className="ccp-record-progress" role="status"><span className="sr-only">{common("loading")}</span></span>:null;
}

// For explicit read-only record links. Next owns deduplication, refresh and
// eviction. Never retain a second copy of a learner record in client storage.
export function RecordLink({rank,children,href,student,...props}:Props){
 const open=useOpenStudent();
 const ref=useRef<HTMLAnchorElement>(null);
 const [ready,setReady]=useState<string|null>(null);
 const arm=useCallback(()=>{
  if(canWarm())setReady(href);
 },[href]);
 useEffect(()=>{
  const target=ref.current;
  if(!target||rank===undefined||rank>=4||ready===href)return;
  let timer:number|undefined;
  const observer=new IntersectionObserver(([entry])=>{
   window.clearTimeout(timer);
   if(entry?.isIntersecting)timer=window.setTimeout(arm,rank*240);
  });
  observer.observe(target);
  return ()=>{observer.disconnect();window.clearTimeout(timer);};
 },[arm,href,rank,ready]);
 return <Link {...props} ref={ref} href={href} prefetch={ready===href} data-record-link=""
  onNavigate={event=>{
   if(!open||!student||href!=="/students/"+student.row.id)return;
   event.preventDefault();
   open(student);
  }}
  onPointerEnter={arm} onFocus={arm} onPointerDown={arm}>{children}<Progress/></Link>;
}
