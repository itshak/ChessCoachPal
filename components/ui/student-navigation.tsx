"use client";

import {createContext,startTransition,useCallback,useContext,useLayoutEffect,useOptimistic,useRef,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useLocale,useTranslations} from "next-intl";
import {StudentInitials} from "@/components/teacher/StudentInitials";
import {DayStamp} from "@/components/teacher/DayStamp";
import {LibraryIcon} from "@/components/teacher/LibraryIcon";
import {ArkButton} from "./ark-controls";
import {RouteMasterDetail} from "./workspace-layout";
import {OpeningStudent,type KnownStudent} from "./opening-student";
import {toLocalDateString} from "@/lib/schedule";

export type StudentSource={
 row:KnownStudent;
 peers?:KnownStudent[];
 lesson?:{title:string;start:string;zone:string;minutes:number};
};
type Pending=StudentSource&{back:string};
const Navigation=createContext<((source:StudentSource)=>void)|null>(null);
export const useOpenStudent=()=>useContext(Navigation);

// Keep the current route mounted. Only the already-displayed, owner-scoped
// roster and lesson may appear until the destination verifies the student.
export function useStudentNavigation(scope:string,children:ReactNode){
 const router=useRouter();
 const [selection,select]=useOptimistic<(Pending&{scope:string})|null>(null);
 const pending=selection?.scope===scope?selection:null;
 const open=useCallback((source:StudentSource)=>{
  const back=location.pathname+location.search+location.hash;
  startTransition(()=>{
   select({...source,back,scope});
   router.push("/students/"+encodeURIComponent(source.row.id));
  });
 },[router,select,scope]);
 const workspace=<Navigation.Provider value={open}>
  {children}
  {pending&&<StudentPreview source={pending} open={open}/>}
 </Navigation.Provider>;
 return {opening:!!pending,workspace};
}

function StudentPreview({source,open}:{source:Pending;open:(source:StudentSource)=>void}){
 const {row,lesson,back}=source;
 const people=source.peers?.length?source.peers:[row];
 const st=useTranslations("students"),t=useTranslations("calendar"),locale=useLocale();
 const root=useRef<HTMLDivElement>(null);
 const currentPage="page" as const;
 useLayoutEffect(()=>{
  window.scrollTo({top:0,behavior:"instant"});
  root.current?.focus({preventScroll:true});
 },[row.id]);
 return <div ref={root} className="ccp-student-workspace ccp-student-arrival" tabIndex={-1}>
  <RouteMasterDetail compactToggle masterLabel={st("title")} detailLabel={st("profile")} mobileDetail
   backHref={back} showMobileBack={false}
   master={<div className="sd-directory">
    <div className="arrival-heading"><LibraryIcon name="people"/>{st("title")}</div>
    <div className="sd-rows">
     {people.map(person=><ArkButton key={person.id} type="button" className="ccp-student-link"
      aria-current={person.id===row.id?currentPage:undefined} onClick={()=>{if(person.id!==row.id)open({...source,row:person});}}>
      <StudentInitials name={person.name}/><strong><bdi dir="auto">{person.name}</bdi></strong>
      <LibraryIcon name="next"/>
     </ArkButton>)}
    </div>
   </div>}
   detail={<OpeningStudent row={row} href={"/students/"+row.id} back={back}>
    {lesson&&<div className="arrival-lesson">
     <DayStamp date={toLocalDateString(new Date(lesson.start),lesson.zone)} locale={locale}/>
     <strong><bdi dir="auto">{lesson.title}</bdi></strong>
     <span><LibraryIcon name="clock"/><bdi>{new Intl.DateTimeFormat(locale,{timeZone:lesson.zone,hour:"2-digit",minute:"2-digit"}).format(new Date(lesson.start))}</bdi></span>
     <span><LibraryIcon name="timer"/>{t("minuteShort",{count:lesson.minutes})}</span>
    </div>}
   </OpeningStudent>}/>
 </div>;
}
