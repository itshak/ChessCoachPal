import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {lessonHandoverSummarySchema,type LessonHandoverSummary,lessonHandoverReadSchema,lessonHandoverSaveSchema,lessonHandoverAckSchema,lessonHandoverRowsSchema,lessonHandoverSaveReceiptSchema,lessonHandoverAckReceiptSchema} from "@/lib/lesson-handover-contract";

export class LessonHandoverError extends Error {
 constructor(public status:number,public code:string,message:string){super(message)}
}
function available(){
 if(!workspaceSchemaCandidateEnabled())throw new LessonHandoverError(503,"HANDOVER_UNAVAILABLE","Lesson handover is unavailable");
}
function failure(error:{code?:string}|null){
 const code=error?.code;
 if(code==="42501")return new LessonHandoverError(404,"NOT_FOUND","Lesson or handover not found");
 if(code==="40001"||code==="23505")return new LessonHandoverError(409,"STALE_REVISION","Lesson, handover or target changed; review again");
 if(code==="22023")return new LessonHandoverError(400,"VALIDATION_ERROR","Invalid handover request");
 if(code==="54000")return new LessonHandoverError(413,"LIMIT_EXCEEDED","Too many handovers to read at once");
 return new LessonHandoverError(503,"HANDOVER_UNAVAILABLE","Lesson handover is unavailable");
}
export async function teacherLessonHandoverRead(db:SupabaseClient,raw:z.infer<typeof lessonHandoverReadSchema>){
 available();const a=lessonHandoverReadSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_lesson_handover_read",{p_session:a.sessionId,p_direction:a.direction,p_confirmed_private:a.confirmedPrivate});
 if(error)throw failure(error);const parsed=lessonHandoverRowsSchema.safeParse(data);if(!parsed.success)throw failure(null);
 return parsed.data;
}
export async function teacherLessonHandoverSave(db:SupabaseClient,raw:z.infer<typeof lessonHandoverSaveSchema>){
 available();const a=lessonHandoverSaveSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_lesson_handover_save",{p_source:a.sourceSessionId,p_student:a.studentId,p_expected_revision:a.expectedRevision,
  p_source_updated_at:a.expectedSourceUpdatedAt,p_body:a.privateBody,p_request:a.requestId,p_confirmed:a.confirmed});
 if(error)throw failure(error);const parsed=lessonHandoverSaveReceiptSchema.safeParse(data);if(!parsed.success)throw failure(null);
 return parsed.data;
}
export async function teacherLessonHandoverAcknowledge(db:SupabaseClient,raw:z.infer<typeof lessonHandoverAckSchema>){
 available();const a=lessonHandoverAckSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_lesson_handover_ack",{p_source:a.sourceSessionId,p_scope:a.scopeKey,p_revision:a.revision,
  p_target:a.targetSessionId,p_target_updated_at:a.expectedTargetUpdatedAt,p_request:a.requestId,p_confirmed:a.confirmed});
 if(error)throw failure(error);const parsed=lessonHandoverAckReceiptSchema.safeParse(data);if(!parsed.success)throw failure(null);
 return parsed.data;
}

/** Counts only. Private text continues to require the explicit read action. */
export async function teacherLessonHandoverSummary(db:SupabaseClient,sessionId:string):Promise<LessonHandoverSummary>{
 available();
 try{
  const {data,error}=await db.rpc("ccp_lesson_handover_summary",{p_session:sessionId});
  const parsed=lessonHandoverSummarySchema.safeParse(data);
  if(!error&&parsed.success)return {status:"ready",...parsed.data};
 }catch{/* Preserve unavailable rather than claim no handover. */}
 return {status:"unavailable",pending:null,acknowledged:null};
}
