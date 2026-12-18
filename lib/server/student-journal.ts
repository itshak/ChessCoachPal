import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {studentJournalReadSchema,studentJournalWriteSchema,studentJournalPageSchema,studentJournalReceiptSchema} from "@/lib/student-journal-contract";
export class StudentJournalError extends Error{
 constructor(public status:number,public code:string,message:string){super(message)}
}
function available(){if(!workspaceSchemaCandidateEnabled())throw new StudentJournalError(503,"JOURNAL_UNAVAILABLE","Student journal unavailable")}
function failure(error:{code?:string}|null){
 if(error?.code==="42501")return new StudentJournalError(404,"NOT_FOUND","Student or note not found");
 if(error?.code==="40001"||error?.code==="23505")return new StudentJournalError(409,"STALE_REVISION","Journal note changed; review again");
 if(error?.code==="22023")return new StudentJournalError(400,"VALIDATION_ERROR","Invalid journal request");
 return new StudentJournalError(503,"JOURNAL_UNAVAILABLE","Student journal unavailable");
}
export async function teacherStudentJournalRead(db:SupabaseClient,raw:z.input<typeof studentJournalReadSchema>){
 available();const x=studentJournalReadSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_student_journal_read",{p_student:x.studentId,p_note:x.noteId??null,p_before_note:x.beforeNoteId??null,p_before_revision:x.beforeRevision??null,p_limit:x.limit,p_confirmed_private:x.confirmedPrivate});
 if(error)throw failure(error);const result=studentJournalPageSchema.safeParse(data);if(!result.success||result.data.studentId!==x.studentId)throw failure(null);return result.data;
}
export async function teacherStudentJournalWrite(db:SupabaseClient,raw:z.input<typeof studentJournalWriteSchema>){
 available();const x=studentJournalWriteSchema.parse(raw);
 const {data,error}=await db.rpc("ccp_student_journal_write",{p_student:x.studentId,p_note:x.noteId,p_expected_revision:x.expectedRevision,p_private_body:x.privateBody,p_request:x.requestId,p_confirmed:x.confirmed});
 if(error)throw failure(error);const result=studentJournalReceiptSchema.safeParse(data);if(!result.success||result.data.studentId!==x.studentId||result.data.noteId!==x.noteId)throw failure(null);return result.data;
}
export async function teacherStudentJournalRevisionCount(db:SupabaseClient,studentId:string):Promise<number>{
 available();const {data,error}=await db.rpc("ccp_student_journal_revision_count",{p_student:studentId});
 if(error||!Number.isSafeInteger(data)||data<0)throw failure(error);return data;
}
