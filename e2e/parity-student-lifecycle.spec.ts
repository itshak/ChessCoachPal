import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {financeClient,packageInput} from "./helpers/native-finance";
import {reviewedKey,invoiceTestOrigin} from "./helpers/native-invoice";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createAssignedPayer} from "./helpers/canonical-payer";

test("PARITY:PARITY-student-lifecycle archives all dated memberships atomically and restores selected history without changing credits",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const f=financeClient(page,call);
 const headers={origin:invoiceTestOrigin};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(owner.error).toBeNull();
 const teacherId=owner.data!.id;
 const studentName="Temporal archive learner "+randomUUID();
 const learner=await call("ccp_students_create",{
  name:studentName,idempotencyKey:randomUUID(),
 });
 expect(learner.error).toBeUndefined();
 const studentId=learner.data.entityId as string;
 const places:string[]=[];
 for(let i=0;i<2;i++){
  const place=await call("ccp_workplaces_create",{
   name:"Historic campus "+randomUUID(),timezone:"UTC",currency:"USD",
   locale:"en",policy:{},idempotencyKey:randomUUID(),
  });
  expect(place.error).toBeUndefined();
  places.push(place.data.entityId as string);
  if(i===0){
   // A period starting before today is verified historical membership.
   // A same-day cancelled period alone must not become a historical link.
   expect((await admin.from("workplace_enrollments").insert({
    teacher_id:teacherId,workplace_id:places[i],student_id:studentId,starts_on:"2020-01-01",source:"manual",
   })).error).toBeNull();
  }else expect((await call("ccp_workplaces_enroll",{
   workplaceId:places[i],studentId,idempotencyKey:randomUUID(),
  })).error).toBeUndefined();
 }
 const {billingAccountId}=await createAssignedPayer(call,{
  studentId,workplaceId:places[0],effectiveFrom:"2040-01-01",
 });
 const purchased=await f.run("ccp_credits_package_create",packageInput({
  studentId,workplaceId:places[0],billingAccountId,quantity:3,priceMinor:7500,startsOn:"2042-01-01",expiresOn:"2042-12-31",
 }));
 const packageId=purchased.package.id as string;
 const credit=()=>f.paired("package.preview","ccp_coaching_credit_preview",{packageId});
 const original=await credit(),financialBefore=await f.ledger();
 const websitePreview=await page.request.post("/api/agent/v1",{
  headers,data:{action:"students.lifecyclePreview",studentId},
 });
 expect(websitePreview.status(),await websitePreview.text()).toBe(200);
 const before=(await websitePreview.json()).data;
 const mcpPreview=await call("ccp_students_lifecycle_preview",{studentId});
 expect(mcpPreview.error).toBeUndefined();
 expect(mcpPreview.data).toEqual(before);
 expect(before).toMatchObject({
  archived:false,canArchive:true,creditPolicy:"hold_without_refund_transfer_or_expiry_change",
 });
 expect(before.currentMemberships).toHaveLength(2);
 expect(before.creditPackages).toHaveLength(1);
 expect(before.creditPackages[0]).toMatchObject({
  packageId,originalQuantity:3,redeemedQuantity:0,adjustmentQuantity:0,
  remainingQuantity:3,fundedQuantity:0,fullyFunded:false,allocatedFundingMinor:0,purchaseDueMinor:7500,
 });
 await page.goto("/students/"+studentId);
 await page.locator(".ccp-student-manage").getByRole("button",{name:"Manage student",exact:true}).click();
 await page.getByRole("button",{name:"Archive",exact:true}).click();
 const review=page.getByRole("region",{name:"Retained credit packages: 1"});
 await expect(review).toContainText("Remaining 3 · funded 0 · original 3");
 await expect(review).toContainText("2042-12-31");
 await expect(review).toContainText("$75.00");
 await page.getByRole("button",{name:"Cancel review",exact:true}).click();
 expect(await f.ledger()).toEqual(financialBefore);
 const endArgs={
  studentId,mode:"archive",expectedUpdatedAt:before.expectedUpdatedAt,
  selectedWorkplaceIds:[],requestId:randomUUID(),confirmed:true,
  reason:"Teacher reviewed commitments and retained all outstanding lesson entitlements",
 };
 const ended=await page.request.post("/api/agent/v1",{
  headers,data:{action:"students.lifecycleCommit",...endArgs},
 });
 expect(ended.status(),await ended.text()).toBe(200);
 const endedBody=(await ended.json()).data;
 expect(endedBody).toMatchObject({
  archived:true,closedPeriods:1,cancelledPeriods:1,replayed:false,
 });
 const retry=await call("ccp_students_lifecycle_commit",endArgs);
 expect(retry.error).toBeUndefined();
 expect(retry.data).toMatchObject({archived:true,replayed:true});
 const changed=await call("ccp_students_lifecycle_commit",{
  ...endArgs,reason:"Changed terms must never rewrite a confirmed archived lifecycle",
 });
 expect(changed.error?.code).toBe("CONFLICT");

 const archiveRows=await admin.from("workplace_enrollments")
  .select("teacher_id,workplace_id,ends_on,cancelled_at")
  .eq("student_id",studentId);
 expect(archiveRows.error).toBeNull();
 expect(archiveRows.data).toHaveLength(2);
 expect(archiveRows.data!.find(x=>x.workplace_id===places[0])).toMatchObject({cancelled_at:null,ends_on:new Date(Date.now()-86400000).toISOString().slice(0,10)});
 expect(archiveRows.data!.find(x=>x.workplace_id===places[1])?.cancelled_at).not.toBeNull();
 // A direct SQL or racing browser enrollment cannot silently bypass archive:
 // tenant-scoped foreign keys alone do not protect lifecycle state.
 const bypass=await admin.from("workplace_enrollments").insert({
  teacher_id:archiveRows.data![0]?.teacher_id??undefined,
  workplace_id:places[0],student_id:studentId,source:"manual",
 });
 expect(bypass.error?.message).toContain("ARCHIVED_STUDENT_ENROLLMENT");

 const held=await credit();
 const withoutState=({studentArchived,previewHash,...rest}:typeof held)=>{
  expect(typeof studentArchived).toBe("boolean");expect(typeof previewHash).toBe("string");return rest;
 };
 expect(held.studentArchived).toBe(true);
 expect(withoutState(held)).toEqual(withoutState(original));
 expect(await f.ledger()).toEqual(financialBefore);
 const reopen=await call("ccp_students_lifecycle_preview",{studentId});
 expect(reopen.error).toBeUndefined();
 expect(reopen.data).toMatchObject({archived:true,canReactivate:true});
 expect(reopen.data.previousWorkplaceIds).toEqual([places[0]]);
 expect(reopen.data.creditPackages).toEqual([held]);
 const restoreArgs={
  studentId,mode:"reactivate",
  expectedUpdatedAt:reopen.data.expectedUpdatedAt,
  selectedWorkplaceIds:[places[0]],requestId:randomUUID(),
  reason:"Teacher explicitly reactivates the learner at one previously verified workplace",
  confirmed:true,
 };
 const forbidden=await call("ccp_students_lifecycle_commit",{...restoreArgs,selectedWorkplaceIds:[places[1]],requestId:randomUUID()});
 expect(forbidden.error?.code).toBe("NOT_FOUND");
 expect((await f.run("ccp_students_lifecycle_preview",{studentId})).archived).toBe(true);
 const restore=await page.request.post("/api/agent/v1",{
  headers,data:{action:"students.lifecycleCommit",...restoreArgs},
 });
 expect(restore.status(),await restore.text()).toBe(200);
 expect((await restore.json()).data).toMatchObject({
  archived:false,restoredWorkplaces:[places[0]],replayed:false,
 });
 const restoreReplay=await call("ccp_students_lifecycle_commit",restoreArgs);
 expect(restoreReplay.error).toBeUndefined();
 expect(restoreReplay.data.replayed).toBe(true);
 const current=await call("ccp_workplaces_enrollments",{workplaceId:places[0]});
 expect(current.error).toBeUndefined();
 const other=await call("ccp_workplaces_enrollments",{workplaceId:places[1]});
 expect(other.error).toBeUndefined();
 expect(other.data.some((x:{student_id:string})=>x.student_id===studentId)).toBe(false);
 const periods=await admin.from("workplace_enrollments")
  .select("id,workplace_id,starts_on,ends_on,cancelled_at")
  .eq("student_id",studentId);
 expect(periods.error).toBeNull();
 expect(periods.data).toHaveLength(3);
 expect(periods.data!.filter(x=>x.workplace_id===places[0])).toHaveLength(2);
 const activePeriods=periods.data!.filter(x=>x.workplace_id===places[0]&&x.cancelled_at===null&&x.ends_on===null);
 expect(activePeriods).toHaveLength(1);
 expect(current.data.filter((x:{student_id:string})=>x.student_id===studentId))
  .toEqual([expect.objectContaining({
   student_id:studentId,student_name:studentName,membership_id:activePeriods[0]!.id,
   starts_on:activePeriods[0]!.starts_on,ends_on:null,
  })]);
 expect(await credit()).toEqual(original);
 expect(await f.ledger()).toEqual(financialBefore);
 const foreign=await call("ccp_students_lifecycle_preview",{studentId:randomUUID()});
 expect(foreign.error?.code).toBe("NOT_FOUND");
});

