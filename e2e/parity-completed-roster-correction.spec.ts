import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {fixturePriorMembership,fixtureOwner} from "./helpers/native-daily-fixture";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";
import {reviewedJoin} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

/**
 * Real delegated OAuth and authenticated browser operations exercise the
 * same SQL correction. No fake tool list, manual DB patch or completion-by-
 * naming: original attendance is auditable, no group roster is rewritten.
 */
isolatedTeacherTest("PARITY:PARITY-calendar-correct-frozen-history completes group roster correction with atomic audit/replay",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const create=async(name:string,payload:Record<string,unknown>)=>{
   const result=await call(name,payload);
   expect(result.error,JSON.stringify(result)).toBeUndefined();
   return result.data.entityId as string;
 };
 const workplaceId=await create("ccp_workplaces_create",{
   name:"Roster correction "+randomUUID(),timezone:"UTC",locale:"en",
   currency:"USD",policy:{},idempotencyKey:randomUUID(),
 });
 const studentA=await create("ccp_students_create",{
   name:"Frozen alpha "+randomUUID(),idempotencyKey:randomUUID(),
 });
 const studentB=await create("ccp_students_create",{
   name:"Frozen beta "+randomUUID(),idempotencyKey:randomUUID(),
 });
 const studentC=await create("ccp_students_create",{
   name:"Historical late entrant "+randomUUID(),idempotencyKey:randomUUID(),
 });
 const groupId=await create("ccp_groups_create",{
   workplaceId,name:"Historical correcting class",idempotencyKey:randomUUID(),
 });
 const {createClient}=await import("@supabase/supabase-js");
 const dbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 await fixtureOwner(dbUrl,isolatedTeacher);
 const admin=createClient(dbUrl,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const start=new Date(Date.now()-3*86400000).toISOString().slice(0,10);
 for(const studentId of [studentA,studentB,studentC])
  await fixturePriorMembership(admin,dbUrl,workplaceId,studentId,start);
 const join=async(studentId:string)=>{
  const result=await call("ccp_groups_enroll",{groupId,studentId,startsOn:start,endsOn:null,idempotencyKey:randomUUID(),confirmed:true});
  expect(result.error).toBeUndefined();
 };
 await join(studentA);await join(studentB);
 const createdSession=await call("ccp_sessions_create",{
  studentId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
   workplaceId,groupId,title:"Completed rook endgame",
   startsAt:start+"T14:00:00.000Z",durationMinutes:60,
   lessonNote:"Original group lesson",idempotencyKey:randomUUID(),
 });
 expect(createdSession.error).toBeUndefined();
 const sessionId=createdSession.data.session.id as string;
 const browserAttendance=await page.request.post("/api/agent/v1",{data:{
   action:"attendance.record",sessionId,studentId:studentB,
   status:"absent",note:"Originally marked absent, requires correction",noticeAt:null,cancelReason:"",
   expectedUpdatedAt:null,expectedSessionUpdatedAt:createdSession.data.session.updated_at,idempotencyKey:randomUUID(),confirmed:true,
 }});
 expect(browserAttendance.status(),await browserAttendance.text()).toBe(200);
 const details=await call("ccp_sessions_details",{sessionId});
 expect(details.error).toBeUndefined();
 const attendance=await call("ccp_attendance_preview",{sessionId});
 expect(attendance.error).toBeUndefined();
 const completed=await call("ccp_sessions_complete",{
   sessionId,expectedUpdatedAt:details.data.updated_at,observations:reviewedPlannedTeaching(details.data),
   idempotencyKey:randomUUID(),confirmed:true,
   attendance:attendance.data.attendance.map((row:{
     student_id:string;status:string;note:string;updated_at:string;
   })=>({
     studentId:row.student_id,
     status:row.status==="absent"?"absent":"present",
     note:row.note,
     expectedUpdatedAt:row.updated_at,
   })),
 });
 expect(completed.error).toBeUndefined();

 const url="/api/coaching/sessions/"+sessionId+"/roster";
 const siteBefore=await page.request.get(url);
 expect(siteBefore.status(),await siteBefore.text()).toBe(200);
 const preview=await siteBefore.json();
 expect(preview.studentIds.slice().sort()).toEqual([studentA,studentB].sort());
 expect(preview.status).toBe("completed");
 const mcpBefore=await call("ccp_sessions_roster_preview",{sessionId});
 expect(mcpBefore.error).toBeUndefined();
 expect(mcpBefore.data.studentIds).toEqual(preview.studentIds);
 expect(mcpBefore.data.updatedAt).toBe(preview.updatedAt);

 // Membership is a separate confirmed operation; historical correction
 // must never invent group enrollment or charge a new pupil.
 const ineligible=await call("ccp_sessions_roster_correct",{sessionId,studentIds:[studentA,studentC],
   expectedUpdatedAt:preview.updatedAt,idempotencyKey:randomUUID(),reason:"Synthetic ineligible pupil review",confirmed:true});
 expect(ineligible.error?.code).toBe("CONFLICT");
 await join(studentC);
 const args={
   sessionId,studentIds:[studentA,studentC],
   expectedUpdatedAt:preview.updatedAt,idempotencyKey:randomUUID(),
   reason:"Correct mistaken historical attendee after coach review",
   confirmed:true,
 };
 const denied=await call("ccp_sessions_roster_correct",{
   ...args,confirmed:false,
 });
 expect(denied.error?.code).toBe("VALIDATION_ERROR");
 const revised=await call("ccp_sessions_roster_correct",args);
 expect(revised.error).toBeUndefined();
 expect(revised.data.removedStudentIds).toEqual([studentB]);
 expect(revised.data.addedStudentIds).toEqual([studentC]);
 const replay=await call("ccp_sessions_roster_correct",args);
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...revised.data,replayed:true});
 const changedKey=await call("ccp_sessions_roster_correct",{
   ...args,reason:"Different historical reason, same request key",
 });
 expect(changedKey.error?.code).toBe("CONFLICT");
 const stale=await call("ccp_sessions_roster_correct",{
   ...args,idempotencyKey:randomUUID(),
 });
 expect(stale.error?.code).toBe("CONFLICT");

 const siteAfter=await page.request.get(url);
 expect(siteAfter.status(),await siteAfter.text()).toBe(200);
 const current=await siteAfter.json();
 expect(current.studentIds.slice().sort()).toEqual([studentA,studentC].sort());
 expect(current.updatedAt).not.toBe(preview.updatedAt);
 const register=await page.request.post("/api/agent/v1",{data:{
   action:"attendance.list",sessionId,
 }});
 expect(register.status(),await register.text()).toBe(200);
 const marks=(await register.json()).data as {student_id:string;status:string}[];
 expect(marks.map(x=>x.student_id).sort()).toEqual([studentA,studentC].sort());
 expect(marks.find(x=>x.student_id===studentC)?.status).toBe("unmarked");

 const publicAudit=await call("ccp_sessions_roster_revisions_list",{sessionId});
 expect(publicAudit.error).toBeUndefined();
 expect(publicAudit.data.corrections).toHaveLength(1);
 expect(publicAudit.data.corrections[0].removedAttendanceCount).toBe(1);
 expect(publicAudit.data.corrections[0].removedAttendance).toBeUndefined();
 const refusedPrivate=await call("ccp_sessions_roster_revisions_list",{
   sessionId,includePrivate:true,
 });
 expect(refusedPrivate.error?.code).toBe("VALIDATION_ERROR");
 const privateAudit=await call("ccp_sessions_roster_revisions_list",{
   sessionId,includePrivate:true,confirmed:true,
 });
 expect(privateAudit.error).toBeUndefined();
 expect(privateAudit.data.corrections[0].removedAttendance[0].student_id).toBe(studentB);
 expect(privateAudit.data.corrections[0].removedAttendance[0].note)
   .toBe("Originally marked absent, requires correction");
 expect(privateAudit.data.corrections[0].removedParticipants[0]).toMatchObject({session_id:sessionId,student_id:studentB,group_membership_revision:1});
 expect(publicAudit.data.corrections[0]).not.toHaveProperty("removedParticipants");
 const siteAudit=await page.request.get(url+"?revisions=true&includePrivate=true&confirmed=true");
 expect(siteAudit.status(),await siteAudit.text()).toBe(200);
 expect((await siteAudit.json()).corrections).toEqual(privateAudit.data.corrections);
 expect((await page.request.get(url+"?revisions=true&includePrivate=true")).status()).toBe(400);

 // Browser corrections must be visible to delegated MCP, with the original
 // audited attendance still retrievable even though current row has changed.
 const browserCorrection=await page.request.post(url,{headers:{origin:new URL(page.url()).origin},data:{
   studentIds:[studentA,studentB,studentC],expectedUpdatedAt:current.updatedAt,
   idempotencyKey:randomUUID(),reason:"Reinstate pupil for signed class list",
   confirmed:true,
 }});
 expect(browserCorrection.status(),await browserCorrection.text()).toBe(200);
 const modelFinal=await call("ccp_sessions_roster_preview",{sessionId});
 expect(modelFinal.error).toBeUndefined();
 expect(modelFinal.data.studentIds.slice().sort()).toEqual([studentA,studentB,studentC].sort());
 const history=await call("ccp_sessions_roster_revisions_list",{sessionId});
 expect(history.error).toBeUndefined();
 expect(history.data.corrections).toHaveLength(2);
 expect(history.data.corrections[1].previousStudentIds).toEqual([studentA,studentB].sort());
 expect(history.data.corrections[0].previousStudentIds).toEqual([studentA,studentC].sort());

 // A foreign or invented learner ID cannot be slipped into history.
 const bad=await page.request.post(url,{headers:{origin:new URL(page.url()).origin},data:{
   studentIds:[studentA,randomUUID()],expectedUpdatedAt:modelFinal.data.updatedAt,
   idempotencyKey:randomUUID(),reason:"Do not attach unowned student",
   confirmed:true,
 }});
 expect(bad.status()).toBe(404);
 const still=await call("ccp_sessions_roster_preview",{sessionId});
 expect(still.data.studentIds.slice().sort()).toEqual([studentA,studentB,studentC].sort());
});

