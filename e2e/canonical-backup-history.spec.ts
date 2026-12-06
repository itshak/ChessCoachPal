import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {invoiceTestOrigin} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY: canonical attendance, cancellation provenance and teacher-private notes survive reviewed portable restore",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:invoiceTestOrigin};
 const student=await call("ccp_students_create",{
  name:"Backup attendance learner "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 const workplace=await call("ccp_workplaces_create",{
  name:"Backup canonical workplace "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const date=new Date(Date.UTC(2094,0,1)+
  (Number.parseInt(randomUUID().slice(0,8),16)%730)*86400000)
   .toISOString().slice(0,10);
 const created=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  workplaceId,studentId,title:"Recoverable private chess lesson",
  startsAt:date+"T10:00:00Z",durationMinutes:60,
  lessonNote:"",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const original=await call("ccp_session_attendance_set",{
  sessionId,studentId,status:"student_cancelled",note:"Original decision",
  noticeAt:date+"T08:00:00Z",cancelReason:"Original school event",expectedUpdatedAt:null,
  expectedSessionUpdatedAt:created.data.session.updated_at,idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(original.error).toBeUndefined();
 const noteKey=randomUUID(),privateText="Teacher-only strategy "+randomUUID();
 const note=await call("ccp_session_notes_save",{
  sessionId,studentId,body:"Guardian-facing endgame advice",
  privateBody:privateText,sharedWithContacts:false,
  sendEmail:false,expectedUpdatedAt:null,
  idempotencyKey:noteKey,confirmed:true,
 });
 expect(note.error).toBeUndefined();
 const exportReply=await page.request.get("/api/settings/export");
 expect(exportReply.status(),await exportReply.text()).toBe(200);
 const exported=await exportReply.json();
 const snapAttendance=(exported.tables.session_attendance as Array<Record<string,unknown>>)
   .filter(x=>x.session_id===sessionId&&x.student_id===studentId);
 const snapNotes=(exported.tables.session_notes as Array<Record<string,unknown>>)
   .filter(x=>x.session_id===sessionId&&x.student_id===studentId);
 expect(snapAttendance).toHaveLength(1);
 expect(snapAttendance[0]).toMatchObject({status:"student_cancelled",cancelled_by:"student",cancel_reason:"Original school event"});
 expect(new Date(snapAttendance[0].notice_at as string).toISOString()).toBe(date+"T08:00:00.000Z");
 expect(snapNotes).toHaveLength(1);
 expect(snapNotes[0].private_body).toBe(privateText);
 expect(exported.tables).not.toHaveProperty("lessons");
 expect(exported.tables).not.toHaveProperty("attendance");
 expect(exported.tables).not.toHaveProperty("lesson_notes");
 const corrected=await call("ccp_session_attendance_set",{
  sessionId,studentId,status:"late",note:"Temporary correction",
  noticeAt:null,cancelReason:"",
  expectedUpdatedAt:original.data.attendance[0].updated_at,
  expectedSessionUpdatedAt:original.data.session.updated_at,idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(corrected.error).toBeUndefined();
 const noteChanged=await call("ccp_session_notes_save",{
  sessionId,studentId,body:"Temporary overwrite",
  privateBody:"Replaceable temporary note",sharedWithContacts:false,
  sendEmail:false,expectedUpdatedAt:note.data.revision,
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(noteChanged.error).toBeUndefined();
 // Exact full backup is previewable but a signed teacher or delegated
 // model cannot restore into this live owner. Independent SQL restore
 // acceptance verifies that original attendance/private-note evidence
 // is recovered into a fresh empty same-owner database.
 const payload=exported;
 const preview=await page.request.put("/api/settings/import",{headers,data:{payload}});
 expect(preview.status(),await preview.text()).toBe(200);
 const review=await preview.json();
 expect(review).toMatchObject({operatorRestoreRequired:true,counts:{session_attendance:1,session_notes:1}});
 expect((await call("ccp_settings_import_preview",{payload})).data).toEqual(review);
 const approval={payload,expectedSha256:review.sha256,confirmed:true};
 const before=await page.request.get("/api/settings/export");expect(before.status()).toBe(200);
 const live=await before.json();
 const rejected=await page.request.post("/api/settings/import",{headers,data:approval});
 expect(rejected.status(),await rejected.text()).toBe(409);
 expect((await rejected.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
 expect((await call("ccp_settings_import_apply",approval)).error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
 const website=await page.request.get("/api/coaching/sessions/"+sessionId+"/attendance");
 expect(website.status(),await website.text()).toBe(200);
 expect((await website.json()).find((x:{studentId:string})=>x.studentId===studentId)).toMatchObject({status:"late",cancelledBy:null,noticeAt:null});
 const noteRead=await call("ccp_session_notes_list",{sessionId,includePrivate:true,confirmed:true});
 expect(noteRead.error).toBeUndefined();
 expect(noteRead.data.find((x:{student_id:string})=>x.student_id===studentId)).toMatchObject({body:"Temporary overwrite",private_body:"Replaceable temporary note"});
 const after=await page.request.get("/api/settings/export");expect(after.status()).toBe(200);
 expect((await after.json()).tables).toEqual(live.tables);
 expect(payload.tables.ccp_session_attendance_audit.some((r:{session_id:string})=>r.session_id===sessionId)).toBe(true);
 const denied=await call("ccp_settings_import_apply",{...approval,expectedSha256:"0".repeat(64)});
 expect(denied.error?.code).toBe("PREVIEW_CHANGED");
 const direct=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await direct.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const bypass=await direct.rpc("ccp_backup_upsert_protected",{
  p_table:"session_attendance",p_source:snapAttendance[0],
 });
 expect(bypass.error).not.toBeNull();
});
