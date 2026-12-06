import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-reports-shared-determinism gives identical website/MCP totals after corrections",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const day="2042-04-12";
 const workplace=await call("ccp_workplaces_create",{
   name:"Deterministic reports "+randomUUID(),timezone:"UTC",
   currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 const student=await call("ccp_students_create",{
   name:"Report learner "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const studentId=student.data.entityId as string;
 const enrolled=await call("ccp_workplaces_enroll",{
   workplaceId,studentId,idempotencyKey:randomUUID(),
 });
 expect(enrolled.error).toBeUndefined();
 const session=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
   workplaceId,studentId,title:"Endgame interval",
   startsAt:day+"T10:00:00.000Z",durationMinutes:45,
   lessonNote:"Synthetic comparison",idempotencyKey:randomUUID(),
 });
 expect(session.error).toBeUndefined();
 const sessionId=session.data.session.id as string;
 const path="/api/coaching/report?"+new URLSearchParams({
   workplaceId,from:day,to:day,
 });
 const websiteBefore=await page.request.get(path);
 expect(websiteBefore.status(),await websiteBefore.text()).toBe(200);
 const before=await websiteBefore.json();
 const mcpBefore=await call("ccp_reports_workplace_summary",{
   workplaceId,from:day,to:day,format:"json",
 });
 expect(mcpBefore.error).toBeUndefined();
 expect(mcpBefore.data).toEqual(before);
 expect(before.report.sessions).toBe(1);
 expect(before.report).toMatchObject({bookedMinutes:45,teachingMinutes:0});
 const correction=await page.request.post("/api/agent/v1",{data:{
   action:"attendance.record",sessionId,studentId,status:"late",
   note:"Synthetic late arrival",expectedUpdatedAt:null,noticeAt:null,cancelReason:"",
   expectedSessionUpdatedAt:session.data.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 }});
 expect(correction.status(),await correction.text()).toBe(200);
 const siteAfter=await page.request.get(path);
 expect(siteAfter.status()).toBe(200);
 const corrected=await siteAfter.json();
 const mcpAfter=await call("ccp_reports_workplace_summary",{
   workplaceId,from:day,to:day,format:"json",
 });
 expect(mcpAfter.error).toBeUndefined();
 expect(mcpAfter.data).toEqual(corrected);
 expect(corrected.report.attendance.late).toBe(1);
 expect(corrected.report).toMatchObject({bookedMinutes:45,teachingMinutes:0});
 const detail=await call("ccp_sessions_details",{sessionId});
 const done=await call("ccp_sessions_complete",{sessionId,expectedUpdatedAt:detail.data.updated_at,confirmed:true,idempotencyKey:randomUUID(),
  observations:{instructorOutcome:"worked",instructorOutcomeNote:"Reviewed distinct instructor evidence",actualDuration:35,actualDurationOrigin:"teacher_observed"},
  attendance:[{studentId,status:"late",note:"Synthetic late arrival",expectedUpdatedAt:(await call("ccp_attendance_preview",{sessionId})).data.attendance[0].updated_at}]});
 expect(done.error).toBeUndefined();
 const again=await call("ccp_reports_workplace_summary",{
   workplaceId,from:day,to:day,format:"json",
 });
 expect(again.error).toBeUndefined();
 expect(again.data.report).toMatchObject({bookedMinutes:45,teachingMinutes:35,unknownTeachingSessions:0});
 expect(again.data).toEqual(await (await page.request.get(path)).json());
});
