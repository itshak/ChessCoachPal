import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

test("PARITY: canonical make-up credits are frozen participant-scoped, listed by web and MCP, and consumed once",async({page,request,baseURL})=>{
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const email="native-lifecycle-"+randomUUID()+"@example.invalid",password=randomUUID()+"-Aa123!";
 const auth=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(auth.error).toBeNull();
 const teacherId=auth.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({id:teacherId,email,display_name:"Synthetic Make-up fixture",
   preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  await configureSyntheticStudentCapacity(admin,teacherId,8,3);
  expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone:"UTC",teacher_cancel_earns_makeup:true})).error).toBeNull();
  const tool=await delegatedTool(page,request,undefined,{email,password});
 const student=await tool("ccp_students_create",{
  name:"Makeup pupil "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 const workplace=await tool("ccp_workplaces_create",{
  name:"Makeup group "+randomUUID(),timezone:"UTC",currency:"USD",
  locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await tool("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const sourceDate=new Date(Date.UTC(2074,0,1)+
   (Number.parseInt(randomUUID().slice(0,8),16)%300)*86400000)
   .toISOString().slice(0,10);
 const source=await tool("ccp_sessions_create",{
  workplaceId,studentId,title:"Cancelled private class",
  startsAt:sourceDate+"T14:00:00.000Z",durationMinutes:45,
  groupId:null,adHocStudents:null,location:null,durationResolution:"specified",confirmed:true,
  lessonNote:"",idempotencyKey:randomUUID(),
 });
 expect(source.error).toBeUndefined();
 const sourceSessionId=source.data.session.id as string;
 const teacherCancel=await tool("ccp_sessions_cancel",{
  sessionId:sourceSessionId,expectedUpdatedAt:source.data.session.updated_at,
  changes:{status:"cancelled"},attendance:[{studentId,status:"teacher_cancelled",
   note:"Teacher absence",cancelReason:"Teacher sick",noticeAt:null,expectedUpdatedAt:null}],
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(teacherCancel.error).toBeUndefined();
 const web=await page.request.get("/api/coaching/calendar/makeup-credits");
 expect(web.status(),await web.text()).toBe(200);
 const webRows=(await web.json()).credits as Array<Record<string,unknown>>;
 const mcp=await tool("ccp_canonical_makeup_credits_list",{});
 expect(mcp.error).toBeUndefined();
 const webOwned=webRows.filter(x=>x.studentId===studentId&&x.sourceSessionId===sourceSessionId);
 const mcpOwned=(mcp.data.credits as Array<Record<string,unknown>>)
  .filter(x=>x.studentId===studentId&&x.sourceSessionId===sourceSessionId);
 expect(webOwned).toEqual(mcpOwned);
 expect(webOwned).toHaveLength(1);
 expect(webOwned[0]).toMatchObject({
  studentId,sourceSessionId,status:"teacher_cancelled",durationMinutes:45,
  sourceRevision:teacherCancel.data.session.updated_at,
 });
 const makeupDate=new Date(Date.parse(sourceDate+"T00:00:00.000Z")+86400000)
  .toISOString().slice(0,10);
 const key=randomUUID();
 const input={studentId,sourceSessionId,startsAt:makeupDate+"T16:00:00.000Z",
  expectedSourceRevision:webOwned[0].sourceRevision,
  expectedAttendanceRevision:webOwned[0].attendanceRevision,
  location:null,durationResolution:"specified",durationMinutes:45,idempotencyKey:key,confirmed:true};
 const endpoint="/api/coaching/makeup.create";
 const create=await page.request.post(endpoint,{headers:{origin},data:input});
 expect(create.status(),await create.text()).toBe(200);
 const receipt=await create.json();
 expect(receipt).toMatchObject({session:{student_id:studentId,workplace_id:workplaceId,
  makeup_for_session_id:sourceSessionId,makeup_for_student_id:studentId},replayed:false});
 const replay=await tool("ccp_coaching_create_makeup",input);
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...receipt,replayed:true});
 const after=await page.request.get("/api/coaching/calendar/makeup-credits");
 expect(after.status(),await after.text()).toBe(200);
 expect((await after.json()).credits.filter((x:{studentId:string})=>x.studentId===studentId))
  .toHaveLength(0);
 const duplicate=await page.request.post(endpoint,{headers:{origin},
  data:{...input,idempotencyKey:randomUUID()},
 });
 expect(duplicate.status(),await duplicate.text()).toBe(409);
 }finally{
  await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
 }
});
