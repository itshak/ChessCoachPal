import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test as base} from "@playwright/test";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";
import {delegatedTool} from "./helpers/delegated-mcp";

// Each scenario gets its own disposable tenant, so global cancellation
// preferences and existing scheduled lessons cannot affect its assertions.
const test=base.extend<{privateTeacher:{email:string;password:string}}>({
 privateTeacher:async({},provide)=>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const email="private-session-"+randomUUID()+"@example.invalid",password=randomUUID()+"-Aa123!";
  const auth=await admin.auth.admin.createUser({email,password,email_confirm:true});
  expect(auth.error).toBeNull();
  const teacherId=auth.data.user!.id;
  try{
   expect((await admin.from("teachers").insert({id:teacherId,email,display_name:"Synthetic private-session fixture",
    preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
   await configureSyntheticStudentCapacity(admin,teacherId,8,3);
   expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone:"UTC",
    teacher_cancel_earns_makeup:true,makeup_credit_expiry_days:null})).error).toBeNull();
   await provide({email,password});
  }finally{
   await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
  }
 },
});

test("PARITY:PARITY-canonical-private-makeup canonical private lesson and verified make-up use one website/MCP SQL writer",
 async({page,request,baseURL,privateTeacher})=>{
 const origin=new URL(baseURL!).origin;
 const call=await delegatedTool(page,request,undefined,privateTeacher);
 const pupil=await call("ccp_students_create",{
  name:"Make-up pupil "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(pupil.error).toBeUndefined();
 const studentId=pupil.data.entityId as string;
 const workplace=await call("ccp_workplaces_create",{
  name:"Make-up school "+randomUUID(),timezone:"UTC",currency:"USD",
  locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const key=randomUUID();
 const create={
  studentId,workplaceId,date:"2079-09-10",time:"09:15",
  durationMinutes:45,durationResolution:"specified",location:{kind:"student_home",delivery_mode:"in_person",label:null,address:null,remote_platform:null,meeting_url:null},idempotencyKey:key,confirmed:true,
 };
 const web=await page.request.post("/api/coaching/calendar/private-sessions",{
  headers:{origin},data:create,
 });
 expect(web.status(),await web.text()).toBe(200);
 const first=await web.json();
 expect(first).toMatchObject({
  session:{student_id:studentId,workplace_id:workplaceId,
  duration_minutes:45,planned_location:create.location},replayed:false,
 });
 const replay=await call("ccp_private_sessions_create",{
  ...create,confirmed:true,
 });
 expect(replay.error).toBeUndefined();
 expect(replay.data.session.id).toBe(first.session.id);
 expect(replay.data.replayed).toBe(true);
 const changed=await call("ccp_private_sessions_create",{
  ...create,date:"2079-09-11",confirmed:true,
 });
 expect(changed.error?.code).toBe("23505");
 const auth=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await auth.auth.signInWithPassword(privateTeacher)).error).toBeNull();
 const roster=await auth.from("session_participants").select("student_id")
  .eq("session_id",first.session.id);
 expect(roster.error).toBeNull();
 expect(roster.data).toEqual([{student_id:studentId}]);
 const cancel=await call("ccp_sessions_cancel",{
  sessionId:first.session.id,expectedUpdatedAt:first.session.updated_at,
  changes:{status:"cancelled"},attendance:[{studentId,status:"teacher_cancelled",
   expectedUpdatedAt:null,note:"",cancelReason:"Teacher unavailable",noticeAt:null}],
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(cancel.error).toBeUndefined();
 const credits=await call("ccp_canonical_makeup_credits_list",{});
 expect(credits.error).toBeUndefined();
 const credit=credits.data.credits.find((c:{sourceSessionId:string;studentId:string})=>c.sourceSessionId===first.session.id&&c.studentId===studentId);
 expect(credit).toBeDefined();
 const makeupRequest={
  studentId,sourceSessionId:first.session.id,startsAt:"2079-09-18T08:00:00Z",
  expectedSourceRevision:credit.sourceRevision,expectedAttendanceRevision:credit.attendanceRevision,
  location:null,durationResolution:"specified",durationMinutes:45,idempotencyKey:randomUUID(),confirmed:true,
 };
 const makeup=await call("ccp_coaching_create_makeup",makeupRequest);
 expect(makeup.error).toBeUndefined();
 expect(makeup.data).toMatchObject({
  session:{makeup_for_session_id:first.session.id,makeup_for_student_id:studentId,
  duration_minutes:45},replayed:false,
 });
 const websiteReplay=await page.request.post("/api/coaching/makeup.create",{headers:{origin},data:makeupRequest});
 expect(websiteReplay.status(),await websiteReplay.text()).toBe(200);
 expect(await websiteReplay.json()).toEqual({...makeup.data,replayed:true});
 const double=await page.request.post("/api/coaching/makeup.create",{headers:{origin},
  data:{...makeupRequest,idempotencyKey:randomUUID(),startsAt:"2079-09-18T10:00:00Z"},
 });
 expect(double.status()).toBe(409);
 const foreign=await call("ccp_private_sessions_create",{
  ...create,studentId:randomUUID(),idempotencyKey:randomUUID(),
  confirmed:true,
 });
 expect(foreign.error?.code).toBe("NOT_FOUND");
 const ny=await call("ccp_workplaces_create",{
  name:"DST workplace "+randomUUID(),timezone:"America/New_York",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(ny.error).toBeUndefined();
 expect((await call("ccp_workplaces_enroll",{
  workplaceId:ny.data.entityId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const invalidDST=await page.request.post(
  "/api/coaching/calendar/private-sessions",{headers:{origin},data:{
   studentId,workplaceId:ny.data.entityId,
   date:"2027-03-14",time:"02:30",
   durationMinutes:45,durationResolution:"specified",location:null,idempotencyKey:randomUUID(),confirmed:true,
  }});
 expect(invalidDST.status(),await invalidDST.text()).toBe(400);
});

test("PARITY:PARITY-canonical-personal-private-lesson accepts an unassigned student in implicit personal coaching",async({page,request,baseURL,privateTeacher})=>{
 const origin=new URL(baseURL!).origin;
 const tool=await delegatedTool(page,request,undefined,privateTeacher);
 const student=await tool("ccp_students_create",{
  name:"Unassigned personal lesson learner "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 // Explicit club/school selection must not silently enroll a learner.
 // This is distinct from using the teacher's implicit personal workspace.
 const school=await tool("ccp_workplaces_create",{
  name:"Unenrolled named school "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(school.error).toBeUndefined();
 const deniedInput={studentId,workplaceId:school.data.entityId as string,
  date:"2081-05-11",time:"10:00",durationMinutes:45,
  location:null,durationResolution:"specified",idempotencyKey:randomUUID(),confirmed:true};
 const denied=await page.request.post("/api/coaching/calendar/private-sessions",{
  headers:{origin},data:deniedInput,
 });
 expect(denied.status(),await denied.text()).toBe(409);
 expect((await tool("ccp_private_sessions_create",{
  ...deniedInput,idempotencyKey:randomUUID(),confirmed:true,
 })).error?.code).toBe("23514");
 // No workplace enrollment: personal/private lessons must work for a
 // newly created student, while explicit school workplaces remain scoped.
 const key=randomUUID();
 const input={studentId,workplaceId:null,date:"2081-05-12",
  time:"10:00",durationMinutes:45,location:null,durationResolution:"specified",idempotencyKey:key,confirmed:true};
 const browser=await page.request.post("/api/coaching/calendar/private-sessions",{headers:{origin},data:input});
 expect(browser.status(),await browser.text()).toBe(200);
 const created=await browser.json();
 expect(created).toMatchObject({session:{student_id:studentId},replayed:false});
 const replay=await tool("ccp_private_sessions_create",{...input,confirmed:true});
 expect(replay.error).toBeUndefined();
 expect(replay.data).toMatchObject({session:{id:created.session.id},replayed:true});
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await db.auth.signInWithPassword(privateTeacher)).error).toBeNull();
 const person=await db.from("session_participants").select("student_id")
  .eq("session_id",created.session.id).single();
 expect(person.error).toBeNull();
 expect(person.data?.student_id).toBe(studentId);
 const direct=await tool("ccp_coaching_create_session",{
  workplaceId:null,studentId,groupId:null,adHocStudents:null,title:"Private chess lesson",
  startsAt:new Date(created.session.starts_at).toISOString(),lessonNote:"",
  location:null,durationResolution:"specified",durationMinutes:45,idempotencyKey:key,confirmed:true});
 expect(direct.error).toBeUndefined();
 expect(direct.data).toMatchObject({session:{id:created.session.id},replayed:true});
 const personalMembership=await db.from("workplace_enrollments")
  .select("student_id,workplace_id,starts_on,start_date_unknown,source").eq("student_id",studentId)
  .eq("workplace_id",created.session.workplace_id);
 expect(personalMembership.error).toBeNull();
 expect(personalMembership.data).toEqual([{
  student_id:studentId,workplace_id:created.session.workplace_id,
  starts_on:input.date,start_date_unknown:false,source:"manual",
 }]);
 const schoolMembership=await db.from("workplace_enrollments")
  .select("id").eq("student_id",studentId)
  .eq("workplace_id",school.data.entityId as string);
 expect(schoolMembership.error).toBeNull();
 expect(schoolMembership.data).toEqual([]);
 // A later request for a date before the established membership must
 // not backdate or replace it, even through the native MCP entry point.
 const earlier=await tool("ccp_private_sessions_create",{
  ...input,date:"2081-05-10",idempotencyKey:randomUUID(),
 });
 expect(earlier.error?.code).toBe("23514");
 const unchanged=await db.from("workplace_enrollments")
  .select("student_id,workplace_id,starts_on,start_date_unknown,source")
  .eq("student_id",studentId);
 expect(unchanged.error).toBeNull();
 expect(unchanged.data).toEqual(personalMembership.data);
});
