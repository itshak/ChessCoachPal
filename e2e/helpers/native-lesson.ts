import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import type {TestMcpReply} from "./delegated-mcp";

type Call=(name:string,args:Record<string,unknown>)=>Promise<TestMcpReply>;
type Lesson={id:string;updated_at:string;starts_at:string;duration_minutes:number;local_timezone:string};
export async function createNativeLesson(call:Call,input:{
 workplaceId:string|null;studentId?:string;groupId?:string;adHocStudents?:string[];
 startsAt:string;title:string;durationMinutes:number;lessonNote?:string;
}):Promise<Lesson>{
 const made=await call("ccp_sessions_create",{
  ...input,studentId:input.studentId??null,groupId:input.groupId??null,
  adHocStudents:input.adHocStudents??null,location:null,durationResolution:"specified",
  confirmed:true,idempotencyKey:randomUUID(),
 });
 expect(made.error,JSON.stringify(made.error)).toBeUndefined();
 expect(made.data.session.id).toBeTruthy();
 return made.data.session;
}
/** Only use for synthetic lessons whose fixture explicitly confirms the
 * scheduled time and duration as actual teacher work. No attendance inference. */
export function reviewedPlannedTeaching(lesson:Lesson){
 return {instructorOutcome:"worked",instructorOutcomeNote:"Synthetic reviewed instructor work",
  actualStart:lesson.starts_at,actualStartOrigin:"teacher_confirmed_planned",
  actualDuration:lesson.duration_minutes,actualDurationOrigin:"teacher_confirmed_planned"};
}
export async function correctNativeAttendance(call:Call,input:{
 sessionId:string;studentId:string;status:string;note:string;
}){
 const roster=await call("ccp_attendance_preview",{sessionId:input.sessionId});
 expect(roster.error).toBeUndefined();
 const person=roster.data.attendance.find((r:{student_id:string})=>r.student_id===input.studentId);
 expect(person).toBeDefined();
 const lesson=await call("ccp_sessions_details",{sessionId:input.sessionId});
 expect(lesson.error).toBeUndefined();
 const result=await call("ccp_attendance_record",{...input,noticeAt:null,cancelReason:"",
  expectedUpdatedAt:person.updated_at,expectedSessionUpdatedAt:lesson.data.updated_at,
  confirmed:true,idempotencyKey:randomUUID()});
 expect(result.error,JSON.stringify(result.error)).toBeUndefined();
 return result.data;
}
