"use client";
import {createContext} from "react";
import {MaterialReadCache} from "./material-read-cache";
import {libraryCall,type LibraryMaterialSummary,type LibraryCollection,type Page} from "./material-library-client";
import type {summarizeMaterialUse} from "./material-aggregate";

export type RootDirectory={materials:Page<LibraryMaterialSummary>;folders:Page<LibraryCollection>;loadedAt:number};
export const MaterialReads=createContext<MaterialReadCache|null>(null);
export const folderKey=(parentId:string|null)=>"folders:"+(parentId??"root");
export const directoryKey=(parentId:string|null)=>"files:"+(parentId??"root");
export const membershipKey=(id:string)=>"membership:"+id;
export function placements(cache:MaterialReadCache,id:string){
 return cache.read(membershipKey(id),()=>libraryCall<Page<LibraryCollection>>("memberships_list",{materialId:id,includeArchived:true,limit:30}));
}
export const usageKey=(id:string,workplace:string|null,offset:number)=>JSON.stringify(["usage",id,workplace,offset]);
export const usagePageSize=6;
export function activity(cache:MaterialReadCache,id:string,workplace:string|null,offset=0){
 return cache.read(usageKey(id,workplace,offset),async()=>{
  const params=new URLSearchParams({materialId:id,aggregate:"true",usage:"true",offset:String(offset),limit:String(usagePageSize)});
  if(workplace)params.set("workplaceId",workplace);
  const response=await fetch("/api/coaching/materials?"+params,{cache:"no-store"});
  if(!response.ok)throw Error("usage");
  const {usage}=await response.json();
  if(!usage||!Array.isArray(usage.people)||!Array.isArray(usage.sessions))throw Error("usage");
  return usage as ReturnType<typeof summarizeMaterialUse>;
 });
}
