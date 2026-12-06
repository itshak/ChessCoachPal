import "server-only";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {assertSessionSchedule} from "@/lib/server/coach-service";
import {coachingLocationSchema} from "@/lib/coaching-location";
import {successorCommands} from "@/lib/server/coaching-successor-service";

/**
 * Complete a single ad-hoc multi-student lesson, including a distinct
 * teacher-attested attendance decision/note for every frozen participant.
 * The SQL function owns creation+completion as ONE transaction. It does not
 * infer that a material was taught or that a pupil mastered a skill.
 */
const uuid=z.string().uuid();
const attendanceRow=z.object({
 studentId:uuid,
 status:z.enum(["present","absent","late","excused","student_cancelled","teacher_cancelled"]),
 note:z.string().max(5000).default(""),
 noticeAt:z.iso.datetime({offset:true}).optional(),
 cancelReason:z.string().max(1000).optional(),
 actualMode:z.enum(["in_person","video","telephone","other","mixed","unknown"]).nullable().optional(),
 attendedMinutes:z.number().int().min(0).max(480).nullable().optional(),
 provider:z.string().max(120).nullable().optional(),privateLocationNote:z.string().max(1000).nullable().optional(),
 leftEarly:z.boolean().nullable().optional(),
 deliveryOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
 durationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
}).strict().superRefine((row,ctx)=>{
 const cancelled=row.status==="student_cancelled"||row.status==="teacher_cancelled";
 if(row.status==="student_cancelled"&&!row.noticeAt)
  ctx.addIssue({code:"custom",message:"Student cancellation requires actual notice time"});
 if(!cancelled&&(row.noticeAt!==undefined||row.cancelReason!==undefined))
  ctx.addIssue({code:"custom",message:"Only cancellation attendance can have notice metadata"});
});

export const completedGroupCaptureSchema=z.object({
 workplaceId:uuid,
 studentIds:z.array(uuid).min(2).max(50),
 title:z.string().trim().min(1).max(160),
 startsAt:z.iso.datetime({offset:true}),
 durationMinutes:z.number().int().min(15).max(480),
 lessonNote:z.string().max(10000).default(""),
 location:coachingLocationSchema.nullable().optional(),
 observations:z.object({
  actualStart:z.iso.datetime({offset:true}).nullable().optional(),
  actualStartOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  actualDuration:z.number().int().min(1).max(480).nullable().optional(),
  actualDurationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
  actualLocation:coachingLocationSchema.nullable().optional(),
  actualLocationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
 }).strict().optional(),
 attendance:z.array(attendanceRow).min(2).max(50),
 requestId:uuid,
 confirmed:z.literal(true),
}).strict().superRefine((v,ctx)=>{
 const ids=new Set(v.studentIds);
 if(ids.size!==v.studentIds.length)
  ctx.addIssue({code:"custom",path:["studentIds"],message:"Duplicate learner IDs are not allowed"});
 const attendanceIds=new Set(v.attendance.map(row=>row.studentId));
 if(attendanceIds.size!==v.attendance.length||attendanceIds.size!==ids.size||
    [...ids].some(id=>!attendanceIds.has(id)))
  ctx.addIssue({code:"custom",path:["attendance"],
    message:"Every frozen learner needs exactly one explicitly attested attendance decision"});
});
export type CompletedGroupCapture=z.infer<typeof completedGroupCaptureSchema>;
export class CompletedGroupCaptureError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(status:number,code:string,message:string)=>
 new CompletedGroupCaptureError(status,code,message);

export async function teacherCompletedGroupCapture(
 db:SupabaseClient,_teacherId:string,input:CompletedGroupCapture,
) {
 void _teacherId; // auth.uid() owns every row inside the SQL transaction.
 const p=completedGroupCaptureSchema.parse(input);
 try{assertSessionSchedule(p.startsAt,p.durationMinutes);}
 catch{throw fail(400,"VALIDATION_ERROR","Invalid lesson start/duration; use a real ISO time with offset");}
 const command=successorCommands["session.captureCompletedGroup"];
 const native=command.schema.safeParse({workplaceId:p.workplaceId,studentIds:p.studentIds,title:p.title,
  startsAt:p.startsAt,durationMinutes:p.durationMinutes,location:p.location??null,lessonNote:p.lessonNote,
  attendance:p.attendance.map(row=>({...row,expectedUpdatedAt:null})),observations:p.observations??{},
  idempotencyKey:p.requestId,confirmed:p.confirmed});
 if(!native.success)throw fail(400,"VALIDATION_ERROR","Review actual observations and their provenance");
 const {data,error}=await db.rpc(command.rpc,command.encode(native.data));
 if(error){
  if(error.code==="23514"&&error.message==="STUDENT_REACTIVATION_OR_SELECTION_REQUIRED")
   throw fail(409,"ARCHIVED_STUDENT_CONFIRMATION_REQUIRED","Review the archived learner before creating a lesson.");
  if(error.code==="23505"||error.code==="23514"||/REPLAY|CONFLICT|OVERLAP|ROSTER/.test(error.message))
   throw fail(409,"CONFLICT","Lesson or approval changed; review roster, schedule and retry key");
  if(error.code==="42501"||/NOT_FOUND|UNAUTHENTICATED/.test(error.message))
   throw fail(404,"NOT_FOUND","Workplace or enrolled students are unavailable");
  if(error.code==="22023"||/INVALID|DUPLICATE|INCOMPLETE/.test(error.message))
   throw fail(400,"VALIDATION_ERROR","Invalid frozen roster, notes or attendance; review every learner");
  throw fail(503,"DATABASE_ERROR","Completed lesson transaction is unavailable");
 }
 if(!data?.session||data.session.status!=="completed"||
    data.oneTransaction!==true||typeof data.session.id!=="string"||
    !Array.isArray(data.attendance)||data.attendance.length!==p.studentIds.length)
  throw fail(503,"DATABASE_ERROR","Incomplete completed lesson receipt");
 const rows=data.attendance as Array<{student_id:string;status:string;note:string}>;
 return {sessionId:data.session.id,workplaceId:data.session.workplace_id,status:"completed" as const,
  rosterMode:"ad_hoc" as const,participantCount:rows.length,
  plannedDurationMinutes:data.session.duration_minutes as number,
  instructorMinutes:data.session.actual_duration_minutes as number|null,
  attendance:rows.map(row=>({studentId:row.student_id,status:row.status,hasNote:Boolean(row.note)})),
  session:data.session,oneTransaction:true as const,inferredMastery:false as const,replayed:data.replayed as boolean};

}
