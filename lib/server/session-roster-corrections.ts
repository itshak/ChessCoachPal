import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {successorCommands,coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import type {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";

type Db=SupabaseClient;
export const rosterCorrectionSchema=successorCommands["roster.correct"].schema;
export const rosterCorrectionBodySchema=rosterCorrectionSchema.omit({sessionId:true});


export class SessionRosterCorrectionError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
const failure=(status:number,code:string,message:string)=>
 new SessionRosterCorrectionError(status,code,message);

export async function teacherSessionRosterPreview(db:Db,teacherId:string,sessionId:string){
 const {data:session,error}=await db.from("teaching_sessions")
   .select("id,teacher_id,title,status,group_id,student_id,workplace_id,updated_at"+(workspaceSchemaCandidateEnabled()?",superseded_by_session_id":""))
   .eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle().overrideTypes<{id:string;teacher_id:string;title:string;status:string;group_id:string|null;student_id:string|null;workplace_id:string;updated_at:string;superseded_by_session_id?:string|null}|null,{merge:false}>();
 if(error)throw failure(500,"DATABASE_ERROR","Unable to load the session");
 if(!session)throw failure(404,"NOT_FOUND","Session not found");
 const {data:participants,error:membersError,count}=await db.from("session_participants")
   .select("student_id,students(name)",{count:"exact"})
   .eq("teacher_id",teacherId).eq("session_id",sessionId).order("student_id").limit(100);
 if(membersError||count!==participants?.length)throw failure(500,"DATABASE_ERROR","Unable to read complete session participants");
 const after=await db.from("teaching_sessions").select("updated_at").eq("teacher_id",teacherId).eq("id",sessionId).maybeSingle();
 if(after.error)throw failure(500,"DATABASE_ERROR","Unable to verify session revision");
 if(!after.data||after.data.updated_at!==session.updated_at)throw failure(409,"CONFLICT","Lesson changed while reviewing roster");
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
   requiresConfirmation:session.status!=="superseded",
   correctionScope:session.status==="superseded"?"immutable_superseded":"session_snapshot_only",
   ...(session.superseded_by_session_id?{supersededBySessionId:session.superseded_by_session_id}:{}),
 };
}

export async function teacherSessionRosterCorrect(db:Db,teacherId:string,sessionId:string,input:z.input<typeof rosterCorrectionBodySchema>){
 void teacherId;
 try{return await coachingSuccessorCall(db,"roster.correct",{sessionId,...input});}
 catch(error){
  if(error instanceof SuccessorCommandError)throw failure(error.status===403?404:error.status,
   error.status===403?"NOT_FOUND":error.status===409?"CONFLICT":error.status===400?"VALIDATION_ERROR":error.code,error.message);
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
   .select("id,session_id,previous_students,corrected_students,removed_attendance,removed_participants,reason,created_at")
   .eq("teacher_id",teacherId).eq("session_id",sessionId)
   .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100);
 if(error)throw failure(500,"DATABASE_ERROR","Unable to load roster correction history");
 return {sessionId,corrections:(data??[]).map(row=>{
   const removed=(Array.isArray(row.removed_attendance)?
     row.removed_attendance:[]) as Record<string,unknown>[];
   return {
     id:row.id,createdAt:row.created_at,reason:row.reason,
     previousStudentIds:row.previous_students,
     correctedStudentIds:row.corrected_students,
     removedAttendanceCount:removed.length,
     ...(includePrivate?{removedAttendance:removed,removedParticipants:row.removed_participants}:{}),
   };
 })};
}
