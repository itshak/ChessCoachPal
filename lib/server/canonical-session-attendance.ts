import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";

type Db=SupabaseClient;
const uuid=z.string().uuid(),instant=z.iso.datetime({offset:true});
const statuses=["present","late","absent","excused","student_cancelled","teacher_cancelled"] as const;
export type CanonicalAttendanceStatus=(typeof statuses)[number];
const observationFields={
 studentId:uuid,status:z.enum(statuses).nullable(),
 note:z.string().max(5000),noticeAt:instant.nullable(),cancelReason:z.string().max(1000),
 expectedUpdatedAt:instant.nullable(),
 notifyFamily:z.boolean().optional(),
 actualMode:z.enum(["in_person","video","telephone","other","mixed","unknown"]).nullable().optional(),
 attendedMinutes:z.number().int().min(0).max(480).nullable().optional(),
 provider:z.string().max(120).nullable().optional(),privateLocationNote:z.string().max(1000).nullable().optional(),
 leftEarly:z.boolean().nullable().optional(),
 deliveryOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
 durationOrigin:z.enum(["unknown","teacher_observed","teacher_confirmed_planned"]).optional(),
};
const rowSchema=z.object(observationFields).strict();
const requestFields={expectedSessionUpdatedAt:instant,idempotencyKey:uuid,confirmed:z.literal(true)};
export const canonicalAttendanceSetSchema=z.object({...observationFields,...requestFields}).strict().refine(v=>!v.notifyFamily||v.status==="teacher_cancelled","Cancellation notice requires teacher cancellation");
export const canonicalAttendanceBulkSchema=z.object({...requestFields,attendance:z.array(rowSchema.extend({status:z.enum(statuses)}).refine(v=>!v.notifyFamily||v.status==="teacher_cancelled","Cancellation notice requires teacher cancellation")).min(1).max(50)}).strict();
export type CanonicalAttendanceSetInput=z.input<typeof canonicalAttendanceSetSchema>;
export type CanonicalAttendanceBulkInput=z.input<typeof canonicalAttendanceBulkSchema>;
export class CanonicalAttendanceError extends Error{
 constructor(public code:string,public status:number,message:string){super(message);}
}
function fail(code:string,status:number,message:string):never{throw new CanonicalAttendanceError(code,status,message);}
function mapped(error:unknown):never{
 if(error instanceof SuccessorCommandError)fail(error.status===403?"NOT_FOUND":error.status===409?"CONFLICT":error.code,error.status===403?404:error.status,error.message);
 throw error;
}
export function validateCanonicalAttendance(input:CanonicalAttendanceSetInput){
 const parsed=canonicalAttendanceSetSchema.safeParse(input);
 if(!parsed.success)fail("VALIDATION_ERROR",400,"Review attendance, observation details and session revision");
 return parsed.data;
}
/** Stored PostgreSQL identifiers can predate RFC UUID version/variant constraints.
 * This explicitly opt-in read-only history projection retains the exact same
 * ownership, revision and complete-register checks; write DTOs remain strict. */
export async function canonicalAttendanceList(db:Db,teacherId:string,sessionId:string,options:{storedHistoryId?:boolean}={}){
 const storedId=options.storedHistoryId&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId);
 if(!uuid.safeParse(sessionId).success&&!storedId)fail("VALIDATION_ERROR",400,"Invalid session ID");
 const own=async()=>db.from("teaching_sessions").select("id,updated_at,status").eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle();
 const before=await own();
 if(before.error)fail("DATABASE_ERROR",500,"Unable to verify session ownership");
 if(!before.data)fail("NOT_FOUND",404,"Session not found");
 if(before.data.status==="superseded")return []; // original planned roster is audit-only, never unmarked attendance
 const [roster,marked]=await Promise.all([
  db.from("session_participants").select("student_id",{count:"exact"}).eq("teacher_id",teacherId).eq("session_id",sessionId).order("student_id").limit(1000),
  db.from("session_attendance").select("student_id,status,status_origin,note,notice_at,cancelled_by,cancel_reason,marked_at,marked_by,updated_at,actual_delivery_mode,actual_attended_minutes,delivery_provider,private_location_note,left_early,delivery_origin,duration_origin",{count:"exact"})
   .eq("teacher_id",teacherId).eq("session_id",sessionId).limit(1000),
 ]);
 const after=await own();
 if(roster.error||marked.error||after.error||!after.data||roster.count!==roster.data?.length||marked.count!==marked.data?.length)
  fail("DATABASE_ERROR",500,"Attendance register unavailable or incomplete");
 if(before.data.updated_at!==after.data.updated_at)fail("CONFLICT",409,"Lesson changed while loading attendance");
 const byId=new Map((marked.data??[]).map(x=>[x.student_id,x]));
 return (roster.data??[]).map(x=>{
  const a=byId.get(x.student_id);
  return {studentId:x.student_id,sessionUpdatedAt:before.data!.updated_at,status:a?.status??"unmarked",statusOrigin:a?.status_origin??"unknown",
   note:a?.note??"",noticeAt:a?.notice_at??null,cancelledBy:a?.cancelled_by??null,cancelReason:a?.cancel_reason??"",
   markedAt:a?.marked_at??null,markedBy:a?.marked_by??null,updatedAt:a?.updated_at??null,
   actualMode:a?.actual_delivery_mode??null,attendedMinutes:a?.actual_attended_minutes??null,
   provider:a?.delivery_provider??null,privateLocationNote:a?.private_location_note??null,leftEarly:a?.left_early??null,
   deliveryOrigin:a?.delivery_origin??"unknown",durationOrigin:a?.duration_origin??"unknown"};
 });
}
export async function canonicalAttendanceSet(db:Db,_teacherId:string,sessionId:string,input:CanonicalAttendanceSetInput){
 const {expectedSessionUpdatedAt,idempotencyKey,confirmed,...row}=validateCanonicalAttendance(input);
 try{
  if(row.status===null){
   if(row.expectedUpdatedAt===null)fail("VALIDATION_ERROR",400,"Attendance is already unmarked");
   return await coachingSuccessorCall(db,"attendance.clear",{sessionId,studentId:row.studentId,
    expectedSessionUpdatedAt,expectedAttendanceUpdatedAt:row.expectedUpdatedAt,idempotencyKey,confirmed});
  }
  return await coachingSuccessorCall(db,"lesson.observe",{sessionId,expectedUpdatedAt:expectedSessionUpdatedAt,
   changes:{},attendance:[row],idempotencyKey,confirmed});
 }catch(error){mapped(error);}
}
export async function canonicalAttendanceBulkSet(db:Db,_teacherId:string,sessionId:string,input:CanonicalAttendanceBulkInput){
 const parsed=canonicalAttendanceBulkSchema.safeParse(input);
 if(!parsed.success)fail("VALIDATION_ERROR",400,"Review the complete attendance batch and exact session revision");
 const {expectedSessionUpdatedAt,idempotencyKey,confirmed,attendance}=parsed.data;
 try{return await coachingSuccessorCall(db,"lesson.observe",{sessionId,expectedUpdatedAt:expectedSessionUpdatedAt,
  changes:{},attendance,idempotencyKey,confirmed});}
 catch(error){mapped(error);}
}
