import {reviewedJoin} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

type Tool=Awaited<ReturnType<typeof delegatedTool>>;
async function preparedStudent(tool:Tool,workplaceId:string) {
 const result=await tool("ccp_students_create",{
  name:"Canonical independent parity pupil "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(result.error).toBeUndefined();
 const studentId=result.data.entityId as string;
 const enroll=await tool("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 });
 expect(enroll.error).toBeUndefined();
 return studentId;
}
async function workplace(tool:Tool) {
 const result=await tool("ccp_workplaces_create",{
  name:"Attendance independent proof "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(result.error).toBeUndefined();
 return result.data.entityId as string;
}
const a=(studentId:string,status:"present"|"late"|"absent"|null,
 expectedUpdatedAt:string|null)=>({
 studentId,status,note:"",noticeAt:null,cancelReason:"",
 expectedUpdatedAt,actualMode:status==="present"||status==="late"?"unknown":null,
 attendedMinutes:status==="absent"?0:null,provider:null,privateLocationNote:null,leftEarly:null,
 deliveryOrigin:"unknown",durationOrigin:"unknown",
});

test("PARITY:PARITY-canonical-attendance-single-revision-cross-client accepts a receipt once and rejects changed replay",async({page,request,baseURL})=>{
 const headers={origin:new URL(baseURL!).origin};
 const tool=await delegatedTool(page,request);
 const workplaceId=await workplace(tool),studentId=await preparedStudent(tool,workplaceId);
 const created=await tool("ccp_sessions_create",{
  workplaceId,studentId,groupId:null,adHocStudents:null,location:null,durationResolution:"specified",confirmed:true,title:"Individual revision check",
  startsAt:"2092-06-19T10:00:00Z",durationMinutes:45,
  lessonNote:"",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const url="/api/coaching/sessions/"+sessionId+"/attendance";
 const key=randomUUID();
 const input={...a(studentId,"present",null),expectedSessionUpdatedAt:created.data.session.updated_at,confirmed:true,idempotencyKey:key};
 const first=await page.request.put(url,{headers,data:input});
 expect(first.status(),await first.text()).toBe(200);
 const receipt=await first.json();
 expect(receipt).toMatchObject({attendance:[{status:"present",student_id:studentId}],replayed:false});
 expect(typeof receipt.attendance[0].updated_at).toBe("string");
 const sameKey=await tool("ccp_session_attendance_set",{
  sessionId,...input,
 });
 expect(sameKey.error).toBeUndefined();
 expect(sameKey.data).toEqual({...receipt,replayed:true});
 const changedPayload=await tool("ccp_session_attendance_set",{
  sessionId,...input,status:"late",
 });
 expect(changedPayload.error?.code).toBe("CONFLICT");
 const stale=await page.request.put(url,{headers,data:{
  ...a(studentId,"late",null),expectedSessionUpdatedAt:receipt.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 }});
 expect(stale.status(),await stale.text()).toBe(409);
 const changed=await tool("ccp_session_attendance_set",{
  sessionId,...a(studentId,"late",receipt.attendance[0].updated_at),expectedSessionUpdatedAt:receipt.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 });
 expect(changed.error).toBeUndefined();
 expect(changed.data.attendance[0].status).toBe("late");
 const browser=await page.request.get(url);
 expect(browser.status()).toBe(200);
 const rows=await browser.json();
 expect(rows).toHaveLength(1);
 expect(rows[0].status).toBe("late");
 expect(rows[0].updatedAt).toBe(changed.data.attendance[0].updated_at);
 const cleared=await page.request.put(url,{headers,data:{
  ...a(studentId,null,changed.data.attendance[0].updated_at),expectedSessionUpdatedAt:changed.data.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 }});
 expect(cleared.status(),await cleared.text()).toBe(200);
 expect(await cleared.json()).toMatchObject({cleared:true});
 const mcpRead=await tool("ccp_session_attendance_list",{sessionId});
 expect(mcpRead.error).toBeUndefined();
 expect(mcpRead.data).toHaveLength(1);
 expect(mcpRead.data[0].status).toBe("unmarked");
});

test("PARITY:PARITY-canonical-attendance-bulk-child-rollback-and-replay refuses one stale participant without partial writes",async({page,request,baseURL})=>{
 const headers={origin:new URL(baseURL!).origin};
 const tool=await delegatedTool(page,request);
 const workplaceId=await workplace(tool);
 const students=[await preparedStudent(tool,workplaceId),await preparedStudent(tool,workplaceId)];
 const group=await tool("ccp_groups_create",{
  workplaceId,name:"Bulk rollback group "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(group.error).toBeUndefined();
 for(const studentId of students) {
  const added=await tool("ccp_groups_enroll",await reviewedJoin(tool,workplaceId,group.data.entityId,studentId));
  expect(added.error).toBeUndefined();
 }
 const created=await tool("ccp_sessions_create",{
  workplaceId,studentId:null,groupId:group.data.entityId,adHocStudents:null,location:null,durationResolution:"specified",confirmed:true,title:"Independent bulk rollback",
  startsAt:"2093-07-19T12:00:00Z",durationMinutes:60,
  lessonNote:"",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const url="/api/coaching/sessions/"+sessionId+"/attendance";
 const first=await tool("ccp_session_attendance_set",{
  sessionId,...a(students[0],"present",null),expectedSessionUpdatedAt:created.data.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 });
 expect(first.error).toBeUndefined();
 const invalidRows=[a(students[0],"late",null),a(students[1],"absent",null)];
 const refused=await page.request.post(url,{headers,data:{
  attendance:invalidRows,expectedSessionUpdatedAt:first.data.session.updated_at,confirmed:true,idempotencyKey:randomUUID(),
 }});
 expect(refused.status(),await refused.text()).toBe(409);
 const untouched=await tool("ccp_session_attendance_list",{sessionId});
 expect(untouched.error).toBeUndefined();
 expect(untouched.data.find((x:{studentId:string})=>x.studentId===students[0]).status).toBe("present");
 expect(untouched.data.find((x:{studentId:string})=>x.studentId===students[1]).status).toBe("unmarked");
 const rows=[a(students[0],"late",first.data.attendance[0].updated_at),a(students[1],"absent",null)];
 const expectedSessionUpdatedAt=first.data.session.updated_at;
 const key=randomUUID();
 const approved=await page.request.post(url,{headers,data:{
  attendance:rows,expectedSessionUpdatedAt,confirmed:true,idempotencyKey:key,
 }});
 expect(approved.status(),await approved.text()).toBe(200);
 const receipt=await approved.json();
 expect(receipt).toMatchObject({replayed:false});
 expect(receipt.attendance).toHaveLength(2);
 const replay=await tool("ccp_session_attendance_bulk_set",{
  sessionId,attendance:rows,expectedSessionUpdatedAt,idempotencyKey:key,confirmed:true,
 });
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...receipt,replayed:true});
 const changed=await tool("ccp_session_attendance_bulk_set",{
  sessionId,attendance:[a(students[0],"absent",first.data.attendance[0].updated_at),rows[1]],
  expectedSessionUpdatedAt,idempotencyKey:key,confirmed:true,
 });
 expect(changed.error?.code).toBe("CONFLICT");
 const actual=await page.request.get(url);
 expect(actual.status()).toBe(200);
 expect((await actual.json()).map((x:{status:string})=>x.status).sort())
  .toEqual(["absent","late"]);
});
