import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-canonical-calendar-all-operations-foreign-coach denies calendar, private, recurrence, attendance and notes across both clients",async({page,request,browser,isolatedTeacher})=>{
 const tool=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:invoiceTestOrigin};
 const learner=await tool("ccp_students_create",{
  name:"Protected tenant lesson "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(learner.error).toBeUndefined();
 const studentId=learner.data.entityId as string;
 const workplace=await tool("ccp_workplaces_create",{
  name:"Private calendar tenancy "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await tool("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const lesson=await tool("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  workplaceId,studentId,title:"Owner-only private meeting",
  startsAt:"2094-04-20T13:00:00Z",durationMinutes:60,
  lessonNote:"Private teacher agenda",idempotencyKey:randomUUID(),
 });
 expect(lesson.error).toBeUndefined();
 const sessionId=lesson.data.session.id as string;
 const note=await page.request.put("/api/coaching/sessions/"+sessionId+"/notes",{
  data:{studentId,body:"Family-safe teaching memory",
   privateBody:"Never cross tenant",sharedWithContacts:false,
   sendEmail:false,expectedUpdatedAt:null,idempotencyKey:randomUUID()},
 });
 expect(note.status(),await note.text()).toBe(200);
 const date=new Date(Date.UTC(2094,0,1)+
  (Number.parseInt(randomUUID().slice(0,8),16)%250)*86400000)
  .toISOString().slice(0,10);
 const create={studentId,workplaceId,groupId:null,weekday:new Date(date+"T00:00:00Z").getUTCDay(),
  localTime:"09:00",durationMinutes:45,durationResolution:"specified",location:null,from:date,to:date,...reviewedKey()};
 const slot=await page.request.post("/api/coaching/calendar/slots",{headers,data:create});
 expect(slot.status(),await slot.text()).toBe(200);
 const receipt=await slot.json(),slotId=receipt.series.id;
 const replay=await tool("ccp_recurring_slots_create",create);
 expect(replay.error).toBeUndefined();expect(replay.data).toEqual({...receipt,replayed:true});
 const ownerSlots=await page.request.get("/api/coaching/calendar/slots?studentId="+studentId);
 expect(ownerSlots.status()).toBe(200);
 const record=(await ownerSlots.json()).find((x:{id:string})=>x.id===slotId);
 expect(record?.updated_at).toBeTruthy();
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!, service=process.env.SUPABASE_SERVICE_ROLE_KEY!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,service,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const email="canonical-foreign-"+randomUUID()+"@example.com";
 const password="SyntheticOtherCoach-123!";
 const account=await admin.auth.admin.createUser({
  email,password,email_confirm:true,
 });
 expect(account.error).toBeNull();
 const teacherId=account.data.user!.id;
 const contextB=await browser.newContext({baseURL:"http://localhost:3000"});
 try{
  expect((await admin.from("teachers").insert({
   id:teacherId,email,display_name:"Other calendar coach",
  })).error).toBeNull();
  const otherPage=await contextB.newPage();
  const otherTool=await delegatedTool(otherPage,request,
   "coach:read coach:write",{email,password});
  const webSlots=await otherPage.request.get(
   "/api/coaching/calendar/slots?studentId="+studentId);
  expect(webSlots.status(),await webSlots.text()).toBe(200);
  expect(await webSlots.json()).toEqual([]);
  const modelSlots=await otherTool("ccp_recurring_slots_list",{studentId});
  expect(modelSlots.error).toBeUndefined();
  expect(modelSlots.data).toEqual([]);
  expect((await otherPage.request.get(
   "/api/coaching/sessions/"+sessionId+"/attendance")).status()).toBe(404);
  expect((await otherPage.request.get(
   "/api/coaching/sessions/"+sessionId+"/notes")).status()).toBe(404);
  expect((await otherTool("ccp_session_attendance_list",{
   sessionId,
  })).error?.code).toBe("NOT_FOUND");
  expect((await otherTool("ccp_session_notes_list",{
   sessionId,includePrivate:false,
  })).error?.code).toBe("NOT_FOUND");
  expect((await otherTool("ccp_sessions_details",{
   sessionId,
  })).error?.code).toBe("NOT_FOUND");
  const edit={slotId,cutoff:date,localTime:"10:00",location:null,durationResolution:"specified",
   durationMinutes:45,expectedUpdatedAt:record.updated_at,...reviewedKey()};
  const foreignSlot=await otherTool("ccp_recurring_slots_update",edit);
  expect(foreignSlot.error?.code).toBe("42501");
  const {slotId:ownedId,...change}=edit;
  const siteSlot=await otherPage.request.patch("/api/coaching/calendar/slots/"+ownedId,{headers,data:change});
  expect(siteSlot.status()).toBe(404);
  expect((await siteSlot.json()).code).toBe(foreignSlot.error?.code);
  const retirement={cutoff:date,expectedUpdatedAt:record.updated_at,...reviewedKey()};
  const siteRetire=await otherPage.request.delete("/api/coaching/calendar/slots/"+slotId,{headers,data:retirement});
  expect(siteRetire.status()).toBe(404);
  expect((await otherTool("ccp_recurring_slots_delete",{slotId,...retirement})).error?.code).toBe((await siteRetire.json()).code);
  const input={studentId,workplaceId,date:"2094-07-20",time:"11:00",durationMinutes:45,
   durationResolution:"specified",location:null,...reviewedKey()};
  expect((await otherTool("ccp_private_sessions_create",input)).error?.code).toBe("NOT_FOUND");
  const deniedPrivate=await otherPage.request.post("/api/coaching/calendar/private-sessions",{headers,data:input});
  expect(deniedPrivate.status(),await deniedPrivate.text()).toBe(404);
  const attendance={studentId,status:"present",note:"",noticeAt:null,cancelReason:"",
   expectedSessionUpdatedAt:lesson.data.session.updated_at,expectedUpdatedAt:null,notifyFamily:false,...reviewedKey()};
  const deniedAttendance=await otherTool("ccp_session_attendance_set",{sessionId,...attendance});
  expect(deniedAttendance.error?.code).toBe("NOT_FOUND");
  const deniedWeb=await otherPage.request.put("/api/coaching/sessions/"+sessionId+"/attendance",{headers,data:attendance});
  expect(deniedWeb.status()).toBe(404);
  const notesInput={studentId,body:"Unauthorized synthetic edit",privateBody:"",sharedWithContacts:false,sendEmail:false,expectedUpdatedAt:null,...reviewedKey()};
  expect((await otherPage.request.put("/api/coaching/sessions/"+sessionId+"/notes",{headers,data:notesInput})).status()).toBe(404);
  expect((await otherTool("ccp_session_notes_save",{sessionId,...notesInput})).error?.code).toBe("NOT_FOUND");
  // Owner's browser still reads exactly the unchanged source of truth.
  const owner=await page.request.get("/api/coaching/calendar/slots?studentId="+studentId);
  expect(owner.status()).toBe(200);
  expect((await owner.json()).find((x:{id:string})=>x.id===slotId).start_time)
   .toBe("09:00:00");
  const notes=await tool("ccp_session_notes_list",{
   sessionId,includePrivate:true,confirmed:true,
  });
  expect(notes.error).toBeUndefined();
  expect(notes.data[0].private_body).toBe("Never cross tenant");
 }finally{
  await contextB.close();
  await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
 }
});
