import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {successorCommands} from "@/lib/server/coaching-successor-service";

const uuid=z.string().uuid();
const date=z.string().date();
export const recurrencePreviewSchema=successorCommands["series.previewScopedEdit"].schema;
export const recurrenceCommitSchema=successorCommands["series.commitScopedEdit"].schema;
type Preview=z.infer<typeof recurrencePreviewSchema>;
type Commit=z.infer<typeof recurrenceCommitSchema>;
export class ProfessionalRecurrenceError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
// Do not expose SQL details or treat an unknown result as proof of rollback.
const denied={
 RECURRENCE_SCOPE_INVALID_FIELDS:[400,"Review valid series edit fields and confirm the exact change"],
 CANONICAL_SLOT_NOT_FOUND:[404,"Not an owned recurring slot"],
 RECURRENCE_SCOPE_NOT_FOUND:[404,"Not an owned recurring slot"],
 RECURRENCE_SCOPE_WORKPLACE_REQUIRED:[409,"The series workplace is unavailable"],
 RECURRENCE_SCOPE_ENROLLMENT_REQUIRED:[409,"Review the active learner and workplace enrollment"],
 RECURRENCE_SCOPE_REVISION_CONFLICT:[409,"The original rule changed. Refresh and preview again"],
 RECURRENCE_SCOPE_REVIEW_CONFLICT:[409,"Schedule evidence changed. Preview again"],
 RECURRENCE_SCOPE_INVALID_CUTOFF:[400,"Choose an eligible original occurrence date"],
 RECURRENCE_SCOPE_INVALID_RANGE:[400,"Choose a valid explicit review-through date"],
 RECURRENCE_SCOPE_REVIEW_RANGE_INCOMPLETE:[400,"Extend the review through the affected planned occurrences"],
 RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME:[409,"The proposed local time is ambiguous or does not exist"],
 RECURRENCE_SCOPE_PROPOSED_START_PASSED:[409,"The proposed start is no longer in the future"],
 RECURRENCE_SCOPE_EXCEPTION_RECONCILIATION_REQUIRED:[409,"Review existing moves or cancellations before editing this series"],
 RECURRENCE_SCOPE_WEEKDAY_SAME_DAY_UNSUPPORTED:[400,"Weekday edits cannot include today"],
 RECURRENCE_SCOPE_WEEKDAY_COMPLETE_FINITE_RANGE_REQUIRED:[400,"Review the complete finite weekday change"],
 RECURRENCE_SCOPE_WEEKDAY_ORIGINAL_EVIDENCE:[409,"An affected original date already has protected evidence"],
 RECURRENCE_SCOPE_TAIL_ID_REQUIRED:[400,"The approved scope splits a segment; supply a new successor ID"],
 RECURRENCE_SCOPE_INVALID_TARGET:[400,"There are no eligible target segments or a successor is not needed"],
 RECURRENCE_SCOPE_TAIL_CONFLICT:[409,"The successor ID is unavailable; review a new request"],
 RECURRENCE_SCOPE_REPLAY_CONFLICT:[409,"This request ID has a different saved receipt"],
 SESSION_CONFLICT:[409,"The planned lesson overlaps an existing canonical lesson"],
} as const;
const weekdayDateChange=z.object({
 sourceSlotId:uuid,targetSlotId:uuid,oldOriginalDates:z.array(date).min(1).max(54),
 newOriginalDates:z.array(date).min(1).max(54),
});
const previewReceipt=z.object({
 seriesId:uuid,anchorId:uuid,scope:z.enum(["this_and_future","entire_series"]),
 successorId:uuid.nullable(),cutoff:date,reviewThrough:date,reviewDigest:z.string().regex(/^[0-9a-f]{64}$/),
 sourceRevision:z.string().datetime({offset:true}),planned:z.number().int().nonnegative(),
 affectedSegments:z.number().int().nonnegative(),replaceableDrafts:z.number().int().nonnegative(),
 preservedHistory:z.number().int().nonnegative(),
 occurrences:z.array(z.object({on:date,startsAt:z.string().datetime({offset:true}),localTime:z.string(),timezone:z.string(),durationMinutes:z.number().int().min(15).max(480),targetSlotId:uuid,context:z.record(z.string(),z.unknown())})).max(100),
 weekdayDateChanges:z.array(weekdayDateChange).max(64).optional(),
});
const commitReceipt=previewReceipt.extend({
 idempotencyKey:uuid,removedFutureDrafts:z.number().int().nonnegative(),replayed:z.boolean(),
});
function reject(error:{message:string;code?:string}){
 const key=error.message==="REQUEST_CONFLICT"?"RECURRENCE_SCOPE_REPLAY_CONFLICT":
  error.code==="23P01"?"SESSION_CONFLICT":
  ["STUDENT_NOT_ENROLLED_ON_DATE","STUDENT_REACTIVATION_OR_SELECTION_REQUIRED","STUDENT_NOT_OWNED","GROUP_NOT_OWNED"].includes(error.message)?"RECURRENCE_SCOPE_ENROLLMENT_REQUIRED":error.message;
 if(Object.hasOwn(denied,key)){
  const [status,message]=denied[key as keyof typeof denied];
  throw new ProfessionalRecurrenceError(status,key,message);
 }
 throw new ProfessionalRecurrenceError(503,"RECURRENCE_UNAVAILABLE","The operation could not be verified");
}
export async function previewProfessionalRecurrence(db:SupabaseClient,input:Preview){
 const command=successorCommands["series.previewScopedEdit"];
 const {data,error}=await db.rpc(command.rpc,command.encode(input));
 if(error)reject(error);
 const review=previewReceipt.safeParse(data);
 if(!review.success||(input.changes.dayOfWeek!==undefined&&review.data.weekdayDateChanges===undefined))throw new ProfessionalRecurrenceError(503,"RECURRENCE_UNAVAILABLE","The review could not be verified");
 return {...review.data,changes:input.changes,requiresExplicitApproval:true,writesPerformed:false};
}
export async function commitProfessionalRecurrence(db:SupabaseClient,input:Commit){
 const command=successorCommands["series.commitScopedEdit"];
 const {data,error}=await db.rpc(command.rpc,command.encode(input));
 if(error)reject(error);
 const receipt=commitReceipt.safeParse(data);
 if(!receipt.success||(input.changes.dayOfWeek!==undefined&&receipt.data.weekdayDateChanges===undefined))throw new ProfessionalRecurrenceError(503,"RECURRENCE_UNAVAILABLE","The receipt could not be verified");
 return receipt.data;
}
