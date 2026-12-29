import {reviewedJoin} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

type Tool=Awaited<ReturnType<typeof delegatedTool>>;
const name=(prefix:string)=>prefix+" "+randomUUID().slice(0,9);
async function fixture(call:Tool){
 const workplace=await call("ccp_workplaces_create",{
  name:name("Atomic lesson"),timezone:"UTC",currency:"USD",locale:"en",policy:{},
  idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 const students:string[]=[];
 for(let i=0;i<2;i++){
  const created=await call("ccp_students_create",{
   name:name("Student"),idempotencyKey:randomUUID(),
  });
  expect(created.error).toBeUndefined();
  const studentId=created.data.entityId as string;
  students.push(studentId);
  expect((await call("ccp_workplaces_enroll",{
   workplaceId,studentId,idempotencyKey:randomUUID(),
  })).error).toBeUndefined();
 }
 const group=await call("ccp_groups_create",{
  workplaceId,name:name("Frozen class"),idempotencyKey:randomUUID(),
 });
 expect(group.error).toBeUndefined();
 const groupId=group.data.entityId as string;
 for(const studentId of students)
  expect((await call("ccp_groups_enroll",await reviewedJoin(call,workplaceId,groupId,studentId))).error).toBeUndefined();
 const created=await call("ccp_sessions_create",{
  studentId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  workplaceId,groupId,title:name("Endgame session"),
  // Each test owns its own disposable calendar; no random collision risk.
  startsAt:new Date(Date.now()+14*86400000).toISOString(),
  durationMinutes:60,
  lessonNote:"Original teacher note stays unless explicitly changed",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const details=await call("ccp_sessions_details",{sessionId});
 expect(details.error).toBeUndefined();
 const attendance=await call("ccp_attendance_preview",{sessionId});
 expect(attendance.error).toBeUndefined();
 const rows=attendance.data.attendance as Array<{
  student_id:string;status:string;updated_at:string|null;
 }>;
 expect(rows).toHaveLength(2);
 return {workplaceId,studentIds:students,sessionId,
  updatedAt:details.data.updated_at as string,startsAt:details.data.starts_at as string,rows};
}

test("SCHEMA: absent attendance row represents an unmarked frozen participant",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call);
 expect(ctx.rows.every(row=>row.status==="unmarked"&&row.updated_at===null)).toBe(true);
 const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const signIn=await client.auth.signInWithPassword(isolatedTeacher);
 expect(signIn.error).toBeNull();
 const {data:physical,error:readError}=await client.from("session_attendance")
  .select("student_id").eq("session_id",ctx.sessionId);
 expect(readError).toBeNull();
 expect(physical).toHaveLength(0);
 const studentId=ctx.studentIds[0],key=randomUUID();
 const first={sessionId:ctx.sessionId,studentId,status:"present",
  note:"First attendance decision",expectedUpdatedAt:null,expectedSessionUpdatedAt:ctx.updatedAt,noticeAt:null,cancelReason:"",confirmed:true,idempotencyKey:key};
 const marked=await call("ccp_attendance_record",first);
 expect(marked.error).toBeUndefined();
 const replay=await call("ccp_attendance_record",first);
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...marked.data,replayed:true});
 const stale=await call("ccp_attendance_record",{
  ...first,idempotencyKey:randomUUID(),
 });
 expect(stale.error?.code).toBe("CONFLICT");
 const register=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 const rows=register.data.attendance as Array<{student_id:string;status:string;updated_at:string|null}>;
 expect(rows).toHaveLength(2);
 expect(rows.find(row=>row.student_id===studentId)?.status).toBe("present");
 expect(rows.find(row=>row.student_id===ctx.studentIds[1])).toMatchObject({
  status:"unmarked",updated_at:null,
 });
});

test("PARITY:PARITY-atomic-bulk-attendance website and delegated MCP rollback and replay identically",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),ctx=await fixture(call);
 const attendance=ctx.rows.map((row,i)=>({
  studentId:row.student_id,status:i===0?"present" as const:"late" as const,
  note:"Bulk decision "+i,expectedUpdatedAt:row.updated_at,
 }));
 const wrong=await page.request.post("/api/agent/v1",{data:{
  action:"attendance.bulkRecord",sessionId:ctx.sessionId,expectedUpdatedAt:ctx.updatedAt,confirmed:true,
  idempotencyKey:randomUUID(),attendance:[
   attendance[0],{...attendance[1],expectedUpdatedAt:"2000-01-01T00:00:00.000Z"},
  ],
 }});
 expect(wrong.status(),await wrong.text()).toBe(409);
 const still=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(still.error).toBeUndefined();
 expect(still.data.attendance.every((row:{status:string})=>row.status==="unmarked")).toBe(true);
 const input={sessionId:ctx.sessionId,idempotencyKey:randomUUID(),attendance,expectedUpdatedAt:ctx.updatedAt,confirmed:true};
 const web=await page.request.post("/api/agent/v1",{
  data:{action:"attendance.bulkRecord",...input},
 });
 expect(web.status(),await web.text()).toBe(200);
 const receipt=(await web.json()).data;
 expect(receipt.attendance).toHaveLength(2);
 const replay=await call("ccp_attendance_bulk_record",input);
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...receipt,replayed:true});
 const fresh=await call("ccp_attendance_bulk_record",{
  ...input,idempotencyKey:randomUUID(),
 });
 expect(fresh.error?.code).toBe("CONFLICT");
 const details=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(details.error).toBeUndefined();
 expect(details.data.status).toBe("scheduled");
 const now=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(now.data.attendance.map((row:{status:string})=>row.status).sort())
  .toEqual(["late","present"]);
});

