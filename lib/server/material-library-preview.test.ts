import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {previewMaterialLibrary} from "@/lib/server/material-library-preview";
import {libraryPublicPlanSchema} from "@/lib/material-library-preview-contract";
import {randomUUID} from "node:crypto";
import {projectLibraryPlan} from "@/lib/server/material-library-preview";
const root=randomUUID(),child=randomUUID(),destination=randomUUID(),fresh=randomUUID(),material=randomUUID();
const rows=[
 {id:root,parent_id:null,name:"Course",archived_at:null},
 {id:child,parent_id:root,name:"Endgames",archived_at:null},
 {id:destination,parent_id:null,name:"Advanced",archived_at:null},
];
const header={libraryRevision:8,affectedCollections:2,affectedMemberships:3};
describe("bounded material library review projection",()=>{
 it("projects every affected subtree path for a move without changing the source tree",()=>{
  const p=projectLibraryPlan({...header,operation:"collection_move",collectionId:root,parentId:destination,
   rootName:null,collectionIds:[child,root],descendantRenames:[]},rows);
  expect(p.previewChanges).toEqual([
   {type:"move",collectionId:root,parentId:destination,previousPath:["Course"],resultingPath:["Advanced","Course"]},
   {type:"path_change",collectionId:child,causeCollectionId:root,previousPath:["Course","Endgames"],resultingPath:["Advanced","Course","Endgames"]},
  ]);
  expect(rows[0].parent_id).toBeNull();
 });
 it("projects exact restored root and descendant renames, not prior or invented IDs",()=>{
  const p=projectLibraryPlan({...header,operation:"collection_restore",collectionId:root,parentId:null,
   rootName:"New course",collectionIds:[root,child],descendantRenames:[{id:child,name:"Rook endings"}]},rows);
  expect(p.previewChanges[1]).toEqual({type:"restore",collectionId:child,previousPath:["Course","Endgames"],resultingPath:["New course","Rook endings"]});
 });
 it("uses ordered SQL actions for mixed edits and excludes ineffective membership changes",()=>{
  const p=projectLibraryPlan({...header,operation:"restructure",added:1,removed:0,actions:[
   {type:"create",collectionId:fresh,parentId:child,name:"Lucena"},
   {type:"rename",collectionId:child,name:"Rook endings"},
   {type:"add",collectionId:fresh,materialId:material,effective:true},
   {type:"remove",collectionId:fresh,materialId:material,effective:false},
  ]},rows);
  expect(p.previewChanges).toHaveLength(4);
  expect(p.previewChanges[2]).toMatchObject({type:"path_change",collectionId:fresh,causeCollectionId:child,previousPath:["Course","Endgames","Lucena"],resultingPath:["Course","Rook endings","Lucena"]});
  expect(p.previewChanges[3]).toMatchObject({type:"add",collectionId:fresh,materialId:material,resultingPath:["Course","Rook endings","Lucena"]});
  expect(p.added).toBe(1);
 });
 it("uses parent-first exact template IDs and marks large archive summaries explicitly partial",()=>{
  const template=projectLibraryPlan({...header,operation:"template_apply",nodes:[
   {id:fresh,parentId:destination,name:"Practice"},{id:material,parentId:fresh,name:"Tactics"},
  ]},rows);
  expect(template.previewChanges[1]).toMatchObject({type:"create",collectionId:material,resultingPath:["Advanced","Practice","Tactics"]});
  const leaves=Array.from({length:100},(_,i)=>({id:randomUUID(),parent_id:root,name:"Child "+i,archived_at:null}));
  const archive=projectLibraryPlan({...header,operation:"collection_archive",affectedCollections:101,collectionId:root,
   parentId:null,rootName:null,collectionIds:[root,...leaves.map(n=>n.id)],descendantRenames:[]},[...rows,...leaves]);
  expect(archive.previewChanges).toHaveLength(100);
  expect(archive.moreChanges).toBe(true);
  expect(archive.affectedCollections).toBe(101);
 });
 it("fails closed on missing paths and invalid cycles",()=>{
  expect(()=>projectLibraryPlan({...header,operation:"collection_move",collectionId:root,parentId:child,
   rootName:null,collectionIds:[root,child],descendantRenames:[]},rows)).toThrow("RETRYABLE_CONFLICT");
  expect(()=>projectLibraryPlan({...header,operation:"template_apply",nodes:[{id:fresh,parentId:randomUUID(),name:"Missing"}]},rows)).toThrow("RETRYABLE_CONFLICT");
 });
});

describe("noncommittable name-conflict previews",()=>{
 const owner=randomUUID();
 const review={operation:"collection_move",input:{id:root,parentId:destination,beforeId:null,expectedLibraryRevision:8}} as const;
 function stub(details:string,revision=8){
  const rpc=vi.fn(async()=>({data:null,error:{code:"23505",message:"NAME_CONFLICT",details}}));
  const maybeSingle=vi.fn(async()=>({data:{revision},error:null}));
  const eq=vi.fn(()=>({maybeSingle})),select=vi.fn(()=>({eq})),from=vi.fn(()=>({select}));
  return {db:{rpc,from} as unknown as SupabaseClient,rpc};
 }
 it("returns only a validated exact path and no executable token",async()=>{
  const {db,rpc}=stub(JSON.stringify({libraryConflictPath:["Advanced","Course"]}));
  const result=await previewMaterialLibrary(db,owner,review);
  expect(result).toMatchObject({committable:false,token:null,expiresAt:null,libraryRevision:8,
   conflicts:[{code:"NAME_CONFLICT",path:["Advanced","Course"]}],previewChanges:[]});
  expect(libraryPublicPlanSchema.safeParse({...result,token:"should-not-exist"}).success).toBe(false);
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("does not leak arbitrary SQL details and rejects revision drift",async()=>{
  await expect(previewMaterialLibrary(stub("foreign private details").db,owner,review))
   .rejects.toMatchObject({code:"NAME_CONFLICT",message:"NAME_CONFLICT",conflictPath:undefined});
  await expect(previewMaterialLibrary(stub(JSON.stringify({libraryConflictPath:["Advanced","Course"]}),9).db,owner,review))
   .rejects.toMatchObject({code:"STALE_PREVIEW"});
 });
});
