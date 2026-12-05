import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {SEED_TEACHER} from "./helpers/auth";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createScopedPortalAccess} from "./helpers/canonical-payer";

test("PARITY:PARITY-canonical-portal-atomic-replay scoped contact cancels one frozen canonical participant, with atomic replay and no teacher impersonation",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const student=await call("ccp_students_create",{
  name:"Guardian canonical cancellation "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 const workplace=await call("ccp_workplaces_create",{
  name:"Guardian workplace "+randomUUID(),timezone:"UTC",currency:"USD",
  locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const {token:portalToken}=await createScopedPortalAccess(call,page,{
  studentId,workplaceId,permissions:["cancel"],
 });
 const created=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  workplaceId,studentId,title:"Upcoming private lesson",
  startsAt:"2059-07-09T15:00:00Z",durationMinutes:60,
  lessonNote:"",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const url="/api/portal/"+encodeURIComponent(portalToken)+
  "/sessions/"+sessionId+"/students/"+studentId+"/cancel";
 const [first,second]=await Promise.all([
  page.request.post(url,{data:{note:"School tournament"}}),
  page.request.post(url,{data:{note:"School tournament"}}),
 ]);
 expect(first.status(),await first.text()).toBe(200);
 expect(second.status(),await second.text()).toBe(200);
 const a=await first.json(),b=await second.json();
 expect([a.replayed,b.replayed].sort()).toEqual([false,true]);
 expect(a.noticeAt).toBe(b.noticeAt);
 const signed=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await signed.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 const saved=await signed.from("session_attendance")
  .select("status,notice_at,cancel_reason,cancelled_by")
  .eq("session_id",sessionId).eq("student_id",studentId).single();
 expect(saved.error).toBeNull();
 expect(saved.data).toMatchObject({
  status:"student_cancelled",cancel_reason:"School tournament",
  cancelled_by:"student",notice_at:a.noticeAt,
 });
 const replay=await page.request.post(url,{data:{note:"Change the reason"}});
 expect(replay.status(),await replay.text()).toBe(200);
 expect((await replay.json()).replayed).toBe(true);
 const unauth=await page.request.post(
  "/api/portal/"+encodeURIComponent("x".repeat(40))+
  "/sessions/"+sessionId+"/students/"+studentId+"/cancel",
  {data:{note:"Unauthorized"}});
 expect(unauth.status()).toBe(404);
 const register=await call("ccp_attendance_preview",{sessionId});
 expect(register.error).toBeUndefined();
 expect(register.data.attendance.find((r:{student_id:string})=>
  r.student_id===studentId).status).toBe("student_cancelled");
 const details=await call("ccp_sessions_details",{sessionId});
 expect(details.error).toBeUndefined();
 expect(details.data.status).toBe("scheduled");
});


test("PARITY:PARITY-canonical-portal-marked-and-past-guard denies a guest overwrite or retroactive cancellation",async({page,request})=>{
 const tool=await delegatedTool(page,request);
 const learner=await tool("ccp_students_create",{
  name:"Portal conflict learner "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(learner.error).toBeUndefined();
 const studentId=learner.data.entityId as string;
 const work=await tool("ccp_workplaces_create",{
  name:"Portal historical classroom "+randomUUID(),timezone:"UTC",currency:"USD",
  locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(work.error).toBeUndefined();
 const workplaceId=work.data.entityId as string;
 expect((await tool("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const {token}=await createScopedPortalAccess(tool,page,{
  studentId,workplaceId,permissions:["cancel"],
 });
 const create=async (startsAt:string,title:string)=>{
  const created=await tool("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
   workplaceId,studentId,startsAt,title,durationMinutes:45,
   lessonNote:"",idempotencyKey:randomUUID(),
  });
  expect(created.error).toBeUndefined();
  return created.data.session.id as string;
 };
 const future=await create("2090-06-19T13:00:00Z","Portal locked after teacher marking");
 // A synthetic historical period avoids colliding with another parallel
 // scheduling test at the seed teacher's midnight.
 const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 const signed=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await signed.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 const teacherId=(await signed.auth.getUser()).data.user!.id;
 const oldPeriod=await admin.from("workplace_enrollments").insert({
  teacher_id:teacherId,student_id:studentId,workplace_id:workplaceId,
  starts_on:"2010-01-01",ends_on:"2010-12-31",source:"legacy_operator",
 });
 expect(oldPeriod.error).toBeNull();
 const day=2+parseInt(randomUUID().slice(0,8),16)%300;
 const past=await create(new Date(Date.UTC(2010,0,day,12,0,0)).toISOString(),
   "Past session cannot be cancelled");
 const marked=await tool("ccp_session_attendance_set",{
  sessionId:future,studentId,status:"present",note:"Lesson already marked",
  noticeAt:null,cancelReason:"",expectedUpdatedAt:null,
  idempotencyKey:randomUUID(),expectedSessionUpdatedAt:(await tool("ccp_sessions_details",{sessionId:future})).data.updated_at,confirmed:true,
 });
 expect(marked.error).toBeUndefined();
 const portal=(sessionId:string)=>"/api/portal/"+encodeURIComponent(token)+
  "/sessions/"+sessionId+"/students/"+studentId+"/cancel";
 const deniedMarked=await page.request.post(portal(future),{
  data:{note:"Please change today's result"},
 });
 expect(deniedMarked.status(),await deniedMarked.text()).toBe(409);
 const deniedPast=await page.request.post(portal(past),{
  data:{note:"Too late to cancel"},
 });
 // Historical session lies outside current grant scope; opaque denial.
 expect(deniedPast.status(),await deniedPast.text()).toBe(404);
 const teacherFuture=await tool("ccp_session_attendance_list",{sessionId:future});
 expect(teacherFuture.error).toBeUndefined();
 expect(teacherFuture.data).toHaveLength(1);
 expect(teacherFuture.data[0].status).toBe("present");
 expect(teacherFuture.data[0].noticeAt).toBeNull();
 const teacherPast=await page.request.get(
  "/api/coaching/sessions/"+past+"/attendance");
 expect(teacherPast.status(),await teacherPast.text()).toBe(200);
 expect(await teacherPast.json()).toMatchObject([
  {studentId,status:"unmarked",noticeAt:null},
 ]);
});
