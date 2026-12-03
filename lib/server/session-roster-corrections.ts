import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import type {SupabaseClient} from "@supabase/supabase-js";

type Db=SupabaseClient;

export class SessionRosterCorrectionError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
const failure=(status:number,code:string,message:string)=>
 new SessionRosterCorrectionError(status,code,message);

export async function teacherSessionRosterPreview(db:Db,teacherId:string,sessionId:string){
 const {data:session,error}=await db.from("teaching_sessions")
   .select("id,teacher_id,title,status,group_id,student_id,workplace_id,updated_at")
   .eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle();
 if(error)throw failure(500,"DATABASE_ERROR","Unable to load the session");
 if(!session)throw failure(404,"NOT_FOUND","Session not found");
 const {data:participants,error:membersError}=await db.from("session_participants")
   .select("student_id,students(name)")
   .eq("teacher_id",teacherId).eq("session_id",sessionId).order("student_id");
 if(membersError)throw failure(500,"DATABASE_ERROR","Unable to read session participants");
 const ids=(participants??[]).map(row=>row.student_id);
 return {
   sessionId:session.id,
   title:session.title,
   status:session.status,
   groupId:session.group_id,
   studentId:session.student_id,
   workplaceId:session.workplace_id,
   updatedAt:session.updated_at,
   studentIds:ids,
   participants:(participants??[]).map(row=>{
     const joined=row.students as {name:string}|{name:string}[]|null;
     return {studentId:row.student_id,
       name:(Array.isArray(joined)?joined[0]:joined)?.name??"Student"};
   }),
   requiresConfirmation:true,
   correctionScope:"session_snapshot_only",
 };
}

export async function teacherSessionRosterCorrect(db:Db,teacherId:string,sessionId:string,input:{
 studentIds:string[];expectedUpdatedAt:string;reason:string;idempotencyKey:string;
}){
 void teacherId;
 try{return await coachingSuccessorCall(db,"roster.correct",{sessionId,studentIds:input.studentIds,
  expectedUpdatedAt:input.expectedUpdatedAt,reason:input.reason,idempotencyKey:input.idempotencyKey,confirmed:true});}
 catch(error){
  if(error instanceof SuccessorCommandError)throw failure(error.status===403?404:error.status,error.code,error.message);
  throw error;
 }
}

/** Model-visible corrections omit removed private attendance notes by default;
 * authenticated teachers may explicitly request the retained evidence. */
export async function teacherSessionRosterAudit(db:Db,teacherId:string,sessionId:string,
 includePrivate=false){
 const {data:session,error:sessionError}=await db.from("teaching_sessions")
   .select("id").eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle();
 if(sessionError)throw failure(500,"DATABASE_ERROR","Unable to load session");
 if(!session)throw failure(404,"NOT_FOUND","Session not found");
 const {data,error}=await db.from("session_roster_corrections")
   .select("id,session_id,previous_students,corrected_students,removed_attendance,reason,created_at")
   .eq("teacher_id",teacherId).eq("session_id",sessionId)
   .order("created_at",{ascending:false}).limit(100);
 if(error)throw failure(500,"DATABASE_ERROR","Unable to load roster correction history");
 return {sessionId,corrections:(data??[]).map(row=>{
   const removed=(Array.isArray(row.removed_attendance)?
     row.removed_attendance:[]) as Record<string,unknown>[];
   return {
     id:row.id,createdAt:row.created_at,reason:row.reason,
     previousStudentIds:row.previous_students,
     correctedStudentIds:row.corrected_students,
     removedAttendanceCount:removed.length,
     ...(includePrivate?{removedAttendance:removed}:{}),
   };
 })};
}
