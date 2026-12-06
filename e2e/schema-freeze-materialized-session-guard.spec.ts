import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {fixtureNativeSeries,fixtureOccurrenceInput,eraseNativeSeriesFixture} from "./helpers/native-series";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";

test("ordinary scheduling cannot rewrite current-revision recorded or completed lessons",async()=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const owner=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 const email=`protected-session-${randomUUID()}@example.com`;
 const password="SyntheticScheduleGuard123!";
 const identity=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(identity.error).toBeNull();
 const teacherId=identity.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({
   id:teacherId,email,display_name:"Synthetic scheduled lesson audit",
  })).error).toBeNull();
  expect((await owner.auth.signInWithPassword({email,password})).error).toBeNull();
  const workplace=await admin.from("workplaces").select("id,timezone")
   .eq("teacher_id",teacherId).eq("kind","personal").single();
  expect(workplace.error).toBeNull();
  expect(workplace.data?.timezone).toBe("UTC");
  const student=await admin.from("students").insert({
   teacher_id:teacherId,name:"Synthetic protected lesson learner",
  }).select("id").single();
  expect(student.error).toBeNull();
  const studentId=student.data!.id;
  const workplaceId=workplace.data!.id;
  expect((await admin.from("workplace_enrollments").insert({
   teacher_id:teacherId,student_id:studentId,workplace_id:workplaceId,
   source:"manual",starts_on:"2010-01-01",
  })).error).toBeNull();
  const dates=["2060-01-08","2060-01-15","2060-01-22"];
  const rule=await fixtureNativeSeries(owner,{workplaceId,studentId,from:dates[0],to:dates[2],time:"14:00"});
  const materialize=async(date:string,requestId=randomUUID())=>{
   const result=await owner.rpc("ccp_coaching_materialize_occurrence",{
    ...fixtureOccurrenceInput(rule,date),p_request:requestId,
   });
   expect(result.error).toBeNull();return result.data;
  };
  for(const date of dates)expect(await materialize(date)).toMatchObject({existing:false,session:{source_series_id:rule.id,slot_occurrence_date:date}});
  const rows=()=>admin.from("teaching_sessions").select("*").eq("teacher_id",teacherId).eq("source_series_id",rule.id).order("slot_occurrence_date");
  const seeded=await rows();
  expect(seeded.error).toBeNull();expect(seeded.data).toHaveLength(3);
  const [completed,marked,pristine]=seeded.data!;
  const commit=(sessionId:string,revision:string,changes:Record<string,unknown>,attendance:Record<string,unknown>[]=[],requestId=randomUUID())=>
   owner.rpc("ccp_coaching_commit_lesson_observations",{p_session:sessionId,p_expected_revision:revision,
    p_changes:changes,p_attendance:attendance,p_request:requestId,p_confirmed:true});
  const att=(note:string,existing:string|null=null)=>({studentId,status:"present",note,expectedUpdatedAt:existing});
  const completion=await commit(completed.id,completed.updated_at,{status:"completed",...reviewedPlannedTeaching(completed)},[att("Reviewed completion")]);
  expect(completion.error).toBeNull();
  const mark=await commit(marked.id,marked.updated_at,{},[att("Attendance before completion")]);
  expect(mark.error).toBeNull();
  const afterEvidence=await rows();
  expect(afterEvidence.error).toBeNull();
  expect(afterEvidence.data?.map(row=>row.status)).toEqual(["completed","scheduled","scheduled"]);
  const [closed,documented]=afterEvidence.data!;
  const move=(row:{id:string;updated_at:string},startsAt:string,key=randomUUID(),minutes=45)=>
   owner.rpc("ccp_coaching_reschedule_scheduled_session",{p_session:row.id,p_expected_revision:row.updated_at,
    p_new_start:startsAt,p_reviewed_local_start:startsAt.slice(0,19),p_reviewed_offset_minutes:0,p_location:null,
    p_duration_resolution:"specified",p_duration:minutes,p_reason:"Synthetic reviewed schedule change",p_request:key,p_confirmed:true});
  const rejectedKeys:string[]=[];
  for(const [row,newStart,message] of [
   [closed,"2060-01-10T14:00:00Z","STALE_OR_NONRESCHEDULABLE_SESSION"],
   [documented,"2060-01-16T14:00:00Z","RESCHEDULE_HAS_DOMAIN_EVIDENCE"],
   [documented,documented.starts_at,"RESCHEDULE_HAS_DOMAIN_EVIDENCE"],
  ] as const){
   const key=randomUUID();rejectedKeys.push(key);
   expect((await move(row,newStart,key,60)).error).toMatchObject({code:"23514",message});
  }
  for(const status of ["cancelled","scheduled"]){
   const key=randomUUID();rejectedKeys.push(key);
   expect((await commit(closed.id,closed.updated_at,{status},[],key)).error)
    .toMatchObject({code:"23514",message:"INVALID_LESSON_STATUS_TRANSITION"});
  }
  const missingRoster=randomUUID();rejectedKeys.push(missingRoster);
  expect((await commit(documented.id,documented.updated_at,{status:"cancelled"},[],missingRoster)).error)
   .toMatchObject({code:"23514",message:"INCOMPLETE_FROZEN_ROSTER"});
  const falseCancellation=randomUUID();rejectedKeys.push(falseCancellation);
  expect((await commit(documented.id,documented.updated_at,{status:"cancelled"},[att("Preserved actual attendance",mark.data.attendance[0].updated_at)],falseCancellation)).error?.code).toBe("23514");
  const receipts=await admin.from("agent_tool_receipts").select("idempotency_key").eq("teacher_id",teacherId).in("idempotency_key",rejectedKeys);
  expect(receipts.error).toBeNull();expect(receipts.data).toEqual([]);
  for(const db of [owner,admin])for(const patch of [{starts_at:"2060-01-16T14:00:00Z"},{local_timezone:"Asia/Jerusalem"},{slot_occurrence_date:"2060-01-16"}])
   expect((await db.from("teaching_sessions").update(patch).eq("id",documented.id)).error?.code).toBe("42501");
  expect(await rows()).toEqual(afterEvidence);

  const reviewedNotes=await commit(closed.id,closed.updated_at,{title:"Reviewed title correction",lessonNote:"Reviewed shared note correction"});
  expect(reviewedNotes.error).toBeNull();
  const reviewedAttendance=await commit(documented.id,documented.updated_at,{},[att("Reviewed attendance correction",mark.data.attendance[0].updated_at)]);
  expect(reviewedAttendance.error).toBeNull();
  expect(reviewedAttendance.data.attendance[0].note).toBe("Reviewed attendance correction");

  const moved=await move(pristine,"2060-01-23T12:00:00Z");
  expect(moved.error).toBeNull();expect(moved.data).toMatchObject({sessionId:pristine.id,preservedRoster:true});
  const afterMove=await rows();
  expect(afterMove.error).toBeNull();
  expect(afterMove.data).toMatchObject([
   {id:closed.id,status:"completed",title:"Reviewed title correction",lesson_note:"Reviewed shared note correction"},
   {id:documented.id,status:"scheduled"},
   {id:pristine.id,status:"scheduled",slot_id:rule.id,source_series_id:rule.id,slot_occurrence_date:dates[2]},
  ]);
  expect(Date.parse(afterMove.data![2].starts_at)).toBe(Date.parse("2060-01-23T12:00:00Z"));
  for(let i=0;i<dates.length;i++){
   const regenerated=await materialize(dates[i]);
   expect(regenerated).toMatchObject({existing:true,session:{id:afterMove.data![i].id}});
  }
  expect(await rows()).toEqual(afterMove);

  // Resolving an unrecorded one-off must not infer attendance, actual work,
  // a financial receipt or a family notification.
  for(const [startsAt,moveAt] of [["2060-01-25T12:00:00Z","2060-01-26T12:00:00Z"],["2020-01-01T12:00:00Z",null]] as const){
   const oneOff=await owner.rpc("ccp_coaching_create_session",{p_workplace:workplaceId,p_student:studentId,p_group:null,p_ad_hoc:null,
    p_start:startsAt,p_title:"Unrecorded one-off",p_location:null,p_duration_resolution:"specified",p_duration:45,
    p_lesson_note:"Plan notes do not claim attendance",p_request:randomUUID(),p_confirmed:true});
   expect(oneOff.error).toBeNull();
   const session=oneOff.data.session;
   let revision=session.updated_at;
   if(moveAt){
    const edited=await move(session,moveAt,randomUUID(),60);
    expect(edited.error).toBeNull();revision=edited.data.updatedAt;
   }
   const cancelled=await commit(session.id,revision,{status:"cancelled",instructorOutcome:"not_performed",
    instructorOutcomeNote:"Synthetic reviewed cancellation"},[{studentId,status:"teacher_cancelled",note:"Reviewed cancellation",
    cancelReason:"Synthetic cancellation",expectedUpdatedAt:null,notifyFamily:false}]);
   expect(cancelled.error).toBeNull();
   expect((await commit(session.id,cancelled.data.session.updated_at,{status:"scheduled"})).error)
    .toMatchObject({code:"23514",message:"INVALID_LESSON_STATUS_TRANSITION"});
   const attendance=await admin.from("session_attendance").select("status,actual_attended_minutes").eq("session_id",session.id);
   const outbox=await admin.from("ccp_delivery_outbox").select("id").eq("session_id",session.id);
   const financial=await admin.from("financial_obligations").select("id").eq("session_id",session.id);
   expect(attendance.error).toBeNull();expect(outbox.error).toBeNull();expect(financial.error).toBeNull();
   expect(attendance.data).toEqual([{status:"teacher_cancelled",actual_attended_minutes:null}]);
   expect(outbox.data).toEqual([]);expect(financial.data).toEqual([]);
  }
 }finally{
  await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
 }
});
