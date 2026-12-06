import {z} from "zod";
import {coachingLocationSchema} from "@/lib/coaching-location";

const uuid=z.string().uuid();
export const instructorObservationFields={
 instructorOutcome:z.enum(["unknown","worked","available","not_performed"]).optional(),
 instructorOutcomeNote:z.string().max(1000).optional(),
};
export function validInstructorObservation(v:{instructorOutcome?:string;instructorOutcomeNote?:string}){
 return (v.instructorOutcome===undefined)===(v.instructorOutcomeNote===undefined)&&
  (v.instructorOutcome!=="unknown"||v.instructorOutcomeNote==="");
}
export const instructorObservationSchema=z.object(instructorObservationFields).strict()
 .refine(validInstructorObservation,"Review independent instructor evidence");

export const lessonAttendanceSchema=z.object({
 studentId:uuid,
 status:z.enum(["present","absent","late","excused","student_cancelled","teacher_cancelled"]),
 note:z.string().max(5000).default(""),
 noticeAt:z.string().datetime({offset:true}).optional(),
 cancelReason:z.string().max(1000).optional(),
 notifyFamily:z.boolean().optional(),
 expectedUpdatedAt:z.string().datetime({offset:true}).nullable(),
 actualMode:z.enum(["in_person","video","telephone","other","mixed","unknown"]).nullable().optional(),
 attendedMinutes:z.number().int().min(0).max(480).nullable().optional(),
 provider:z.string().max(120).nullable().optional(),
 privateLocationNote:z.string().max(1000).nullable().optional(),
 leftEarly:z.boolean().nullable().optional(),
 deliveryOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
 durationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
}).strict().superRefine((row,ctx)=>{
 const cancelled=row.status==="student_cancelled"||row.status==="teacher_cancelled";
 if(row.notifyFamily&&row.status!=="teacher_cancelled")ctx.addIssue({code:"custom",message:"Cancellation notice requires teacher cancellation"});
 if(row.status==="student_cancelled"&&!row.noticeAt)
  ctx.addIssue({code:"custom",message:"Student cancellation requires verified notice time"});
 if(!cancelled&&(row.noticeAt!==undefined||row.cancelReason!==undefined))
  ctx.addIssue({code:"custom",message:"Non-cancellation attendance cannot carry cancellation metadata"});
});

/** A final lesson decision covers exactly one snapshot of each frozen learner.
 * The server-side SQL transaction additionally compares against the live
 * immutable roster and checks absence or exact attendance-row revision.
 */
export const lessonCompletionSchema=z.object({
 sessionId:uuid,
 expectedUpdatedAt:z.string().datetime({offset:true}),
 idempotencyKey:uuid,
 attendance:z.array(lessonAttendanceSchema).min(1).max(50),
 lessonNote:z.string().max(10000).optional(),
 observations:z.object({
  actualStart:z.iso.datetime({offset:true}).nullable().optional(),
  actualStartOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  actualDuration:z.number().int().min(1).max(480).nullable().optional(),
  actualDurationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  actualLocation:coachingLocationSchema.nullable().optional(),
  actualLocationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  ...instructorObservationFields,
  financialServiceDateBasis:z.enum(["planned","actual"]).nullable().optional(),
 }).strict().refine(v=>["Start","Duration","Location"].every(k=>Object.hasOwn(v,"actual"+k)===Object.hasOwn(v,"actual"+k+"Origin")),"Observed value requires provenance")
 .refine(v=>validInstructorObservation(v)&&
  (v.instructorOutcome!=="not_performed"||v.actualDuration==null),"Review independent instructor evidence").optional(),
 confirmed:z.literal(true),
}).strict().refine(v=>new Set(v.attendance.map(x=>x.studentId)).size===v.attendance.length,{
 message:"Every learner must appear once",
});

/** Standalone, all-or-nothing correction of 1–50 frozen learner decisions.
 * Null attendance revision requires a participant without a decision row.
 * The session lifecycle does not change; idempotent SQL owns the entire batch.
 */
export const attendanceBulkRecordSchema=z.object({
 sessionId:uuid,
 expectedUpdatedAt:z.iso.datetime({offset:true}),confirmed:z.literal(true),
 idempotencyKey:uuid,
 attendance:z.array(lessonAttendanceSchema).min(1).max(50),
}).strict().refine(v=>new Set(v.attendance.map(row=>row.studentId)).size===v.attendance.length,{
 message:"A student can only appear once in the attendance batch",
});
export type AttendanceBulkRecordInput=z.infer<typeof attendanceBulkRecordSchema>;

export type LessonCompletionInput=z.infer<typeof lessonCompletionSchema>;
