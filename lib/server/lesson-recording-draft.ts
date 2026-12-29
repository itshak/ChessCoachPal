import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {recordingDraftReadSchema,recordingDraftSaveSchema,recordingDraftDiscardSchema,recordingDraftSnapshotSchema,recordingDraftReceiptSchema} from "@/lib/lesson-recording-draft-contract";

export class RecordingDraftError extends Error{
 constructor(public status:number,public code:string,message:string){super(message)}
}
function available(){if(!workspaceSchemaCandidateEnabled())throw new RecordingDraftError(503,"DRAFT_UNAVAILABLE","Recording draft unavailable")}
function failure(error:{code?:string}|null){
 switch(error?.code){
  case "42501":return new RecordingDraftError(404,"NOT_FOUND","Lesson not found");
  case "40001":case "23505":return new RecordingDraftError(409,"STALE_REVISION","Draft or lesson changed; review again");
  case "22023":return new RecordingDraftError(400,"VALIDATION_ERROR","Invalid recording draft");
  default:return new RecordingDraftError(503,"DRAFT_UNAVAILABLE","Recording draft unavailable");
 }
}
export async function teacherRecordingDraftRead(db:SupabaseClient,raw:z.infer<typeof recordingDraftReadSchema>){
 available();const a=recordingDraftReadSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_lesson_draft_read",{p_session:a.sessionId,p_confirmed_private:a.confirmedPrivate});
 if(error)throw failure(error);
 const parsed=recordingDraftSnapshotSchema.safeParse(data);if(!parsed.success)throw failure(null);
 return parsed.data;
}
async function write(db:SupabaseClient,a:z.infer<typeof recordingDraftSaveSchema>|z.infer<typeof recordingDraftDiscardSchema>){
 available();
 const {data,error}=await db.rpc("ccp_lesson_draft_write",{p_session:a.sessionId,p_expected_revision:a.expectedRevision,
  p_source_updated_at:"sourceUpdatedAt" in a?a.sourceUpdatedAt:null,p_payload:"privatePayload" in a?a.privatePayload:null,
  p_request:a.requestId,p_confirmed:a.confirmed});
 if(error)throw failure(error);
 const parsed=recordingDraftReceiptSchema.safeParse(data);if(!parsed.success)throw failure(null);
 return parsed.data;
}
export async function teacherRecordingDraftSave(db:SupabaseClient,raw:z.infer<typeof recordingDraftSaveSchema>){return write(db,recordingDraftSaveSchema.parse(raw))}
export async function teacherRecordingDraftDiscard(db:SupabaseClient,raw:z.infer<typeof recordingDraftDiscardSchema>){return write(db,recordingDraftDiscardSchema.parse(raw))}
