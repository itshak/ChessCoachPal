import {createHash,randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

/** A malformed *late* backup table must not partially import a valid early
 * student through either authenticated interface. This proves preflight shape
 * rejection, not transaction rollback for a later database write failure. */
test("PARITY:PARITY-safety-backup-preflight rejects late-table malformed imports before writes",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:new URL(page.url()).origin};
 const exported=await page.request.get("/api/settings/export");
 expect(exported.status(),await exported.text()).toBe(200);
 const backup=await exported.json();
 const studentId=randomUUID();
 const payload={
   ...backup,
   tables:{
     ...backup.tables,
     students:[...backup.tables.students,{teacher_id:backup.owner_id,id:studentId,name:"Must not partially import "+randomUUID()}],
     // This is a real late table in the exact native inventory.
     skill_assessments:{id:randomUUID(),rating:3},
   },
 };
 const before=await page.request.get("/api/students/"+studentId);
 expect(before.status()).toBe(404);
 const websitePreview=await page.request.put("/api/settings/import",{headers,data:{payload}});
 expect(websitePreview.status(),await websitePreview.text()).toBe(400);
 const mcpPreview=await call("ccp_settings_import_preview",{payload});
 expect(mcpPreview.error?.code).toBe("VALIDATION_ERROR");
 const digest=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
 const browserCommit=await page.request.post("/api/settings/import",{
   headers,data:{payload,expectedSha256:digest,confirmed:true},
 });
 expect(browserCommit.status(),await browserCommit.text()).toBe(400);
 const modelCommit=await call("ccp_settings_import_apply",{
   payload,expectedSha256:digest,confirmed:true,
 });
 expect(modelCommit.error?.code).toBe("VALIDATION_ERROR");
 const missing=await page.request.get("/api/students/"+studentId);
 expect(missing.status()).toBe(404);
 const modelLookup=await call("ccp_students_profile",{studentId});
 expect(modelLookup.error?.code).toBe("NOT_FOUND");
});