isolatedTeacherTest("PARITY:PARITY-session-roster-foreign-tenant denies snapshot, confidential audit and corrections in website and MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {createClient}=await import("@supabase/supabase-js");
 const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 const email="foreign-roster-"+randomUUID()+"@example.com";
 const created=await admin.auth.admin.createUser({
  email,password:"SyntheticRosterTenant-123!",email_confirm:true,
 });
 expect(created.error).toBeNull();
 const teacherId=created.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({
   id:teacherId,email,display_name:"Foreign historical teacher",
   })).error).toBeNull();
  const workplace=await admin.from("workplaces").insert({
   teacher_id:teacherId,name:"Foreign chess school",timezone:"UTC",
  }).select("id").single();
  expect(workplace.error).toBeNull();
  const pupil=await admin.from("students").insert({
   teacher_id:teacherId,name:"Unrelated roster learner",
  }).select("id").single();
  expect(pupil.error).toBeNull();
  const studentId=pupil.data!.id as string;
  const workplaceId=workplace.data!.id as string;
  expect((await admin.from("workplace_enrollments").insert({
   teacher_id:teacherId,workplace_id:workplaceId,student_id:studentId,starts_on:new Date().toISOString().slice(0,10),
  })).error).toBeNull();
  const signed=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  expect((await signed.auth.signInWithPassword({email,password:"SyntheticRosterTenant-123!"})).error).toBeNull();
  const session=await signed.rpc("ccp_coaching_create_session",{p_workplace:workplaceId,p_student:studentId,p_group:null,p_ad_hoc:null,
   p_start:"2054-01-01T12:00:00.000Z",p_title:"Other teacher's private history",p_lesson_note:"",
   p_location:null,p_duration_resolution:"specified",p_duration:60,p_request:randomUUID(),p_confirmed:true});
  expect(session.error).toBeNull();
  const id=session.data.session.id as string;
  // The current canonical private-session trigger freezes this learner
  // into the roster at session creation, so a second insert is a duplicate.
  const frozen=await admin.from("session_participants").select("student_id")
    .eq("session_id",id);
  expect(frozen.error).toBeNull();
  expect(frozen.data?.map(row=>row.student_id)).toEqual([studentId]);

  const site=await page.request.get("/api/coaching/sessions/"+id+"/roster");
  expect(site.status(),await site.text()).toBe(404);
  const model=await call("ccp_sessions_roster_preview",{sessionId:id});
  expect(model.error?.code).toBe("NOT_FOUND");
  const privateSite=await page.request.get(
   "/api/coaching/sessions/"+id+"/roster?revisions=true&includePrivate=true&confirmed=true");
  expect(privateSite.status(),await privateSite.text()).toBe(404);
  const privateModel=await call("ccp_sessions_roster_revisions_list",{
   sessionId:id,includePrivate:true,confirmed:true,
  });
  expect(privateModel.error?.code).toBe("NOT_FOUND");

  const correction={
   studentIds:[studentId],expectedUpdatedAt:session.data.session.updated_at,
   idempotencyKey:randomUUID(),reason:"Try to edit another tenant's snapshot",
   confirmed:true,
  };
  const deniedWeb=await page.request.post(
   "/api/coaching/sessions/"+id+"/roster",{headers:{origin:new URL(page.url()).origin},data:correction});
  expect(deniedWeb.status(),await deniedWeb.text()).toBe(404);
  const deniedMcp=await call("ccp_sessions_roster_correct",{
   sessionId:id,...correction,idempotencyKey:randomUUID(),
  });
  expect(deniedMcp.error?.code).toBe("NOT_FOUND");
  const still=await admin.from("teaching_sessions")
   .select("updated_at,title").eq("id",id).single();
  expect(still.error).toBeNull();
  expect(still.data!.updated_at).toBe(session.data.session.updated_at);
  expect(still.data!.title).toBe("Other teacher's private history");
 }finally{
  await eraseNativeSeriesFixture(admin,process.env.NEXT_PUBLIC_SUPABASE_URL!,teacherId,email,"SyntheticRosterTenant-123!");
 }
});

