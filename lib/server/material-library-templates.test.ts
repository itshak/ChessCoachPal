import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {libraryStarterTemplates} from "@/lib/material-library-templates";
import {libraryTemplatePreviewSchema} from "@/lib/material-library-review-contract";
import {readMaterialLibrary} from "@/lib/server/material-library-reads";
const owner=randomUUID(),material=randomUUID(),collection=randomUUID();
describe("optional localized starter structures",()=>{
 it("ships three distinct versioned definitions with consistent keys and valid ordered parent trees in every locale",()=>{
  const en=libraryStarterTemplates("en");
  for(const locale of ["en","he","ru"] as const){
   const definitions=libraryStarterTemplates(locale);
   expect(definitions.map(t=>t.id)).toEqual(["topics","levels","course"]);
   for(const [i,t] of definitions.entries()){
    expect(t.version).toBe(1);
    expect(t.nodes.map(n=>[n.key,n.parentKey,n.order])).toEqual(en[i].nodes.map(n=>[n.key,n.parentKey,n.order]));
    const seen=new Set<string>(),orders=new Map<string|null,number>();
    for(const n of t.nodes){
     expect(seen.has(n.key)).toBe(false);
     if(n.parentKey!==null)expect(seen.has(n.parentKey)).toBe(true);
     expect(n.order).toBe(orders.get(n.parentKey)??0);
     orders.set(n.parentKey,n.order+1);seen.add(n.key);
    }
    expect(libraryTemplatePreviewSchema.safeParse({templateId:t.id,version:t.version,locale,
     parentId:null,nodes:t.nodes,expectedLibraryRevision:0}).success).toBe(true);
    if(locale!=="en")expect(t.title).not.toBe(en[i].title);
   }
  }
 });
 it("returns independent editable copies; omission is explicit and never alters the published template",()=>{
  const first=libraryStarterTemplates("en");
  first[0].nodes[0].name="Custom";
  first[0].nodes.pop();
  expect(libraryStarterTemplates("en")[0].nodes[0].name).toBe("Openings");
  expect(libraryStarterTemplates("en")[0].nodes.length).toBeGreaterThan(first[0].nodes.length);
 });
 it("defaults to teacher locale and reads the library revision without writing any defaults",async()=>{
  const maybeSingle=vi.fn().mockResolvedValueOnce({data:{preferred_locale:"he"},error:null})
   .mockResolvedValueOnce({data:{revision:4},error:null});
  const eq=vi.fn((_column:string,_value:string)=>({maybeSingle})),select=vi.fn((_fields:string)=>({eq})),from=vi.fn((_table:string)=>({select}));
  const db={from} as unknown as SupabaseClient;
  const result=await readMaterialLibrary(db,owner,{operation:"templates_list",input:{}});
  expect(result).toEqual({templates:libraryStarterTemplates("he"),libraryRevision:4});
  expect(from.mock.calls).toEqual([["teachers"],["material_library_state"]]);
  expect(eq.mock.calls).toEqual([["id",owner],["teacher_id",owner]]);
 });
});
describe("classification suggestions",()=>{
 it("forwards bounded metadata request and validates returned candidate paths and order",async()=>{
  const result={libraryRevision:4,items:[{materialId:material,candidates:[{collectionId:collection,path:["Endgames","Lucena"],
    reason:"Collection name matches the material title."}],uncategorizedAllowed:true}]};
  const rpc=vi.fn(async()=>({data:result,error:null})),db={rpc} as unknown as SupabaseClient;
  const actual=await readMaterialLibrary(db,owner,{operation:"classification_suggest",input:{materialIds:[material],context:"rook",limit:1}});
  expect(actual).toEqual(result);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_classification_suggest",{p_material_ids:[material],p_context:"rook",p_limit:1});
 });
 it("rejects duplicate IDs before SQL and fails closed for unsolicited or malformed suggestions",async()=>{
  const rpc=vi.fn(async()=>({data:{libraryRevision:0,items:[{materialId:randomUUID(),candidates:[],uncategorizedAllowed:true}]},error:null}));
  const db={rpc} as unknown as SupabaseClient;
  await expect(readMaterialLibrary(db,owner,{operation:"classification_suggest",input:{materialIds:[material,material]}}))
   .rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(rpc).not.toHaveBeenCalled();
  await expect(readMaterialLibrary(db,owner,{operation:"classification_suggest",input:{materialIds:[material]}}))
   .rejects.toMatchObject({code:"RETRYABLE_CONFLICT"});
 });
});
