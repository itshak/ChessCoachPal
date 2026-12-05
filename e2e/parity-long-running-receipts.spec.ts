import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {invoiceTestOrigin} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";
import {mailpitMessagesTo} from "./helpers/mailpit";
import {scopedEmailEventFixture} from "./helpers/scoped-event-fixture";

/**
 * PARITY release acceptance: a model cannot silently transfer data or email a
 * family, and a website/MCP retry must not duplicate the external delivery.
 * All resources and email recipients below are synthetic and unique per run.
 */
test("PARITY:PARITY-safety-long-running-receipts confirms export/import/send with cross-surface receipts",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const headers={origin:invoiceTestOrigin};
  const exportDenied=await call("ccp_settings_export",{});
  expect(exportDenied.error?.code).toBe("VALIDATION_ERROR");

  const studentName="Receipt import learner "+randomUUID();
  const made=await call("ccp_students_create",{name:studentName,idempotencyKey:randomUUID()});
  expect(made.error).toBeUndefined();
  const studentId=made.data.entityId as string;
  const websiteExport=await page.request.get("/api/settings/export");
  expect(websiteExport.status(),await websiteExport.text()).toBe(200);
  expect(websiteExport.headers()["cache-control"]).toContain("no-store");
  const backup=await websiteExport.json();
  const safe=await call("ccp_settings_export",{confirmed:true});
  // Concurrent acceptance scenarios can grow the shared synthetic teacher's
  // backup beyond the intentionally bounded MCP response. Never weaken the
  // limit: a signed-in teacher can still download the complete website backup.
  if(safe.error){
    expect(safe.error.code).toBe("EXPORT_TOO_LARGE");
    expect(JSON.stringify(safe)).not.toContain("token_digest");
  }else{
    expect(safe.data.portalCredentialsExcluded).toBe(true);
    expect(safe.data.contactDetailsExcluded).toBe(true);
    expect(safe.data.export.contract).toBe(backup.contract);
    expect(safe.data.restorable).toBe(false);
    expect(safe.data.bytes).toBeGreaterThan(0);
  }

  // Signed-in imports are deliberately review-only: an exact full
  // snapshot may be validated but only a trusted operator can restore an
  // empty same-owner target. A partial payload and any live mutation fail.
  const payload=backup;
  const preview=await call("ccp_settings_import_preview",{payload});
  expect(preview.error).toBeUndefined();
  expect(preview.data).toMatchObject({counts:{students:1},operatorRestoreRequired:true});
  expect(preview.data.sha256).toMatch(/^[a-f0-9]{64}$/);
  const silent=await call("ccp_settings_import_apply",{payload,expectedSha256:preview.data.sha256});
  expect(silent.error?.code).toBe("VALIDATION_ERROR");
  const changed=await call("ccp_settings_import_apply",{payload,expectedSha256:"0".repeat(64),confirmed:true});
  expect(changed.error?.code).toBe("PREVIEW_CHANGED");
  const partial={...payload,tables:{students:payload.tables.students}};
  expect((await call("ccp_settings_import_preview",{payload:partial})).error?.code).toBe("VALIDATION_ERROR");
  const approval={payload,expectedSha256:preview.data.sha256,confirmed:true};
  const importBrowserPreview=await page.request.put("/api/settings/import",{headers,data:{payload}});
  expect(importBrowserPreview.status(),await importBrowserPreview.text()).toBe(200);
  expect(await importBrowserPreview.json()).toEqual(preview.data);
  const unreviewedBrowser=await page.request.post("/api/settings/import",{headers,data:payload});
  expect(unreviewedBrowser.status()).toBe(400);
  const rejected=await call("ccp_settings_import_apply",approval);
  expect(rejected.error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
  const browserRejected=await page.request.post("/api/settings/import",{headers,data:approval});
  expect(browserRejected.status(),await browserRejected.text()).toBe(409);
  expect((await browserRejected.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
  const afterExport=await page.request.get("/api/settings/export");
  expect(afterExport.status()).toBe(200);
  expect((await afterExport.json()).tables).toEqual(backup.tables);
  const websiteStudent=await page.request.get("/api/students/"+studentId);
  expect(websiteStudent.status(),await websiteStudent.text()).toBe(200);
  expect((await websiteStudent.json()).name).toBe(studentName);
  const afterMcp=await call("ccp_students_profile",{studentId});
  expect(afterMcp.error).toBeUndefined();
  expect(afterMcp.data.name).toBe(studentName);

  // Preview reveals a count but never the portal token. External sends require
  // a second, explicit email approval, and a cross-client retry returns skipped.
  const {eventId,recipient}=await scopedEmailEventFixture(page,request,{credentials:isolatedTeacher});
  const path="/api/events/"+eventId+"/email";
  const browserPreview=await page.request.get(path);
  expect(browserPreview.status(),await browserPreview.text()).toBe(200);
  const modelPreview=await call("ccp_events_email_preview",{eventId});
  expect(modelPreview.error).toBeUndefined();
  expect(modelPreview.data).toEqual(await browserPreview.json());
  expect(modelPreview.data.recipientCount).toBe(1);
  expect(JSON.stringify(modelPreview.data)).not.toContain("portal_token");
  const emailDenied=await call("ccp_events_email_invites",{
    eventId,confirmed:true,
  });
  expect(emailDenied.error?.code).toBe("VALIDATION_ERROR");
  expect(await mailpitMessagesTo(request,recipient)).toHaveLength(0);
  const sent=await call("ccp_events_email_invites",{
    eventId,confirmed:true,confirmedEmail:true,
  });
  expect(sent.error).toBeUndefined();
  expect(sent.data).toMatchObject({sent:1,skipped:0});
  await expect.poll(async()=> (await mailpitMessagesTo(request,recipient)).length,{
    timeout:10000,
  }).toBe(1);
  const websiteRetry=await page.request.post(path);
  expect(websiteRetry.status(),await websiteRetry.text()).toBe(200);
  expect(await websiteRetry.json()).toMatchObject({sent:0,skipped:1});
  const modelRetry=await call("ccp_events_email_invites",{
    eventId,confirmed:true,confirmedEmail:true,
  });
  expect(modelRetry.error).toBeUndefined();
  expect(modelRetry.data).toMatchObject({sent:0,skipped:1});
  expect(await mailpitMessagesTo(request,recipient)).toHaveLength(1);
});