test("PARITY:PARITY-sessions-complete-atomic rolls back stale roster and replays across website/MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call);
 const attendance=ctx.rows.map((row,i)=>({
  studentId:row.student_id,status:i===0?"present" as const:"late" as const,
  note:i===0?"Participated":"Late arrival",expectedUpdatedAt:row.updated_at,
 }));
 const payload={action:"sessions.complete" as const,sessionId:ctx.sessionId,
  expectedUpdatedAt:ctx.updatedAt,idempotencyKey:randomUUID(),
  attendance,lessonNote:"Opposition and triangulation",confirmed:true as const};
 // Website action discriminator is not part of the strictly validated MCP
 // tool arguments. Build one shared domain payload without an alias.
 const mcpPayload={
  sessionId:payload.sessionId,expectedUpdatedAt:payload.expectedUpdatedAt,
  idempotencyKey:payload.idempotencyKey,attendance:payload.attendance,
  lessonNote:payload.lessonNote,confirmed:true as const,
 };
 const stale=await page.request.post("/api/agent/v1",{data:{
  ...payload,idempotencyKey:randomUUID(),attendance:[
   {...attendance[0],expectedUpdatedAt:"2000-01-01T00:00:00.000Z"},
   attendance[1],
  ],
 }});
 expect(stale.status(),await stale.text()).toBe(409);
 const before=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(before.error).toBeUndefined();
 expect(before.data.status).toBe("scheduled");
 const registerBefore=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(registerBefore.data.attendance.every((a:{status:string})=>a.status==="unmarked")).toBe(true);
 const partial=await call("ccp_sessions_complete",{
  ...mcpPayload,attendance:[attendance[0]],idempotencyKey:randomUUID(),
 });
 expect(partial.error?.code).toBe("CONFLICT");
 const committed=await page.request.post("/api/agent/v1",{data:payload});
 expect(committed.status(),await committed.text()).toBe(200);
 const receipt=(await committed.json()).data;
 expect(receipt).toMatchObject({session:{id:ctx.sessionId,status:"completed"},replayed:false});
 expect(receipt.attendance).toHaveLength(2);
 const replay=await call("ccp_sessions_complete",{
  sessionId:payload.sessionId,expectedUpdatedAt:payload.expectedUpdatedAt,
  idempotencyKey:payload.idempotencyKey,attendance,lessonNote:payload.lessonNote,confirmed:true,
 });
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...receipt,replayed:true});
 const changedKey=await call("ccp_sessions_complete",{
  ...mcpPayload,lessonNote:"Different confirmation",
 });
 expect(changedKey.error?.code).toBe("CONFLICT");
 const after=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(after.data.status).toBe("completed");
 expect(after.data.lesson_note).toBe("Opposition and triangulation");
 const websiteAttendance=await page.request.post("/api/agent/v1",{
  data:{action:"attendance.list",sessionId:ctx.sessionId},
 });
 expect(websiteAttendance.status()).toBe(200);
 const rows=(await websiteAttendance.json()).data;
 expect(rows.find((x:{student_id:string})=>x.student_id===attendance[0].studentId).status).toBe("present");
 expect(rows.find((x:{student_id:string})=>x.student_id===attendance[1].studentId).status).toBe("late");
});

