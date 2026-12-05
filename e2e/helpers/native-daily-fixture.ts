import {randomUUID} from "node:crypto";
import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import type {TestMcpReply} from "./delegated-mcp";

type Call=(name:string,args:Record<string,unknown>)=>Promise<TestMcpReply>;
/** Fixture setup uses the same owner-scoped RPCs as the app. Never use
 * these helpers against a remote or production database. */
export async function fixtureOwner(url:string,credentials:{email:string;password:string}){
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 expect((await db.auth.signInWithPassword(credentials)).error).toBeNull();
 return db;
}
export async function fixtureGroupJoin(db:SupabaseClient,groupId:string,studentId:string,startsOn:string){
 const key=randomUUID();
 const response=await db.rpc("agent_coaching_mutate",{p_operation:"groups.enroll",
  p_payload:{groupId,studentId,startsOn,endsOn:null,confirmed:true,idempotencyKey:key},
  p_expected_updated_at:null,p_idempotency_key:key,p_client_id:"synthetic-daily-review"});
 expect(response.error,"Dated group membership").toBeNull();
}
export async function fixtureLesson(db:SupabaseClient,input:{workplaceId:string;groupId?:string;studentId?:string;title:string;startsAt:string;durationMinutes?:number;lessonNote?:string;cancelledStudentIds?:string[]}){
 const response=await db.rpc("ccp_coaching_create_session",{p_workplace:input.workplaceId,p_student:input.studentId??null,p_group:input.groupId??null,p_ad_hoc:null,
  p_start:input.startsAt,p_title:input.title,p_location:null,p_duration_resolution:"specified",p_duration:input.durationMinutes??30,p_lesson_note:input.lessonNote??"",p_request:randomUUID(),p_confirmed:true});
 expect(response.error,input.title).toBeNull();
 const session=response.data.session;
 if(input.cancelledStudentIds){
  expect(input.cancelledStudentIds.length).toBeGreaterThan(0);
  const result=await db.rpc("ccp_coaching_commit_lesson_observations",{p_session:session.id,p_expected_revision:session.updated_at,
   p_changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Synthetic reviewed cancelled booking"},
   p_attendance:input.cancelledStudentIds.map(studentId=>({studentId,status:"teacher_cancelled",expectedUpdatedAt:null,note:"Synthetic cancelled booking",cancelReason:"Synthetic reviewed cancellation"})),
   p_request:randomUUID(),p_confirmed:true});
  expect(result.error,input.title+" cancellation").toBeNull();
 }
 return session.id as string;
}
export async function fixtureAttendanceReview(call:Call,sessionId:string,studentId:string,status:"present"|"teacher_cancelled",note:string){
 const result=await call("ccp_session_attendance_list",{sessionId});
 expect(result.error).toBeUndefined();
 const row=result.data.find((x:{studentId:string})=>x.studentId===studentId);
 expect(row).toBeTruthy();
 return {sessionId,studentId,status,note,expectedSessionUpdatedAt:row.sessionUpdatedAt,expectedUpdatedAt:row.updatedAt,
  noticeAt:null,cancelReason:status==="teacher_cancelled"?"Synthetic explicit cancellation":"",
  actualMode:null,attendedMinutes:null,provider:null,privateLocationNote:null,leftEarly:null,
  deliveryOrigin:"unknown",durationOrigin:"unknown",idempotencyKey:randomUUID(),confirmed:true};
}

// Synthetic, explicitly dated history only; never backdate a production
// membership or edit the start of a membership that already has evidence.
export async function fixturePriorMembership(admin:SupabaseClient,url:string,workplaceId:string,studentId:string,startsOn:string){
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const venue=await admin.from("workplaces").select("teacher_id").eq("id",workplaceId).single();
 expect(venue.error).toBeNull();
 const student=await admin.from("students").select("teacher_id").eq("id",studentId).single();
 expect(student.error).toBeNull();
 expect(student.data!.teacher_id).toBe(venue.data!.teacher_id);
 expect((await admin.from("workplace_enrollments").insert({
  teacher_id:venue.data!.teacher_id,workplace_id:workplaceId,student_id:studentId,starts_on:startsOn,source:"reimport",
 })).error).toBeNull();
}
