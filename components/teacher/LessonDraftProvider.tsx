"use client";
import {createContext,useContext,useEffect,useState,useCallback,type ReactNode} from "react";

export type LessonDecision={studentId:string;status:""|"present"|"absent"|"late"|"excused";note:string;expectedUpdatedAt:string|null};
export type InstructorServiceChoice="keep"|"unknown"|"worked"|"available"|"not_performed";
export type RecordingMaterial={materialId:string;title:string;learners:{studentId:string;note:string}[]};
export type LessonDraft={revision:string;decisions:Record<string,LessonDecision>;lessonNote:string;
 multiMaterials?:RecordingMaterial[];
 guideIndex?:number|null;
 instructor?:{outcome:InstructorServiceChoice;note:string};
 material?:{enabled:boolean;query:string;choices:{materials:{id:string;title:string}[];total:number}|null;id:string;taught:string[]}};
type Drafts=Map<string,LessonDraft>;
type WorkspaceDrafts=Map<string,Drafts>;
const DraftContext=createContext<WorkspaceDrafts|null>(null);

/** Lives only in the authenticated teacher layout (keyed by owner). No browser
 * storage, server writes, reusable approval, or retained provider secrets. */
export function LessonDraftProvider({children}:{children:ReactNode}){
 const [scopes]=useState<WorkspaceDrafts>(()=>new Map());
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{
   if([...scopes.values()].some(drafts=>drafts.size>0)){event.preventDefault();event.returnValue="";}
  };
  window.addEventListener("beforeunload",warn);
  return()=>window.removeEventListener("beforeunload",warn);
 },[scopes]);
 return <DraftContext.Provider value={scopes}>{children}</DraftContext.Provider>;
}
export function useLessonDrafts(scope:string){
 const scopes=useContext(DraftContext);
 const [fallback]=useState<Drafts>(()=>new Map());
 // Only accessed in effects/handlers; scopes are isolated by mode and venue.
 return useCallback(():Drafts=>{
  if(!scopes)return fallback;
  let drafts=scopes.get(scope);
  if(!drafts){drafts=new Map();scopes.set(scope,drafts);}
  return drafts;
 },[scopes,scope,fallback]);
}

/** Scope changes warn when a pending lesson draft exists. This is only a
 * presentation safeguard; canonical writes still use their own review tokens. */
export function useHasLessonDrafts(){
 const scopes=useContext(DraftContext);
 return useCallback(()=>scopes!==null&&[...scopes.values()].some(drafts=>drafts.size>0),[scopes]);
}
