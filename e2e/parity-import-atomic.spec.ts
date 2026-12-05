import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

/** Browser/model review is deliberately non-mutating. The actual trusted
 * operator transaction rollback is proved by successor synthetic-acceptance.sql
 * (late exact-column/constraint failures and original snapshot replay). */
test("PARITY:PARITY-import-rollback rejects live backup writes without persisting an earlier Contact",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:new URL(page.url()).origin};
 const learner=await call("ccp_students_create",{name:"Synthetic source learner",idempotencyKey:randomUUID()});
 expect(learner.error).toBeUndefined();
 const contact=await call("ccp_contacts_create",{displayName:"Synthetic source contact",confirmed:true,idempotencyKey:randomUUID()});
 expect(contact.error).toBeUndefined();
 const exported=await page.request.get("/api/settings/export");
 expect(exported.status(),await exported.text()).toBe(200);
 const backup=await exported.json();
 const contactId=randomUUID(),studentId=randomUUID();
 const payload={...backup,tables:{...backup.tables,
  contacts:[...backup.tables.contacts,{...backup.tables.contacts.find((r:{id:string})=>r.id===contact.data.id),id:contactId,display_name:"Must not partially import"}],
  students:[...backup.tables.students,{...backup.tables.students.find((r:{id:string})=>r.id===learner.data.entityId),id:studentId,name:null}],
 }};
 // Exact row constraints are checked by the trusted restore transaction,
 // not by an unprivileged preview of the envelope/table inventory.
 const reviewHTTP=await page.request.put("/api/settings/import",{headers,data:{payload}});
 expect(reviewHTTP.status(),await reviewHTTP.text()).toBe(200);
 const review=await reviewHTTP.json();
 expect(review).toMatchObject({operatorRestoreRequired:true,counts:{contacts:2,students:2}});
 expect(review.sha256).toMatch(/^[a-f0-9]{64}$/);
 const preview=await call("ccp_settings_import_preview",{payload});
 expect(preview.error).toBeUndefined();
 expect(preview.data).toEqual(review);
 const body={payload,expectedSha256:review.sha256,confirmed:true};
 expect((await page.request.post("/api/settings/import",{headers,data:{...body,confirmed:false}})).status()).toBe(400);
 const denied=await page.request.post("/api/settings/import",{headers,data:body});
 expect(denied.status(),await denied.text()).toBe(409);
 expect((await denied.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
 expect((await call("ccp_settings_import_apply",body)).error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
 expect((await page.request.get("/api/contacts/"+contactId)).status()).toBe(404);
 expect((await page.request.get("/api/students/"+studentId)).status()).toBe(404);
 const after=await page.request.get("/api/settings/export");
 expect(after.status()).toBe(200);
 expect((await after.json()).tables).toEqual(backup.tables);
});

test("PARITY:PARITY-restore-capacity capacity changes cannot authorize an account restore",async({page,request,isolatedTeacher})=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:new URL(page.url()).origin};
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 const teacherId=owner.data!.id as string;
 await configureSyntheticStudentCapacity(admin,teacherId,1);
 const student=await call("ccp_students_create",{name:"Synthetic source learner",idempotencyKey:randomUUID()});
 expect(student.error).toBeUndefined();
 const second=await call("ccp_students_create",{name:"Another synthetic learner",idempotencyKey:randomUUID()});
 expect(second.error?.code).toBe("CAPACITY_EXCEEDED");
 const exported=await page.request.get("/api/settings/export");
 expect(exported.status()).toBe(200);
 const payload=await exported.json();
 const preview=await call("ccp_settings_import_preview",{payload});
 expect(preview.error).toBeUndefined();
 expect(preview.data).toMatchObject({counts:{students:1},operatorRestoreRequired:true});
 const body={payload,expectedSha256:preview.data.sha256,confirmed:true};
 for(const capacity of [1,2]){
  if(capacity===2)await configureSyntheticStudentCapacity(admin,teacherId,2);
  const denied=await page.request.post("/api/settings/import",{headers,data:body});
  expect(denied.status(),await denied.text()).toBe(409);
  expect((await denied.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
  expect((await call("ccp_settings_import_apply",body)).error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
  const state=await admin.from("teacher_entitlement_state").select("active_student_count").eq("teacher_id",teacherId).single();
  expect(state.error).toBeNull();
  expect(state.data?.active_student_count).toBe(1);
  const readback=await admin.from("students").select("id").eq("teacher_id",teacherId);
  expect(readback.error).toBeNull();
  expect(readback.data).toEqual([{id:student.data.entityId}]);
 }
 const allowed=await call("ccp_students_create",{name:"New permitted learner",idempotencyKey:randomUUID()});
 expect(allowed.error).toBeUndefined();
});
