import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {teacherVerifiedStudySource} from "@/lib/server/lichess-studies";
import {createServiceClient} from "@/lib/supabase/service-client";
import {LichessConnectionError} from "@/lib/server/lichess-connections";

import {lichessImportPreviewSchema,lichessImportCommitSchema,lichessImportPlanSchema,lichessImportReceiptSchema,lichessSnapshotInputSchema} from "@/lib/lichess-import-contract";
import {materialReplay} from "@/lib/material-replay";
export function lichessImportAvailable(){if(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true"||process.env.CI!=="true")return false;try{return ["localhost","127.0.0.1","[::1]"].includes(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"").hostname)}catch{return false}}
function requireCandidate(){if(!lichessImportAvailable())throw new LichessConnectionError(503,"IMPORT_UNAVAILABLE","Study import is not available")}
function failed(error:{message?:string}|null){
 const code=error?.message??"IMPORT_UNAVAILABLE";
 const allowed=["NOT_FOUND","STALE_REVISION","PREVIEW_EXPIRED","NAME_CONFLICT","RECONNECT_REQUIRED","LIMIT_EXCEEDED","INVALID_INPUT","INVALID_CHAPTER","CONFIRMATION_REQUIRED"];
 return new LichessConnectionError(code==="NOT_FOUND"?404:["STALE_REVISION","PREVIEW_EXPIRED","NAME_CONFLICT","RECONNECT_REQUIRED"].includes(code)?409:code==="LIMIT_EXCEEDED"?413:allowed.includes(code)?422:503,allowed.includes(code)?code:"IMPORT_UNAVAILABLE","Lichess import could not be completed");
}
/** Inactive pending successor acceptance. Exact private provider bytes are
 * supplied only by the trusted server, never by web/MCP input. */
export async function teacherLichessImportPreview(teacherId:string,raw:z.infer<typeof lichessImportPreviewSchema>){
 requireCandidate();
 const input=lichessImportPreviewSchema.parse(raw);
 const {chapters,connectionDigest}=await teacherVerifiedStudySource(teacherId,input.studyId,input.chapterIds);
 const {data,error}=await createServiceClient().rpc("ccp_lichess_import_stage",{
  p_teacher:teacherId,p_study:input.studyId,p_connection_digest:connectionDigest,
  p_destination:input.destination.collectionId,p_new_folder:input.destination.newFolderName??null,
  p_chapters:chapters.map(({chapterId,chapterName,digest,pgn})=>({chapterId,chapterName,digest,pgn})),
 });
 if(error)throw failed(error);
 const parsed=lichessImportPlanSchema.safeParse(data);if(!parsed.success)throw failed(null);
 return parsed.data;
}
/** The caller's authenticated db carries auth.uid() for the canonical owner
 * operations. Never pass a model-supplied teacher UUID or service credential. */
export async function teacherLichessImportCommit(db:SupabaseClient,raw:z.infer<typeof lichessImportCommitSchema>){
 requireCandidate();
 const input=lichessImportCommitSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_lichess_import_commit",{p_review_id:input.reviewId,p_confirmed:input.confirmed});
 if(error)throw failed(error);
 const parsed=lichessImportReceiptSchema.safeParse(data);if(!parsed.success)throw failed(null);
 return parsed.data;
}

export async function teacherLichessSnapshotReplay(teacherId:string,raw:z.infer<typeof lichessSnapshotInputSchema>,projection:"browser"|"model"){
 requireCandidate();const input=lichessSnapshotInputSchema.parse(raw);
 const {data,error}=await createServiceClient().rpc("ccp_lichess_snapshot_read",{p_teacher:teacherId,p_material:input.materialId,p_content_revision:input.contentRevision});
 if(error)throw failed(error);
 if(!data)throw new LichessConnectionError(404,"NOT_FOUND","No stored chapter snapshot for that revision");
 const parsed=z.object({studyId:z.string(),chapterId:z.string(),digest:z.string(),pgn:z.string().max(150000),fetchedAt:z.iso.datetime({offset:true})}).strict().safeParse(data);
 if(!parsed.success)throw failed(null);
 const {pgn,...info}=parsed.data;
 const positions=materialReplay(undefined,pgn);
 return {...info,materialId:input.materialId,contentRevision:input.contentRevision,initialFen:positions[0].fen,mainlinePlies:positions.length-1,...(projection==="browser"?{positions}:{})};
}
