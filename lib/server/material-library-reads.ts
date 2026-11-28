import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {libraryRevision,LIBRARY_REVIEW_LIMIT} from "@/lib/material-library-review-contract";
import {libraryReadRequestSchema,libraryCollectionSchema,libraryMaterialSummarySchema,libraryExportRowSchema,
 libraryLocale,librarySuggestionResultSchema,type LibraryReadRequest} from "@/lib/material-library-read-contract";
import {MaterialLibraryError} from "@/lib/server/material-library-mutations";
import {libraryStarterTemplates} from "@/lib/material-library-templates";
import {libraryFilterDigest,openLibraryCursor,sealLibraryCursor} from "@/lib/server/material-library-cursor";
type Db=SupabaseClient;
const fail=(code:ConstructorParameters<typeof MaterialLibraryError>[0],status:number):never=>{throw new MaterialLibraryError(code,status);};
const header=z.object({libraryRevision,total:z.number().int().min(0).max(102000),
 snapshotDigest:z.string().regex(/^[0-9a-f]{64}$/),items:z.array(z.unknown()).max(100)}).strict();
async function pageRpc<T>(db:Db,owner:string,name:string,filters:Record<string,unknown>,
 page:{limit:number;cursor?:string},itemSchema:z.ZodType<T>,now:number){
 const filter=libraryFilterDigest([name,filters,page.limit]);
 const cursor=page.cursor?openLibraryCursor(page.cursor,owner,filter,now):null;
 const offset=cursor?.offset??0;
 const {data,error}=await db.rpc(name,{...filters,p_offset:offset,p_limit:page.limit});
 if(error){
  if(error.message==="NOT_FOUND")return fail("NOT_FOUND",404);
  if(error.message==="UNAUTHENTICATED")return fail("UNAUTHENTICATED",401);
  if(error.message==="LIMIT_EXCEEDED")return fail("LIMIT_EXCEEDED",413);
  if(error.message==="CONFIRMATION_REQUIRED")return fail("CONFIRMATION_REQUIRED",400);
  if(error.code==="22023")return fail("INVALID_INPUT",400);
  if(error.code==="42501")return fail("FORBIDDEN",403);
  return fail("RETRYABLE_CONFLICT",503);
 }
 if(Buffer.byteLength(JSON.stringify(data),"utf8")>LIBRARY_REVIEW_LIMIT)return fail("LIMIT_EXCEEDED",413);
 const parsed=header.safeParse(data);
 if(!parsed.success)return fail("RETRYABLE_CONFLICT",503);
 const h=parsed.data;
 if(cursor&&(cursor.revision!==h.libraryRevision||cursor.snapshot!==h.snapshotDigest))return fail("STALE_CURSOR",409);
 if(h.items.length!==Math.min(page.limit,Math.max(0,h.total-offset)))return fail("RETRYABLE_CONFLICT",503);
 const items=z.array(itemSchema).safeParse(h.items);
 if(!items.success)return fail("RETRYABLE_CONFLICT",503);
 const nextOffset=offset+items.data.length;
 const nextCursor=nextOffset<h.total?sealLibraryCursor(owner,filter,h.libraryRevision,h.snapshotDigest,nextOffset,now):null;
 return {items:items.data,nextCursor,libraryRevision:h.libraryRevision,total:h.total,snapshotDigest:h.snapshotDigest};
}
function publicPage<T>(page:{items:T[];nextCursor:string|null;libraryRevision:number}){
 return {items:page.items,nextCursor:page.nextCursor,libraryRevision:page.libraryRevision};
}
export async function readMaterialLibrary(db:Db,owner:string,raw:LibraryReadRequest,now=Date.now()){
 if(Buffer.byteLength(JSON.stringify(raw),"utf8")>LIBRARY_REVIEW_LIMIT)return fail("LIMIT_EXCEEDED",413);
 const parsed=libraryReadRequestSchema.safeParse(raw);
 if(!parsed.success)return fail("INVALID_INPUT",400);
 const r=parsed.data;
 switch(r.operation){
 case "collections_list":{
  const a=r.input;
  return publicPage(await pageRpc(db,owner,"ccp_material_library_collections_list",{
   p_parent_id:a.parentId??null,p_filter_parent:a.parentId!==undefined||!a.query?.trim(),
   p_include_archived:a.includeArchived,p_query:a.query?.trim()||null},a,libraryCollectionSchema,now));
 }
 case "collection_get":{
  const {data,error}=await db.rpc("ccp_material_library_collection_get",{p_id:r.input.id});
  if(error){
   if(error.message==="NOT_FOUND")return fail("NOT_FOUND",404);
   if(error.message==="UNAUTHENTICATED")return fail("UNAUTHENTICATED",401);
   return fail("RETRYABLE_CONFLICT",503);
  }
  const p=header.safeParse(data);
  if(!p.success||p.data.total!==1||p.data.items.length!==1)return fail("RETRYABLE_CONFLICT",503);
  const c=libraryCollectionSchema.safeParse(p.data.items[0]);
  if(!c.success||c.data.id.toLowerCase()!==r.input.id.toLowerCase())return fail("RETRYABLE_CONFLICT",503);
  return {collection:c.data,libraryRevision:p.data.libraryRevision};
 }
 case "collection_resolve":{
  const a=r.input,ref=a.ref;
  const p=await pageRpc(db,owner,"ccp_material_library_collection_resolve",{
   p_id:"id" in ref?ref.id:null,p_path:"path" in ref?ref.path:null,p_name:"name" in ref?ref.name:null,
   p_include_archived:a.includeArchived},a,libraryCollectionSchema,now);
  return {matches:p.items,resolution:p.total===0?"missing":p.total===1?"unique":"ambiguous",
   nextCursor:p.nextCursor,libraryRevision:p.libraryRevision};
 }
 case "memberships_list":{
  const a=r.input;
  return publicPage(await pageRpc(db,owner,"ccp_material_library_memberships_list",{
   p_material_id:a.materialId,p_include_archived:a.includeArchived},a,libraryCollectionSchema,now));
 }
 case "materials_list":{
  const a=r.input;
  return publicPage(await pageRpc(db,owner,"ccp_material_library_materials_list",{
   p_view:a.view,p_collection_id:a.collectionId??null,p_descendants:a.descendants??false,p_kind:a.kind??null,
   p_query:a.query?.trim()||null,p_archive:a.archive,p_include_archived_collection:a.includeArchivedCollection??false},a,libraryMaterialSummarySchema,now));
 }
 case "templates_list":{
  const {data:profile,error:profileError}=await db.from("teachers").select("preferred_locale").eq("id",owner).maybeSingle();
  if(profileError)return fail("RETRYABLE_CONFLICT",503);
  if(!profile)return fail("UNAUTHENTICATED",401);
  const locale=libraryLocale.safeParse(profile.preferred_locale);
  const selected=r.input.locale??(locale.success?locale.data:"en");
  const {data,error}=await db.from("material_library_state").select("revision").eq("teacher_id",owner).maybeSingle();
  if(error)return fail("RETRYABLE_CONFLICT",503);
  const revision=libraryRevision.safeParse(data?.revision??0);
  if(!revision.success)return fail("RETRYABLE_CONFLICT",503);
  return {templates:libraryStarterTemplates(selected),libraryRevision:revision.data};
 }
 case "classification_suggest":{
  const a=r.input;
  const {data,error}=await db.rpc("ccp_material_library_classification_suggest",{
   p_material_ids:a.materialIds,p_context:a.context??null,p_limit:a.limit});
  if(error){
   if(error.message==="NOT_FOUND")return fail("NOT_FOUND",404);
   if(error.message==="UNAUTHENTICATED")return fail("UNAUTHENTICATED",401);
   if(error.code==="22023")return fail("INVALID_INPUT",400);
   return fail("RETRYABLE_CONFLICT",503);
  }
  if(Buffer.byteLength(JSON.stringify(data),"utf8")>LIBRARY_REVIEW_LIMIT)return fail("LIMIT_EXCEEDED",413);
  const result=librarySuggestionResultSchema.safeParse(data);
  if(!result.success||result.data.items.length!==a.materialIds.length||
    result.data.items.some((item,i)=>item.materialId.toLowerCase()!==a.materialIds[i].toLowerCase()||
     item.candidates.length>a.limit||new Set(item.candidates.map(c=>c.collectionId)).size!==item.candidates.length))
   return fail("RETRYABLE_CONFLICT",503);
  return result.data;
 }
 case "export_page":{
  const a=r.input;
  const p=await pageRpc(db,owner,"ccp_material_library_export_page",{p_confirmed:true},a,libraryExportRowSchema,now);
  return {format:a.format,...publicPage(p),snapshotDigest:p.snapshotDigest};
 }
 }
}
