import {afterEach,describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {readMaterialLibrary} from "@/lib/server/material-library-reads";
import {LIBRARY_CURSOR_TTL_MS} from "@/lib/server/material-library-cursor";
const owner=randomUUID(),id=randomUUID(),other=randomUUID(),now=1800000000000;
const digest="a".repeat(64);
const collection=(x:string)=>({id:x,parentId:null,name:"Endgames",description:"",sortOrder:0,
 revision:1,archivedAt:null,path:["Endgames"],childCount:0,directActiveMaterialCount:1});
const page=(items:unknown[],total=2,snapshotDigest=digest,libraryRevision=3)=>({items,total,snapshotDigest,libraryRevision});
function stub(data:unknown,error:null|{code:string;message:string}=null){
 const rpc=vi.fn(async()=>({data,error}));return {db:{rpc} as unknown as SupabaseClient,rpc};
}
const request={operation:"collections_list",input:{limit:1,query:"Endgames"}} as const;
afterEach(()=>vi.unstubAllEnvs());
function key(){vi.stubEnv("TOKEN_ENCRYPTION_KEY","1".repeat(64));}
describe("shared material library read pagination",()=>{
 it("uses the full matching result count to sign a continuation, preserves filters and ends explicitly",async()=>{
  key();const first=stub(page([collection(id)]));
  const p=await readMaterialLibrary(first.db,owner,request,now);
  expect(first.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_collections_list",{
   p_parent_id:null,p_filter_parent:false,p_include_archived:false,p_query:"Endgames",p_offset:0,p_limit:1});
  expect(p).toMatchObject({items:[collection(id)],libraryRevision:3,nextCursor:expect.any(String)});
  if(!p||!("nextCursor" in p)||!p.nextCursor)throw Error("missing cursor");
  const next=stub(page([collection(other)]));
  const result=await readMaterialLibrary(next.db,owner,{...request,input:{...request.input,cursor:p.nextCursor}},now+1);
  expect(result).toMatchObject({items:[collection(other)],nextCursor:null});
  expect(next.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_collections_list",{
   p_parent_id:null,p_filter_parent:false,p_include_archived:false,p_query:"Endgames",p_offset:1,p_limit:1});
 });
 it("rejects foreign, altered-filter, expired, and changed snapshot cursors",async()=>{
  key();const p=await readMaterialLibrary(stub(page([collection(id)])).db,owner,request,now);
  if(!p||!("nextCursor" in p)||!p.nextCursor)throw Error("missing cursor");
  const input={...request.input,cursor:p.nextCursor},next={...request,input};
  const fake=stub(page([collection(other)],2,"b".repeat(64)));
  await expect(readMaterialLibrary(fake.db,other,next,now)).rejects.toMatchObject({code:"STALE_CURSOR"});
  await expect(readMaterialLibrary(fake.db,owner,{...next,input:{...input,query:"Other"}},now)).rejects.toMatchObject({code:"STALE_CURSOR"});
  await expect(readMaterialLibrary(fake.db,owner,next,now+LIBRARY_CURSOR_TTL_MS)).rejects.toMatchObject({code:"STALE_CURSOR"});
  expect(fake.rpc).not.toHaveBeenCalled();
  await expect(readMaterialLibrary(fake.db,owner,next,now+1)).rejects.toMatchObject({code:"STALE_CURSOR"});
  const changed=stub(page([collection(other)],2,digest,4));
  await expect(readMaterialLibrary(changed.db,owner,next,now+1)).rejects.toMatchObject({code:"STALE_CURSOR"});
 });
 it("distinguishes root browsing, explicit parent and ambiguous resolution across pages",async()=>{
  key();const root=stub(page([],0));
  await readMaterialLibrary(root.db,owner,{operation:"collections_list",input:{}},now);
  expect(root.rpc).toHaveBeenCalledWith("ccp_material_library_collections_list",{
   p_parent_id:null,p_filter_parent:true,p_include_archived:false,p_query:null,p_offset:0,p_limit:30});
  const match=stub(page([collection(id)]));
  const p=await readMaterialLibrary(match.db,owner,{operation:"collection_resolve",input:{ref:{name:"Endgames"},limit:1}},now);
  expect(p).toMatchObject({resolution:"ambiguous",matches:[collection(id)],nextCursor:expect.any(String)});
 });
 it("forwards archive and descendant filters, rejects noncollection filters and hidden truncation",async()=>{
  const s=stub(page([],0));
  await readMaterialLibrary(s.db,owner,{operation:"materials_list",input:{view:"collection",collectionId:id,
   descendants:true,includeArchivedCollection:true,archive:"all",kind:"puzzle",query:"fork"}},now);
  expect(s.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_materials_list",{
   p_view:"collection",p_collection_id:id,p_descendants:true,p_kind:"puzzle",p_query:"fork",p_archive:"all",
   p_include_archived_collection:true,p_offset:0,p_limit:30});
  await expect(readMaterialLibrary(s.db,owner,{operation:"materials_list",input:{view:"all",descendants:false}},now))
   .rejects.toMatchObject({code:"INVALID_INPUT"});
  await expect(readMaterialLibrary(stub(page([],2)).db,owner,request,now)).rejects.toMatchObject({code:"RETRYABLE_CONFLICT"});
 });
 it("exports only confirmed, validated library-v1 rows and includes snapshot digest",async()=>{
  const row={type:"membership",collectionSourceId:id,materialSourceId:other};
  const s=stub(page([row],1));
  expect(await readMaterialLibrary(s.db,owner,{operation:"export_page",input:{format:"library-v1",confirmed:true}},now))
   .toEqual({format:"library-v1",items:[row],libraryRevision:3,nextCursor:null,snapshotDigest:digest});
  expect(s.rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_export_page",{p_confirmed:true,p_offset:0,p_limit:30});
 });
});