isolatedTeacherTest("PARITY: reviewed future roster corrections share exact schemas, revision checks, audit and replay",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const run=async(name:string,input:Record<string,unknown>)=>{const r=await call(name,input);expect(r.error).toBeUndefined();return r.data;};
 const workplaceId=(await run("ccp_workplaces_create",{name:"Future roster "+randomUUID(),timezone:"UTC",currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID()})).entityId;
 const groupId=(await run("ccp_groups_create",{workplaceId,name:"Future roster class",idempotencyKey:randomUUID()})).entityId;
 const students:string[]=[];
 for(let i=0;i<3;i++){
  const id=(await run("ccp_students_create",{name:"Future roster learner "+randomUUID(),idempotencyKey:randomUUID()})).entityId;
  await run("ccp_groups_enroll",await reviewedJoin(call,workplaceId,groupId,id));students.push(id);
 }
 const startsAt=new Date(Date.now()+8*86400000).toISOString();
 const created=await run("ccp_sessions_create",{workplaceId,studentId:null,groupId,adHocStudents:null,title:"Future reviewed roster",
  startsAt,durationMinutes:45,durationResolution:"specified",location:null,lessonNote:"",idempotencyKey:randomUUID(),confirmed:true});
 const sessionId=created.session.id,path="/api/coaching/sessions/"+sessionId+"/roster",headers={origin:new URL(page.url()).origin};
 const preview=await run("ccp_sessions_roster_preview",{sessionId});
 const before=await page.request.get(path);expect(before.status()).toBe(200);expect(await before.json()).toEqual(preview);
 expect(preview.studentIds).toHaveLength(3);
 const body={studentIds:students.slice(0,2),expectedUpdatedAt:preview.updatedAt,idempotencyKey:randomUUID(),reason:"Reviewed future attendance list",confirmed:true};
 const invalid=await page.request.post(path,{headers,data:{...body,studentIds:[students[0],students[0]]}});expect(invalid.status()).toBe(400);
 const site=await page.request.post(path,{headers,data:body});expect(site.status(),await site.text()).toBe(200);
 const receipt=await site.json();
 expect(receipt.removedStudentIds).toEqual([students[2]]);
 const replay=await run("ccp_sessions_roster_correct",{sessionId,...body});
 expect(replay).toEqual({...receipt,replayed:true});
 const stale=await call("ccp_sessions_roster_correct",{sessionId,...body,studentIds:[...students],idempotencyKey:randomUUID()});
 expect(stale.error?.code).toBe("CONFLICT");
 const current=await run("ccp_sessions_roster_preview",{sessionId});
 expect(current.studentIds).toEqual(students.slice(0,2).sort());
 const audit=await run("ccp_sessions_roster_revisions_list",{sessionId});
 expect(audit.corrections).toHaveLength(1);
 const webAudit=await page.request.get(path+"?revisions=true");expect(webAudit.status()).toBe(200);expect(await webAudit.json()).toEqual(audit);
});
