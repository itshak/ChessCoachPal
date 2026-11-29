import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {
 libraryDirectMutationSchema,libraryReviewedPayloadSchema,libraryReceiptSchema,libraryRevision,libraryName,LIBRARY_REVIEW_LIMIT,
 type LibraryDirectMutation,type LibraryReviewedPayload,type LibraryReviewCommit,type LibraryReceipt,
} from "@/lib/material-library-review-contract";
import {inspectLibraryPreview,sealLibraryPreview,LibraryPreviewError} from "@/lib/server/material-library-preview-token";

type Db=SupabaseClient;
type Operation=LibraryReceipt["operation"];
type Rpc={name:string;args:Record<string,unknown>};
export type LibraryErrorCode="INVALID_INPUT"|"UNAUTHENTICATED"|"FORBIDDEN"|"NOT_FOUND"|"NAME_CONFLICT"|
 "CYCLE"|"DEPTH_EXCEEDED"|"LIMIT_EXCEEDED"|"ARCHIVED_TARGET"|"STALE_REVISION"|"STALE_CURSOR"|"STALE_PREVIEW"|
 "PREVIEW_EXPIRED"|"CONFIRMATION_REQUIRED"|"IDEMPOTENCY_CONFLICT"|"RETRYABLE_CONFLICT";
export class MaterialLibraryError extends Error {
 constructor(public code:LibraryErrorCode,public status:number,message=code,public conflictPath?:string[]){super(message);}
}
const fail=(code:LibraryErrorCode,status:number):never=>{throw new MaterialLibraryError(code,status);};
const errors:Partial<Record<LibraryErrorCode,number>>={
 INVALID_INPUT:400,UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,NAME_CONFLICT:409,CYCLE:409,
 DEPTH_EXCEEDED:409,LIMIT_EXCEEDED:413,ARCHIVED_TARGET:409,STALE_REVISION:409,STALE_PREVIEW:409,
 PREVIEW_EXPIRED:409,CONFIRMATION_REQUIRED:400,IDEMPOTENCY_CONFLICT:409,RETRYABLE_CONFLICT:503,
};
function sqlError(error:{code?:string;message:string;details?:string|null}):never {
 // Exact known domain identifiers only. Never return SQL strings, foreign IDs,
 // table names, constraint details or server exception context to either client.
 const code=error.message as LibraryErrorCode;
 if(code==="NAME_CONFLICT"&&error.code==="23505"&&typeof error.details==="string"&&error.details.length<=8192){
  let detail:unknown;
  try{detail=JSON.parse(error.details);}catch{detail=null;}
  const parsed=z.object({libraryConflictPath:z.array(libraryName).min(1).max(12)}).strict().safeParse(detail);
  if(parsed.success)throw new MaterialLibraryError("NAME_CONFLICT",409,"NAME_CONFLICT",parsed.data.libraryConflictPath);
 }
 if(Object.hasOwn(errors,code))return fail(code,errors[code]!);
 if(error.message==="RESTORE_BATCH_ROOT_REQUIRED")return fail("ARCHIVED_TARGET",409);
 if(error.code==="23505")return fail("NAME_CONFLICT",409);
 if(error.code==="42501")return fail("FORBIDDEN",403);
 if(error.code==="22023"||error.code==="22P02")return fail("INVALID_INPUT",400);
 return fail("RETRYABLE_CONFLICT",503);
}
function validateSize(value:unknown){
 if(Buffer.byteLength(JSON.stringify(value),"utf8")>LIBRARY_REVIEW_LIMIT)fail("LIMIT_EXCEEDED",413);
}
async function call(db:Db,rpc:Rpc):Promise<unknown>{
 const {data,error}=await db.rpc(rpc.name,rpc.args);
 if(error)sqlError(error);
 validateSize(data);
 return data;
}
function receiptFrom(raw:unknown,requestId:string,operation:Operation,replayOnly=false):LibraryReceipt{
 const result=libraryReceiptSchema.safeParse(raw);
 if(!result.success||result.data.requestId.toLowerCase()!==requestId.toLowerCase()||
   result.data.operation!==operation||(replayOnly&&!result.data.replayed)||
   ((operation==="import")!==(result.data.collectionMappings!==undefined)))
  return fail("RETRYABLE_CONFLICT",503);
 return result.data;
}
function directRpc(request:LibraryDirectMutation):Rpc{
 const base={p_request_id:request.input.requestId,p_expected_revision:request.input.expectedLibraryRevision};
 switch(request.operation){
 case "collection_create":return {name:"ccp_material_library_collection_create",args:{...base,
   p_parent_id:request.input.parentId,p_name:request.input.name,p_description:request.input.description,
   p_before_id:request.input.beforeId}};
 case "collection_rename":return {name:"ccp_material_library_collection_rename",args:{...base,
   p_id:request.input.id,p_name:request.input.name??null,p_description:request.input.description??null}};
 case "membership_add":return {name:"ccp_material_library_membership_add",args:{...base,
   p_material_id:request.input.materialId,p_collection_id:request.input.collectionId}};
 case "membership_remove":return {name:"ccp_material_library_membership_remove",args:{...base,
   p_material_id:request.input.materialId,p_collection_id:request.input.collectionId,p_confirmed:true}};
 }
}
export async function executeLibraryDirectMutation(db:Db,raw:LibraryDirectMutation){
 validateSize(raw);
 const parsed=libraryDirectMutationSchema.safeParse(raw);
 if(!parsed.success)return fail("INVALID_INPUT",400);
 const request=parsed.data;
 return receiptFrom(await call(db,directRpc(request)),request.input.requestId,request.operation);
}
// These are exact SQL argument builders shared by preview and commit. They
// take only already-parsed reviewed payloads; no generic RPC/tool is exposed.
function reviewedArgs(review:LibraryReviewedPayload):Record<string,unknown>{
 const base={p_expected_revision:review.input.expectedLibraryRevision};
 switch(review.operation){
 case "collection_move":return {...base,p_id:review.input.id,p_parent_id:review.input.parentId,p_before_id:review.input.beforeId};
 case "collection_archive":return {...base,p_id:review.input.id};
 case "collection_restore":
  // Absent original-parent selection must be resolved before signing. Never
  // re-read the parent's current value at commit, especially expired replay.
  if(review.input.rootParentId===undefined)return fail("INVALID_INPUT",400);
  return {...base,p_id:review.input.id,p_parent_id:review.input.rootParentId,
   p_root_name:review.input.rootName??null,p_descendant_renames:review.input.descendantRenames??[]};
 case "restructure":return {...base,p_changes:review.input.changes};
 case "template_apply":return {...base,p_template_id:review.input.templateId,p_template_version:review.input.version,
   p_locale:review.input.locale,p_parent_id:review.input.parentId,p_nodes:review.input.nodes};
 case "import":return {...base,p_rows:review.input.rows,p_material_mappings:review.input.materialMappings,
   p_collection_mappings:review.input.collectionMappings};
 }
}
const rpcNames={
 collection_move:["ccp_material_library_collection_move_preview","ccp_material_library_collection_move_commit"],
 collection_archive:["ccp_material_library_collection_archive_preview","ccp_material_library_collection_archive_commit"],
 collection_restore:["ccp_material_library_collection_restore_preview","ccp_material_library_collection_restore_commit"],
 restructure:["ccp_material_library_restructure_preview","ccp_material_library_restructure_commit"],
 template_apply:["ccp_material_library_template_preview","ccp_material_library_template_apply"],
 import:["ccp_material_library_import_preview","ccp_material_library_import_commit"],
} as const;
const planHeader=z.object({operation:z.string(),libraryRevision,impactDigest:z.string().regex(/^[0-9a-f]{64}$/),
 reviewProof:z.string().regex(/^[0-9a-f]{64}\.[0-9]{13}\.[0-9a-f]{64}$/),
 affectedCollections:z.number().int().min(0).max(2000),affectedMemberships:z.number().int().min(0).max(100000),
 committable:z.literal(true)}).passthrough();
