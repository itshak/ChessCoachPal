import {describe,it,expect,vi} from "vitest";
import {z} from "zod";
import {randomUUID} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {materialLibraryOperations,materialLibraryByName,materialLibraryByRoute} from "@/lib/material-library-operations";
import {dispatchMaterialLibrary} from "@/lib/server/material-library-dispatch";
import {exposedTools,toolScopeByName,runTool} from "@/lib/server/agent-tools";
const teacherId=randomUUID(),id=randomUUID();
describe("closed shared library transport catalogue",()=>{
 it("defines all 24 unique typed operations and unique method/path pairs with exact scopes",()=>{
  expect(materialLibraryOperations).toHaveLength(24);
  expect(materialLibraryByName.size).toBe(24);
  expect(materialLibraryByRoute.size).toBe(24);
  for(const op of materialLibraryOperations){
   const schema=z.toJSONSchema(op.schema) as {type?:string;additionalProperties?:boolean};
   expect(schema.type).toBe("object");
   expect(schema.additionalProperties).toBe(false);
   expect(op.scope).toBe(op.mode==="read"||op.mode==="preview"?"coach:read":"coach:write");
   expect(op.annotations.readOnlyHint).toBe(op.scope==="coach:read");
   expect(op.annotations.openWorldHint).toBe(false);
   expect(op.annotations.idempotentHint).toBe(true);
  }
 });
 it("keeps actual MCP discovery and scope metadata exactly in sync with the shared catalogue",()=>{
  const advertised=exposedTools.filter(t=>t.name.startsWith("ccp_material_library_"));
  expect(advertised).toHaveLength(24);
  for(const op of materialLibraryOperations){
   const tool=advertised.find(t=>t.name===op.name);
   expect(tool).toMatchObject({description:op.description,inputSchema:z.toJSONSchema(op.schema),annotations:op.annotations});
   expect(toolScopeByName.get(op.name)).toBe(op.scope);
  }
 });
 it("checks delegated scope before validation or database work and rejects unknown operations",async()=>{
  const rpc=vi.fn(),db={rpc} as unknown as SupabaseClient;
  const ctx={db,teacherId,scopes:["coach:read"]};
  expect(await dispatchMaterialLibrary(ctx,"ccp_material_library_collection_create",null)).toMatchObject({ok:false,error:{code:"FORBIDDEN"}});
  expect(await dispatchMaterialLibrary(ctx,"ccp_material_library_execute_sql",{})).toMatchObject({ok:false,error:{code:"NOT_FOUND"}});
  expect(await dispatchMaterialLibrary(ctx,"ccp_material_library_collections_list",{teacherId})).toMatchObject({ok:false,error:{code:"INVALID_INPUT"}});
  expect(await runTool(db,teacherId,"ccp_material_library_collections_list",{teacherId},["coach:read"],"test")).toMatchObject({error:{code:"INVALID_INPUT"}});
  expect(await runTool(db,teacherId,"ccp_material_library_collection_create",null,["coach:read"],"test")).toMatchObject({error:{code:"FORBIDDEN"}});
  expect(rpc).not.toHaveBeenCalled();
 });
 it("returns the shared read envelope and forwards nondefault input exactly",async()=>{
  const rpc=vi.fn(async()=>({data:{libraryRevision:7,total:0,snapshotDigest:"a".repeat(64),items:[]},error:null}));
  const db={rpc} as unknown as SupabaseClient;
  expect(await dispatchMaterialLibrary({db,teacherId,scopes:["coach:read"]},"ccp_material_library_materials_list",
   {view:"collection",collectionId:id,descendants:true,includeArchivedCollection:true,archive:"all",kind:"puzzle",query:"Fork",limit:12}))
   .toEqual({ok:true,data:{items:[],nextCursor:null,libraryRevision:7}});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_materials_list",{
   p_view:"collection",p_collection_id:id,p_descendants:true,p_kind:"puzzle",p_query:"Fork",p_archive:"all",
   p_include_archived_collection:true,p_offset:0,p_limit:12});
 });
 it("returns the same exact direct receipt for an authorized write",async()=>{
  const requestId=randomUUID(),receipt={requestId,operation:"membership_add",libraryRevision:8,replayed:false,
   changedCollections:0,addedMemberships:1,removedMemberships:0,collectionIds:[id],materialIds:[id]};
  const rpc=vi.fn(async()=>({data:receipt,error:null})),db={rpc} as unknown as SupabaseClient;
  expect(await dispatchMaterialLibrary({db,teacherId,scopes:["coach:write"]},"ccp_material_library_membership_add",
   {requestId,expectedLibraryRevision:7,collectionId:id,materialId:id})).toEqual({ok:true,data:receipt});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_material_library_membership_add",{
   p_request_id:requestId,p_expected_revision:7,p_collection_id:id,p_material_id:id});
 });
});