test("PARITY:PARITY-expired-funded-credit-hold is owner-only and preserves financial evidence",async({
 page,request,browser,baseURL,isolatedTeacher,
})=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const headers={origin:invoiceTestOrigin};
 const ownerRow=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
 expect(ownerRow.error).toBeNull();
 const owner={id:ownerRow.data!.id,...isolatedTeacher};
 const email="credit-hold-"+randomUUID()+"@example.invalid",password="Synthetic-CreditHold-123!";
 const identity=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(identity.error).toBeNull();
 const other={id:identity.data.user!.id,email,password};
 const otherContext=await browser.newContext({baseURL});
 try{
  expect((await admin.from("teachers").insert({id:other.id,email,display_name:"Synthetic neighboring teacher",preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  const owned=await delegatedTool(page,request,"coach:read coach:write",owner);
  const f=financeClient(page,owned);
  const otherPage=await otherContext.newPage();
  const neighboring=await delegatedTool(otherPage,request,"coach:read coach:write",other);
  const learner=await owned("ccp_students_create",{
   name:"Expired credit learner "+randomUUID(),idempotencyKey:randomUUID(),
  });
  expect(learner.error).toBeUndefined();
  const studentId=learner.data.entityId as string;
  const workplace=await owned("ccp_workplaces_create",{
   name:"Expired credit campus "+randomUUID(),timezone:"UTC",currency:"USD",
   locale:"en",policy:{},idempotencyKey:randomUUID(),
  });
  expect(workplace.error).toBeUndefined();
  const workplaceId=workplace.data.entityId as string;
  // Record an actual historical enrollment rather than creating a current
  // enrollment and backdating a purchase outside its verified interval.
  const startsOn="2020-01-01",expiresOn="2020-02-01",priceCents=7500;
  const period=await admin.from("workplace_enrollments").insert({
   teacher_id:owner.id,workplace_id:workplaceId,student_id:studentId,
   starts_on:startsOn,source:"manual",
  });
  expect(period.error).toBeNull();
  const {billingAccountId}=await createAssignedPayer(owned,{
   studentId,workplaceId,effectiveFrom:startsOn,
  });
  const purchased=await f.run("ccp_credits_package_create",packageInput({
   studentId,workplaceId,billingAccountId,quantity:3,priceMinor:priceCents,startsOn,expiresOn,
  }));
  const packageId=purchased.package.id as string;
  const cash=await f.run("ccp_finance_payment_record",{
   billingAccountId,currency:"USD",amountMinor:priceCents,receivedAt:"2020-01-01T12:00:00Z",
   method:"cash",methodLabel:null,reference:null,note:"Verified synthetic historic receipt",...reviewedKey(),
  });
  await f.run("ccp_finance_allocation_record",{
   paymentId:cash.payment.id,obligationId:purchased.purchaseObligation.id,amountMinor:priceCents,...reviewedKey(),
  });
  const financialSnapshot=()=>f.ledger();
  const financialBefore=await financialSnapshot();
  expect(financialBefore.obligations).toHaveLength(1);
  expect(financialBefore.receivedPayments).toHaveLength(1);
  expect(financialBefore.allocations).toHaveLength(1);
  expect(financialBefore.reversals).toEqual([]);
  const credit=()=>f.paired("package.preview","ccp_coaching_credit_preview",{packageId});
  const original=await credit();
  expect(original).toMatchObject({packageId,expiresOn,originalQuantity:3,remainingQuantity:3,redeemedQuantity:0,adjustmentQuantity:0,fullyFunded:true,fundedQuantity:3,allocatedFundingMinor:priceCents,purchaseDueMinor:priceCents});
  const previewArgs={action:"students.lifecyclePreview",studentId};
  const preview=await page.request.post("/api/agent/v1",{headers,data:previewArgs});
  expect(preview.status(),await preview.text()).toBe(200);
  const before=(await preview.json()).data;
  expect(before.teacherLocalToday>expiresOn).toBe(true);
  expect(before).toMatchObject({
   studentId,archived:false,canArchive:true,
   creditPolicy:"hold_without_refund_transfer_or_expiry_change",
   creditPackages:[original],
  });
  expect((await owned("ccp_students_lifecycle_preview",{studentId})).data).toEqual(before);
  await page.goto("/students/"+studentId);
  await page.locator(".ccp-student-manage").getByRole("button",{name:"Manage student",exact:true}).click();
 await page.getByRole("button",{name:"Archive",exact:true}).click();
  const review=page.getByRole("region",{name:"Retained credit packages: 1"});
  await expect(review).toContainText("Remaining 3 · funded 3 · original 3");
  await expect(review).toContainText(expiresOn);
  await expect(review).toContainText("Allocated funding $75.00 of $75.00");
  await page.getByRole("button",{name:"Cancel review",exact:true}).click();
  const commit={studentId,mode:"archive",expectedUpdatedAt:before.expectedUpdatedAt,
   selectedWorkplaceIds:[],requestId:randomUUID(),confirmed:true,
   reason:"Teacher reviewed expired prepaid credit and kept original financial evidence"};
  const deniedPreview=await otherPage.request.post("/api/agent/v1",{headers,data:previewArgs});
  expect(deniedPreview.status()).toBe(404);
  const mcpDeniedPreview=await neighboring("ccp_students_lifecycle_preview",{studentId});
  expect(mcpDeniedPreview).toEqual(await deniedPreview.json());
  expect(mcpDeniedPreview.error?.code).toBe("NOT_FOUND");
  const deniedCommit=await otherPage.request.post("/api/agent/v1",{
   headers,data:{action:"students.lifecycleCommit",...commit},
  });
  expect(deniedCommit.status()).toBe(404);
  const mcpDeniedCommit=await neighboring("ccp_students_lifecycle_commit",commit);
  expect(mcpDeniedCommit).toEqual(await deniedCommit.json());
  expect(mcpDeniedCommit.error?.code).toBe("NOT_FOUND");
  const deniedLedger=await admin.from("agent_tool_receipts").select("teacher_id")
   .eq("idempotency_key",commit.requestId);
  expect(deniedLedger.error).toBeNull();
  expect(deniedLedger.data).toEqual([]);
  const stillOwned=await owned("ccp_students_lifecycle_preview",{studentId});
  expect(stillOwned.error).toBeUndefined();
  expect(stillOwned.data).toMatchObject({archived:false,expectedUpdatedAt:before.expectedUpdatedAt});

  const archived=await owned("ccp_students_lifecycle_commit",commit);
  expect(archived.error).toBeUndefined();
  expect(archived.data).toMatchObject({archived:true,replayed:false,closedPeriods:1});
  const retry=await page.request.post("/api/agent/v1",{
   headers,data:{action:"students.lifecycleCommit",...commit},
  });
  expect(retry.status(),await retry.text()).toBe(200);
  expect((await retry.json()).data).toEqual({...archived.data,replayed:true});
  const ownerAfter=await page.request.post("/api/agent/v1",{headers,data:previewArgs});
  expect(ownerAfter.status(),await ownerAfter.text()).toBe(200);
  expect((await ownerAfter.json()).data).toMatchObject({
   archived:true,creditPolicy:before.creditPolicy,
  });
  const held=await credit();
  expect(held).toMatchObject({studentArchived:true,expiresOn,remainingQuantity:3,fundedQuantity:3,fullyFunded:true,allocatedFundingMinor:priceCents});
  expect((await owned("ccp_students_lifecycle_preview",{studentId})).data.creditPackages).toEqual([held]);
  expect(await financialSnapshot()).toEqual(financialBefore);
  const reopen=await f.run("ccp_students_lifecycle_preview",{studentId});
  const restore={studentId,mode:"reactivate",expectedUpdatedAt:reopen.expectedUpdatedAt,selectedWorkplaceIds:[workplaceId],requestId:randomUUID(),confirmed:true,reason:"Explicit return without expiry extension or financial mutation"};
  const restored=await page.request.post("/api/agent/v1",{headers,data:{action:"students.lifecycleCommit",...restore}});
  expect(restored.status(),await restored.text()).toBe(200);
  expect(await f.run("ccp_students_lifecycle_commit",restore)).toEqual({...((await restored.json()).data),replayed:true});
  expect(await credit()).toEqual(original);
  expect(await financialSnapshot()).toEqual(financialBefore);
  const ownerLedger=await admin.from("agent_tool_receipts").select("teacher_id,operation")
   .eq("idempotency_key",commit.requestId);
  expect(ownerLedger.error).toBeNull();
  expect(ownerLedger.data).toEqual([{teacher_id:owner.id,operation:"student.lifecycle"}]);
 }finally{
  await otherContext.close();
  await eraseNativeSeriesFixture(admin,url,other.id,email,password);
 }
});
