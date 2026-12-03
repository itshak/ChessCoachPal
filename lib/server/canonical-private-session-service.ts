import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {coachingSuccessorCall,coachingLocationSchema,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import {zonedTimeToUtc} from "@/lib/schedule";

const uuid=z.string().uuid();
export const canonicalPrivateSessionCreateSchema=z.object({
 studentId:uuid,workplaceId:uuid.nullable(),
 date:z.iso.date(),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
 location:coachingLocationSchema.nullable(),
 durationResolution:z.enum(["inherit","specified","unspecified"]),
 durationMinutes:z.number().int().min(15).max(480).nullable(),
 idempotencyKey:uuid,confirmed:z.literal(true),
}).strict();
export type CanonicalPrivateSessionCreateInput=z.input<typeof canonicalPrivateSessionCreateSchema>;
export class CanonicalPrivateSessionError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(status:number,code:string,message:string):never=>{throw new CanonicalPrivateSessionError(status,code,message);};
export async function canonicalPrivateSessionCreate(db:SupabaseClient,teacherId:string,raw:CanonicalPrivateSessionCreateInput){
 const parsed=canonicalPrivateSessionCreateSchema.safeParse(raw);
 if(!parsed.success)fail(400,"VALIDATION_ERROR","Invalid reviewed private lesson");
 const x=parsed.data!;
 let query=db.from("workplaces").select("id,timezone").eq("teacher_id",teacherId).is("archived_at",null);
 query=x.workplaceId?query.eq("id",x.workplaceId):query.eq("kind","personal");
 const wp=await query.maybeSingle();
 if(wp.error)fail(503,"DATABASE_ERROR","Unable to verify the workplace");
 if(!wp.data)fail(404,"NOT_FOUND","Workplace unavailable");
 const student=await db.from("students").select("id,archived_at").eq("teacher_id",teacherId).eq("id",x.studentId).maybeSingle();
 if(student.error)fail(503,"DATABASE_ERROR","Unable to verify the student");
 if(!student.data)fail(404,"NOT_FOUND","Student unavailable");
 if(student.data!.archived_at!==null)fail(409,"ARCHIVED_STUDENT_CONFIRMATION_REQUIRED","Student is archived; review and approve reactivation and the requested lesson together");
 let startsAt:string;
 try{startsAt=zonedTimeToUtc(x.date,x.time,wp.data!.timezone,"reject").toISOString();}
 catch{fail(400,"VALIDATION_ERROR","Invalid local lesson time");}
 try{
  return await coachingSuccessorCall(db,"session.create",{
   workplaceId:wp.data!.id,studentId:x.studentId,groupId:null,adHocStudents:null,
   startsAt:startsAt!,title:"Private chess lesson",location:x.location,durationResolution:x.durationResolution,
   durationMinutes:x.durationMinutes,idempotencyKey:x.idempotencyKey,confirmed:x.confirmed,
  });
 }catch(error){
  if(error instanceof SuccessorCommandError)fail(error.status===403?404:error.status,error.code,error.message);
  throw error;
 }
}
