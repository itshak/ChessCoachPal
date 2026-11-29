import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {materialLibraryByName} from "@/lib/material-library-operations";
import {LIBRARY_REVIEW_LIMIT,libraryDirectMutationSchema,libraryReviewedPayloadSchema,libraryReviewCommitSchema}
 from "@/lib/material-library-review-contract";
import {libraryReadRequestSchema} from "@/lib/material-library-read-contract";
import {readMaterialLibrary} from "@/lib/server/material-library-reads";
import {executeLibraryDirectMutation,executeLibraryReviewedMutation,MaterialLibraryError} from "@/lib/server/material-library-mutations";
import {previewMaterialLibrary} from "@/lib/server/material-library-preview";
type Context={db:SupabaseClient;teacherId:string;scopes:readonly string[]};
/** Call only with a trusted, authenticated teacher session or validated
 * delegated grant. Scope checks precede argument parsing and database work.
 * No owner ID or operation selector is accepted in tool argument roots. */
export async function dispatchMaterialLibrary(context:Context,name:string,input:unknown){
 const op=materialLibraryByName.get(name);
 if(!op)return {ok:false as const,error:{code:"NOT_FOUND",message:"Unknown library operation"}};
 if(!context.scopes.includes(op.scope))return {ok:false as const,error:{code:"FORBIDDEN",message:"Insufficient scope"}};
 if(!context.teacherId)return {ok:false as const,error:{code:"UNAUTHENTICATED",message:"Authentication required"}};
 try{
  if(Buffer.byteLength(JSON.stringify(input??null),"utf8")>LIBRARY_REVIEW_LIMIT)
   throw new MaterialLibraryError("LIMIT_EXCEEDED",413);
  const parsed=op.schema.safeParse(input);
  if(!parsed.success)throw new MaterialLibraryError("INVALID_INPUT",400);
  const request={operation:op.operation,input:parsed.data};
  const {db,teacherId}=context;
  let data:unknown;
  switch(op.mode){
   case "read":{
    const checked=libraryReadRequestSchema.safeParse(request);
    if(!checked.success)throw new MaterialLibraryError("INVALID_INPUT",400);
    data=await readMaterialLibrary(db,teacherId,checked.data);break;
   }
   case "direct":{
    const checked=libraryDirectMutationSchema.safeParse(request);
    if(!checked.success)throw new MaterialLibraryError("INVALID_INPUT",400);
    data=await executeLibraryDirectMutation(db,checked.data);break;
   }
   case "preview":{
    const checked=libraryReviewedPayloadSchema.safeParse(request);
    if(!checked.success)throw new MaterialLibraryError("INVALID_INPUT",400);
    data=await previewMaterialLibrary(db,teacherId,checked.data);break;
   }
   case "commit":{
    const checked=libraryReviewCommitSchema.safeParse(parsed.data);
    if(!checked.success)throw new MaterialLibraryError("INVALID_INPUT",400);
    const operation=op.operation;
    if(operation!=="collection_move"&&operation!=="collection_archive"&&operation!=="collection_restore"&&
       operation!=="restructure"&&operation!=="template_apply"&&operation!=="import")
      throw new MaterialLibraryError("INVALID_INPUT",400);
    data=await executeLibraryReviewedMutation(db,teacherId,operation,checked.data);break;
   }
  }
  const envelope={ok:true as const,data};
  if(Buffer.byteLength(JSON.stringify(envelope),"utf8")>LIBRARY_REVIEW_LIMIT)throw new MaterialLibraryError("LIMIT_EXCEEDED",413);
  return envelope;
 }catch(error){
  if(error instanceof MaterialLibraryError)return {ok:false as const,error:{code:error.code,message:error.message}};
  return {ok:false as const,error:{code:"RETRYABLE_CONFLICT",message:"Operation unavailable"}};
 }
}
