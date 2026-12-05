import {buildStudioExport} from "@/lib/data-transfer";
import {describe,it,expect} from "vitest";
import {createClient} from "@supabase/supabase-js";
import {randomUUID} from "node:crypto";
import {teacherDashboardSummary} from "./teacher-overview-service";
import {coachingSuccessorCall} from "./coaching-successor-service";

const enabled=process.env.CCP_SUCCESSOR_HTTP_TEST==="1";
describe.skipIf(!enabled)("disposable successor PostgREST shared-service behavior",()=>{
 it("resolves defaults, records mixed attendance, replays and rejects a foreign owner",async()=>{
  const url=process.env.CCP_SUCCESSOR_HTTP_URL!;
  if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||!/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
   throw Error("Successor HTTP test requires a disposable GitHub runner");
  const opts={auth:{persistSession:false,autoRefreshToken:false}};
  const admin=createClient(url,process.env.CCP_SUCCESSOR_HTTP_SERVICE_KEY!,opts);
  const anon=process.env.CCP_SUCCESSOR_HTTP_ANON_KEY!;
  async function teacher(){
   const email="successor-"+randomUUID()+"@example.invalid";
   const password=randomUUID()+"-Aa123!";
   const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
   expect(created.error).toBeNull();
   const id=created.data.user!.id;
   expect((await admin.from("teachers").insert({id,email,display_name:"Synthetic successor"})).error).toBeNull();
   const db=createClient(url,anon,opts);
   expect((await db.auth.signInWithPassword({email,password})).error).toBeNull();
   return {db,id};
  }
  const owner=await teacher(),foreign=await teacher();
  const workplaceId=randomUUID(),studentId=randomUUID();
  expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:owner.id,name:"Synthetic workplace",timezone:"UTC",currency:"USD"})).error).toBeNull();
  expect((await admin.from("students").insert({id:studentId,teacher_id:owner.id,name:"Synthetic student"})).error).toBeNull();
  const day=new Date(Date.now()-86400000*3).toISOString().slice(0,10);
  expect((await admin.from("workplace_enrollments").insert({teacher_id:owner.id,workplace_id:workplaceId,student_id:studentId,starts_on:day,source:"manual"})).error).toBeNull();
  const location={kind:"online",delivery_mode:"video",label:"Synthetic video",address:null,remote_platform:"Test",meeting_url:null};
  const d={scope:"workplace",scopeId:workplaceId,expectedRevision:1,location,durationResolution:"specified",durationMinutes:60,idempotencyKey:randomUUID(),confirmed:true};
  const saved=await coachingSuccessorCall(owner.db,"defaults.save",d);
  expect(saved).toMatchObject({revision:2,replayed:false});
  expect(await coachingSuccessorCall(owner.db,"defaults.save",d)).toMatchObject({revision:2,replayed:true});
  const preview={workplaceId,studentId,groupId:null,slotId:null,on:day,location:null,durationResolution:"inherit",durationMinutes:null};
  expect(await coachingSuccessorCall(owner.db,"context.preview",preview)).toMatchObject({duration_minutes:60,location:{kind:"online"}});
  await expect(coachingSuccessorCall(foreign.db,"context.preview",preview)).rejects.toMatchObject({status:403});
  const start=new Date(Date.now()-86400000*2).toISOString();
  const creation={workplaceId,studentId,groupId:null,adHocStudents:null,startsAt:start,title:"Synthetic lesson",location:null,durationResolution:"inherit",durationMinutes:null,idempotencyKey:randomUUID(),confirmed:true};
  const created=await coachingSuccessorCall(owner.db,"session.create",creation) as {session:{id:string;updated_at:string}};
  const localDay=start.slice(0,10);
  const pending=await teacherDashboardSummary(owner.db,owner.id,workplaceId,localDay,undefined,true);
  expect(pending).toMatchObject({daily:{missingAttendance:{status:"ready",sessions:[{id:created.session.id,missingCount:1}]},
   closeReview:{status:"ready",sessions:[{id:created.session.id,attendance:"missing",missingCount:1}]}}});
  const input={sessionId:created.session.id,expectedUpdatedAt:created.session.updated_at,
   changes:{status:"completed",actualStart:start,actualStartOrigin:"teacher_observed",actualDuration:50,actualDurationOrigin:"teacher_observed",instructorOutcome:"worked",instructorOutcomeNote:"Synthetic explicit service observation"},
   attendance:[{studentId,expectedUpdatedAt:null,status:"late",note:"Synthetic late arrival",actualMode:"video",attendedMinutes:40,leftEarly:true,
    deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"}],idempotencyKey:randomUUID(),confirmed:true};
  expect(await coachingSuccessorCall(owner.db,"lesson.observe",input)).toMatchObject({replayed:false,session:{status:"completed",actual_duration_minutes:50}});
  expect(await coachingSuccessorCall(owner.db,"lesson.observe",input)).toMatchObject({replayed:true});
  const independent=await owner.db.from("session_attendance").select("actual_delivery_mode,actual_attended_minutes,status").eq("session_id",created.session.id).single();
  expect(independent.error).toBeNull();
  expect(independent.data).toEqual({actual_delivery_mode:"video",actual_attended_minutes:40,status:"late"});
  const completed=await teacherDashboardSummary(owner.db,owner.id,workplaceId,localDay,undefined,true);
  expect(completed).toMatchObject({daily:{missingAttendance:{status:"ready",sessions:[]},closeReview:{status:"ready",sessions:[]}}});
  expect(JSON.stringify(completed)).not.toContain("Synthetic late arrival");

  const denied=await foreign.db.from("session_attendance").select("status").eq("session_id",created.session.id);
  expect(denied.error).toBeNull();expect(denied.data).toEqual([]);
  const backup=await buildStudioExport(owner.db,owner.id);
  expect(backup.owner_id).toBe(owner.id);
  expect(backup.tables.teaching_sessions.find(row=>row.id===created.session.id)).toMatchObject({
   instructor_outcome:"worked",instructor_outcome_note:input.changes.instructorOutcomeNote});
  await expect(buildStudioExport(foreign.db,owner.id)).rejects.toThrow();

  // The isolated stack, including every synthetic Auth identity, is deleted
  // by the candidate workflow cleanup. Never call this test on a shared DB.
 },60000);
});