test("PARITY:PARITY-sessions-complete-website form requires explicit per-learner approval",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call);
 await page.goto("/coaching#lesson-completion");
 const panel=page.locator('section[aria-label="Complete coaching lesson"]');
 await expect(panel).toBeVisible();
 await panel.getByLabel("Lesson to complete").selectOption(ctx.sessionId);
 // Recover explicitly from superseded in-flight roster reads. This button is
 // also the teacher's real UI recovery action for a transient network error.
 await panel.getByRole("button",{name:"Reload selected roster"}).click();
 // The panel reads roster asynchronously after selecting a lesson. Bind the
 // assertions to the actual selected session/learner IDs, not a display name
 // that could also belong to another learner or transient previous roster.
 const selected=panel.locator('form[data-session-id="'+ctx.sessionId+'"]');
 await expect(selected).toBeVisible();
 const roster=await page.request.get("/api/coaching/sessions/"+ctx.sessionId+"/roster");
 expect(roster.status()).toBe(200);
 const persons=(await roster.json()).participants as Array<{studentId:string;name:string}>;
 // The UI may retain a draft only for the exact selected session and its
 // revision. Switching must not carry note or approval to another learner.
 const detailBefore=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(detailBefore.error).toBeUndefined();
 const second=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  workplaceId:ctx.workplaceId,studentId:ctx.studentIds[0],title:name("Draft isolation"),
  startsAt:new Date(Date.parse(detailBefore.data.starts_at)+2*86400000).toISOString(),
  durationMinutes:45,idempotencyKey:randomUUID(),
 });
 expect(second.error).toBeUndefined();
 const secondId=second.data.session.id as string;
 await panel.getByRole("button",{name:"Refresh lessons"}).click();
 const draftNote="Unsaved synthetic draft for exact group";
 const note=selected.locator("textarea").first();
 await note.fill(draftNote);
 await selected.locator('select[data-student-id="'+persons[0].studentId+'"]').selectOption("late");
 await panel.getByLabel("Lesson to complete").selectOption(secondId);
 const other=panel.locator('form[data-session-id="'+secondId+'"]');
 await expect(other).toBeVisible();
 await expect(other.locator("textarea").first()).toHaveValue("");
 await panel.getByLabel("Lesson to complete").selectOption(ctx.sessionId);
 await expect(selected).toBeVisible();
 await expect(note).toHaveValue(draftNote);
 await expect(selected.locator('select[data-student-id="'+persons[0].studentId+'"]')).toHaveValue("late");
 await expect(panel.getByRole("button",{name:"Complete lesson"})).toBeDisabled();
 await page.setViewportSize({width:1440,height:900});
 const sidebar=page.locator(".ccp-shell-sidebar");
 await sidebar.getByRole("link",{name:"Home",exact:true}).click();
 await expect(page).toHaveURL(/\/dashboard$/);
 await expect(page.locator(".ccp-home-page")).toBeVisible();
 await sidebar.getByRole("link",{name:"Lessons",exact:true}).click();
 await expect(page).toHaveURL(/\/coaching(?:#lesson-completion)?$/);
  if(!(await panel.isVisible()))await page.locator('a[href="#lesson-completion"]').click();
  await expect(page).toHaveURL(/\/coaching#lesson-completion$/);
 await panel.getByLabel("Lesson to complete").selectOption(ctx.sessionId);
 await expect(selected).toBeVisible();
 await expect(note).toHaveValue(draftNote);
 await expect(selected.locator('select[data-student-id="'+persons[0].studentId+'"]')).toHaveValue("late");
 await expect(panel.getByRole("button",{name:"Complete lesson"})).toBeDisabled();
 const noWrite=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(noWrite.data.attendance.every((row:{status:string})=>row.status==="unmarked")).toBe(true);
 await note.fill("");

 for(const person of persons)
  await selected.locator('select[data-student-id="'+person.studentId+'"]').selectOption("present");
 await panel.getByText("I confirm these attendance statuses and lesson completion.").click();
 await panel.getByRole("button",{name:"Complete lesson"}).click();
 await expect(panel.getByRole("status")).toContainText("committed atomically");
 const details=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(details.error).toBeUndefined();
 expect(details.data.status).toBe("completed");
 expect(details.data.lesson_note).toBe("Original teacher note stays unless explicitly changed");
 const attendance=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(attendance.data.attendance.every((a:{status:string})=>a.status==="present")).toBe(true);
 expect(details.data.sessionTimeZone).toBe("UTC");
 const noteInput={sessionId:ctx.sessionId,studentId:ctx.studentIds[0],
  body:"Synthetic contact-shareable note",privateBody:"Synthetic private lesson observation",
  sharedWithContacts:false,sendEmail:false,expectedUpdatedAt:null,idempotencyKey:randomUUID(),confirmed:true};
 const noteSaved=await call("ccp_session_notes_save",noteInput);
 expect(noteSaved.error).toBeUndefined();
 const redacted=await call("ccp_session_notes_list",{sessionId:ctx.sessionId});
 expect(redacted.error).toBeUndefined();
 expect(JSON.stringify(redacted.data)).not.toContain(noteInput.privateBody);
 await page.goto("/coaching/lessons/"+ctx.sessionId);
 await expect(page.getByRole("heading",{name:details.data.title,exact:true})).toBeVisible();
 await expect(page.locator("article header")).toContainText("Completed");
 const clock=page.locator(".ccp-session-metrics time");
 await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
 await expect(clock).toHaveCSS("white-space","nowrap");
 const participants=page.getByRole("region",{name:"Session attendance"});
 await expect(participants.getByRole("listitem")).toHaveCount(2);
 await expect(participants.getByText("Present",{exact:true})).toHaveCount(2);
 await expect(page.getByText("Original teacher note stays unless explicitly changed",{exact:true})).toBeVisible();
 await expect(page.getByText(noteInput.body,{exact:true})).toBeVisible();
 await expect(page.getByText(noteInput.privateBody,{exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"Show teacher-private notes"}).click();
 await expect(page.getByText(noteInput.privateBody,{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Hide teacher-private notes"}).click();
 await expect(page.getByText(noteInput.privateBody,{exact:true})).toHaveCount(0);
});

test("PARITY:PARITY-completion-cannot-bypass rejects ordinary website/MCP and direct RLS completion",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call);
 const directWebsite=await page.request.post("/api/agent/v1",{
  data:{action:"sessions.update",sessionId:ctx.sessionId,status:"completed"},
 });
 expect(directWebsite.status(),await directWebsite.text()).toBe(400);
 const deniedMcp=await call("ccp_sessions_edit",{
  sessionId:ctx.sessionId,changes:{status:"completed"},
  expectedUpdatedAt:ctx.updatedAt,idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(deniedMcp.error?.code).toBe("VALIDATION_ERROR");
 const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const signIn=await client.auth.signInWithPassword(isolatedTeacher);
 expect(signIn.error).toBeNull();
 const {error:rawError}=await client.from("teaching_sessions")
  .update({status:"completed"})
  .eq("id",ctx.sessionId)
  .eq("teacher_id",signIn.data.user!.id);
 expect(rawError?.code).toBe("42501");
 const still=await call("ccp_sessions_details",{sessionId:ctx.sessionId});
 expect(still.error).toBeUndefined();
 expect(still.data.status).toBe("scheduled");
 const register=await call("ccp_attendance_preview",{sessionId:ctx.sessionId});
 expect(register.error).toBeUndefined();
 expect(register.data.attendance.every((row:{status:string})=>row.status==="unmarked")).toBe(true);
});


test("PARITY:canonical-participant-cancellation preserves notice across website and MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call);
 const participant=ctx.rows[0];
 const noticeAt=new Date(Date.parse(ctx.startsAt)-86400000).toISOString();
 const key=randomUUID();
 const input={
  sessionId:ctx.sessionId,studentId:participant.student_id,
  status:"student_cancelled",note:"Guardian communicated a cancellation",
  noticeAt,cancelReason:"School trip",
  expectedUpdatedAt:participant.updated_at,expectedSessionUpdatedAt:ctx.updatedAt,confirmed:true,idempotencyKey:key,
 };
 const cancelled=await call("ccp_attendance_record",input);
 expect(cancelled.error).toBeUndefined();
 expect(cancelled.data.attendance).toHaveLength(1);
 expect(cancelled.data.attendance[0]).toMatchObject({
  student_id:participant.student_id,status:"student_cancelled",
  cancelled_by:"student",cancel_reason:"School trip",
 });
 expect(new Date(cancelled.data.attendance[0].notice_at as string).toISOString()).toBe(noticeAt);
 const replay=await call("ccp_attendance_record",input);
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...cancelled.data,replayed:true});
 const read=await page.request.post("/api/agent/v1",{
  data:{action:"attendance.list",sessionId:ctx.sessionId},
 });
 expect(read.status(),await read.text()).toBe(200);
 const row=(await read.json()).data.find((item:{student_id:string})=>
   item.student_id===participant.student_id);
 expect(row).toMatchObject({status:"student_cancelled",cancelled_by:"student",
   cancel_reason:"School trip"});
 expect(new Date(row.notice_at).toISOString()).toBe(noticeAt);
 // A teacher website correction and delegated MCP share a single SQL writer.
 const corrected=await page.request.post("/api/agent/v1",{
  data:{action:"attendance.record",sessionId:ctx.sessionId,
   studentId:participant.student_id,status:"present",note:"Attendance corrected",noticeAt:null,cancelReason:"",
   expectedUpdatedAt:row.updated_at,expectedSessionUpdatedAt:cancelled.data.session.updated_at,idempotencyKey:randomUUID(),confirmed:true},
 });
 expect(corrected.status(),await corrected.text()).toBe(200);
 expect((await corrected.json()).data.attendance).toMatchObject([{student_id:participant.student_id,status:"present",
  cancelled_by:null,notice_at:null,cancel_reason:""}]);
 const conflict=await call("ccp_attendance_record",{
  ...input,status:"teacher_cancelled",note:"Different decision",
 });
 expect(conflict.error?.code).toBe("CONFLICT");
});