function previewError(error:unknown):never{
 if(error instanceof LibraryPreviewError)return fail(error.code,errors[error.code]!);
 if(error instanceof z.ZodError)return fail("INVALID_INPUT",400);
 throw error;
}
/** Internal service primitive, not yet a public tool. The final shared read
 * model must project the SQL plan into bounded domain previewChanges/path
 * summaries before exposure. The SQL plan is not returned by a route today.
 */
export async function prepareLibraryReview(db:Db,teacherId:string,raw:LibraryReviewedPayload,now=Date.now()){
 validateSize(raw);
 const parsed=libraryReviewedPayloadSchema.safeParse(raw);
 if(!parsed.success)return fail("INVALID_INPUT",400);
 let review=parsed.data;
 if(review.operation==="collection_restore"&&review.input.rootParentId===undefined){
  const {data,error}=await db.from("material_library_collections").select("parent_id")
   .eq("teacher_id",teacherId).eq("id",review.input.id).maybeSingle();
  if(error)sqlError(error);
  if(!data)return fail("NOT_FOUND",404);
  const parent=z.string().uuid().nullable().safeParse(data.parent_id);
  if(!parent.success)return fail("RETRYABLE_CONFLICT",503);
  review={...review,input:{...review.input,rootParentId:parent.data}};
 }
 const result=planHeader.safeParse(await call(db,{name:rpcNames[review.operation][0],args:reviewedArgs(review)}));
 if(!result.success||result.data.operation!==review.operation||
   result.data.libraryRevision!==review.input.expectedLibraryRevision)
  return fail("RETRYABLE_CONFLICT",503);
 try{
  const sealed=sealLibraryPreview(teacherId,review,result.data.reviewProof,now);
  return {plan:result.data,...sealed};
 }catch(error){return previewError(error);}
}
/** Only authenticated teacher transport code may call this. Both clients
 * must first enforce coach:write / current user authorization. Expired
 * tokens select the same exact SQL receipt hash with p_replay_only:true.
 */
export async function executeLibraryReviewedMutation(db:Db,teacherId:string,
 operation:LibraryReviewedPayload["operation"],input:LibraryReviewCommit,now=Date.now()){
 let checked:ReturnType<typeof inspectLibraryPreview>;
 try{checked=inspectLibraryPreview(teacherId,operation,input,now);}
 catch(error){return previewError(error);}
 const {envelope,requestId,expired}=checked;
 const rpc:Rpc={name:rpcNames[operation][1],args:{...reviewedArgs(envelope.review),p_request_id:requestId,
  p_review_proof:envelope.reviewProof,p_confirmed:true,p_replay_only:expired}};
 return receiptFrom(await call(db,rpc),requestId,operation,expired);
}
