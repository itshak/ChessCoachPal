import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

// This exact suite runs against the successor installed on a disposable
// GitHub runner. The protected predecessor E2E suite is not suppressed.
test.skip(process.env.CCP_SUCCESSOR_BROWSER_TEST!=="1","Requires isolated successor schema");
test("successor: real browser and OAuth MCP share defaults, observed attendance, native ledger and private invoice drafts",async({page,request,browser,baseURL})=>{
 test.setTimeout(480000);
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||!/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
  throw Error("Only run against a disposable GitHub Supabase stack");
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 async function fixture(label:string){
  const email="successor-browser-"+randomUUID()+"@example.invalid";
  const password=randomUUID()+"-Aa123!";
  const result=await admin.auth.admin.createUser({email,password,email_confirm:true});
  expect(result.error).toBeNull();
  const id=result.data.user!.id;
  expect((await admin.from("teachers").insert({id,email,display_name:label,onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  return {id,email,password};
 }
 const teacher=await fixture("Synthetic successor coach"),neighbor=await fixture("Other synthetic coach");
 const workplaceId=randomUUID(),studentId=randomUUID(),billingAccountId=randomUUID();
 expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:teacher.id,name:"Synthetic venue",timezone:"UTC",currency:"USD"})).error).toBeNull();
 expect((await admin.from("students").insert({id:studentId,teacher_id:teacher.id,name:"Synthetic student"})).error).toBeNull();
 const day=new Date(Date.now()-86400000*4).toISOString().slice(0,10);
 const start=new Date(Date.now()-86400000*2).toISOString();
 expect((await admin.from("workplace_enrollments").insert({teacher_id:teacher.id,workplace_id:workplaceId,student_id:studentId,starts_on:day,source:"manual"})).error).toBeNull();
 expect((await admin.from("billing_accounts").insert({id:billingAccountId,teacher_id:teacher.id,display_name:"Synthetic payer",account_kind:"organization"})).error).toBeNull();
 const call=await delegatedTool(page,request,"coach:read coach:write",teacher);
 const otherContext=await browser.newContext({baseURL});
 try{
  const otherPage=await otherContext.newPage(),foreign=await delegatedTool(otherPage,request,"coach:read coach:write",neighbor);
  const registered=(await call.listTools()).map(t=>t.name);
  const map:Record<string,string>={
   "agreement.list":"ccp_coaching_list_agreements","package.list":"ccp_coaching_list_packages","finance.options":"ccp_coaching_finance_options",
   "context.preview":"ccp_coaching_preview_context","defaults.list":"ccp_coaching_list_defaults","defaults.save":"ccp_coaching_save_defaults",
   "session.create":"ccp_coaching_create_session","lesson.observe":"ccp_coaching_commit_lesson_observations",
   "roster.correct":"ccp_coaching_correct_roster","attendance.clear":"ccp_coaching_clear_attendance",
   "calendar.preview":"ccp_coaching_preview_calendar","session.reschedule":"ccp_coaching_reschedule_scheduled_session","series.create":"ccp_coaching_create_series",
   "series.materialize":"ccp_coaching_materialize_occurrence","series.changeOccurrence":"ccp_coaching_change_occurrence",
   "series.revokeCancellation":"ccp_coaching_revoke_cancelled_occurrence","series.split":"ccp_coaching_split_series",
   "makeup.create":"ccp_coaching_create_makeup","agreement.saveVersion":"ccp_coaching_save_agreement_version","agreement.closeVersion":"ccp_coaching_close_agreement_version",
   "terms.preview":"ccp_coaching_preview_terms_review","terms.commit":"ccp_coaching_commit_terms_review",
   "occurrence.preview":"ccp_coaching_preview_occurrence","occurrence.post":"ccp_finance_obligation_approve",
   "coverage.preview":"ccp_coaching_preview_coverage","coverage.commit":"ccp_coaching_commit_coverage",
   "period.review":"ccp_coaching_review_periods","period.preview":"ccp_coaching_preview_period","period.post":"ccp_coaching_post_period","revenue.record":"ccp_coaching_record_revenue_evidence",
   "receipt.record":"ccp_finance_payment_record","receipt.allocate":"ccp_finance_allocation_record","finance.reverse":"ccp_finance_reversal_record",
   "finance.read":"ccp_coaching_obligation_read","package.preview":"ccp_coaching_credit_preview","package.create":"ccp_coaching_create_credit_package",
   "package.adjust":"ccp_coaching_adjust_package","package.transfer":"ccp_coaching_transfer_package_units","package.refund":"ccp_coaching_record_package_refund",
   "settlement.reverse":"ccp_coaching_reverse_participant_settlement","student.archivedRecovery":"ccp_coaching_archived_student_recovery",
   "daily.completeWithMaterial":"ccp_coaching_daily_complete_with_material","invoice.createFromObligations":"ccp_coaching_create_invoice_document",
   "invoice.choices":"ccp_coaching_invoice_choices","invoice.deliveryPreview":"ccp_coaching_review_invoice_delivery",
   "invoice.reviseObligations":"ccp_coaching_revise_invoice","invoice.preview":"ccp_coaching_preview_invoice",
   "invoice.sourcePreview":"ccp_coaching_preview_invoice_source","invoice.saveDraft":"ccp_coaching_save_invoice_draft",
   "invoice.recordPayment":"ccp_coaching_record_invoice_payment","invoice.approveDelivery":"ccp_coaching_issue_invoice","invoice.void":"ccp_coaching_void_invoice_document",
  };
  expect(Object.keys(map)).toHaveLength(52);
  for(const name of Object.values(map))expect(registered,name).toContain(name);
  async function web(operation:string,data:Record<string,unknown>,expected=200,path?:string){
   const response=await page.request.post(path??("/api/coaching/"+operation),{headers:{origin},data});
   expect(response.status(),await response.text()).toBe(expected);return response.json();
  }
  async function mcp(operation:string,input:Record<string,unknown>){
   const result=await call(map[operation],input);
   expect(result.error,operation).toBeUndefined();return result.data;
  }
  const key=()=>({idempotencyKey:randomUUID(),confirmed:true as const});
  const location={kind:"online",delivery_mode:"video",label:"Synthetic video",address:null,remote_platform:"Test",meeting_url:null};
  const defaults={scope:"workplace",scopeId:workplaceId,expectedRevision:1,location,durationResolution:"specified",durationMinutes:60,...key()};
  expect(await web("defaults.save",defaults)).toMatchObject({revision:2,replayed:false});
  expect(await mcp("defaults.save",defaults)).toMatchObject({revision:2,replayed:true});
  const context={workplaceId,studentId,groupId:null,slotId:null,on:day,location:null,durationResolution:"inherit",durationMinutes:null};
  const actual=await mcp("context.preview",context);
  expect(actual).toEqual(await web("context.preview",context));
  expect(actual).toMatchObject({duration_minutes:60,location:{kind:"online"}});
  const otherPreview=await otherPage.request.post("/api/coaching/context.preview",{headers:{origin},data:context});
  expect(otherPreview.status()).toBe(403);
  expect((await foreign(map["context.preview"],context)).error?.code).toBe("42501");
  expect((await page.request.post("/api/coaching/defaults.save",{headers:{origin:"https://example.invalid"},data:defaults})).status()).toBe(403);
  const invalid={...defaults,teacherId:neighbor.id};
  expect((await page.request.post("/api/coaching/defaults.save",{headers:{origin},data:invalid})).status()).toBe(400);
  expect((await call(map["defaults.save"],invalid)).error).toBeDefined();

  const profile=await call("ccp_students_profile",{studentId,includePrivate:true,confirmed:true});
  expect(profile.error).toBeUndefined();
  expect(profile.data).not.toHaveProperty("default_rate_cents");
  expect(profile.data).not.toHaveProperty("travel_fee_cents");
  const stalePricing={studentId,expectedUpdatedAt:profile.data.updated_at,confirmed:true,changes:{defaultRateCents:5000}};
  expect((await call("ccp_students_profile_edit",stalePricing)).error?.code).toBe("VALIDATION_ERROR");
  expect((await page.request.put("/api/students/"+studentId,{headers:{origin},data:stalePricing.changes})).status()).toBe(400);
  const policy=await call("ccp_teacher_settings_get",{});
  expect(policy.error).toBeUndefined();
  expect(policy.data).not.toHaveProperty("default_rate_cents");
  expect(policy.data).not.toHaveProperty("rate_basis");
  expect((await call("ccp_teacher_settings_update",{changes:{defaultRateCents:5000},confirmed:true})).error?.code).toBe("VALIDATION_ERROR");
  expect((await page.request.put("/api/settings/policy",{headers:{origin},data:{defaultRateCents:5000}})).status()).toBe(400);
  const defaultsList={scope:"workplace",workplaceId,studentId:null,offset:0,limit:30};
  const listedDefaults=await web("defaults.list",defaultsList);
  expect(await mcp("defaults.list",defaultsList)).toEqual(listedDefaults);
  expect(listedDefaults).toMatchObject({total:1,items:[{id:workplaceId,revision:2,durationResolution:"specified"}]});
  expect((await foreign(map["defaults.list"],defaultsList)).error?.code).toBe("42501");
  const agreement={agreementId:null,expectedRevision:0,workplaceId,studentId:null,groupId:null,seriesId:null,sessionId:null,
   role:"coach_earning",payerMode:"coach_counterparty",billingAccountId,currency:"USD",model:"coach_compensation",
   from:day,to:null,periodStart:null,periodEnd:null,note:"Synthetic reviewed compensation",creditPolicy:null,
   attended:true,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,
   components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:6000,extraAllQualifyingConfirmed:false}],closePrevious:null,...key()};
  const terms=await mcp("agreement.saveVersion",agreement);
  expect(await web("agreement.saveVersion",agreement)).toMatchObject({replayed:true});
  expect(terms.replayed).toBe(false);
  const agreementList={workplaceId,agreementId:null,offset:0,limit:30};
  const listedTerms=await web("agreement.list",agreementList);
  expect(await mcp("agreement.list",agreementList)).toEqual(listedTerms);
  expect(listedTerms).toMatchObject({total:1,agreements:[{id:terms.agreement.id,revision:1,versions:[{id:terms.version.id,components:[{amount_minor:6000}]}]}]});
  expect((await foreign(map["agreement.list"],agreementList)).error?.code).toBe("42501");
  const optionsInput={workplaceId,studentId};
  const choices=await web("finance.options",optionsInput);
  expect(await mcp("finance.options",optionsInput)).toEqual(choices);
  expect(choices.students).toMatchObject([{id:studentId}]);
  const pkg={workplaceId,studentId,groupId:null,billingAccountId,currency:"USD",scope:"private",unit:"lesson_count",quantity:4,deduction:1,blockMinutes:null,requiredDuration:null,durationBasis:null,rounding:null,priceMinor:0,purchaseOn:null,startsOn:day,expiresOn:null,cancellationDeduction:null,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,...key()};
  const made=await web("package.create",pkg,200,"/api/billing/credit-packages");
  expect((await call("ccp_credits_package_create",pkg)).data).toMatchObject({replayed:true,package:{id:made.package.id}});
  expect(await mcp("package.create",pkg)).toMatchObject({replayed:true,package:{id:made.package.id}});
  const packageList={studentId,workplaceId,offset:0,limit:30};
  const listedPackages=await web("package.list",packageList);
  expect(await mcp("package.list",packageList)).toEqual(listedPackages);
  expect(listedPackages).toMatchObject({total:1,packages:[{packageId:made.package.id,originalQuantity:4,remainingQuantity:4,fundedQuantity:4,fundingPolicy:"free_grant",fundingAllocations:[]}]});
  expect((await foreign(map["package.list"],packageList)).error?.code).toBe("42501");
  const adjustment={packageId:made.package.id,kind:"manual_grant",quantity:2,newExpiry:null,expectedBalance:4,reason:"Synthetic reviewed grant",...key()};
  expect(await mcp("package.adjust",adjustment)).toMatchObject({replayed:false});
  expect(await web("package.adjust",adjustment)).toMatchObject({replayed:true});
  expect(await web("package.preview",{packageId:made.package.id})).toMatchObject({remainingQuantity:6,fundedQuantity:6});
  const listedRoute=await page.request.get("/api/billing/credit-packages?"+new URLSearchParams({studentId,offset:"0",limit:"30"}));
  expect(listedRoute.status()).toBe(200);
  expect((await call("ccp_credits_packages_list",{studentId,offset:0,limit:30})).data).toEqual(await listedRoute.json());
  expect((await otherPage.request.get("/api/billing/credit-packages?studentId="+studentId)).status()).toBe(404);
  const expiresOn=new Date(Date.now()+60*86400000).toISOString().slice(0,10);
  const extension={expiresOn,expectedBalance:6,requestId:randomUUID(),reason:"Synthetic reviewed expiry extension",confirmed:true};
  // A non-expiring package must not silently be shortened to a finite date.
  const extensionResponse=await page.request.patch("/api/billing/credit-packages/"+made.package.id,{headers:{origin},data:extension});
  expect(extensionResponse.status()).toBe(409);
  expect((await call("ccp_credits_package_expiry",{packageId:made.package.id,...extension})).error).toBeDefined();
  const datedPackage=await mcp("package.create",{...pkg,expiresOn:new Date(Date.now()+30*86400000).toISOString().slice(0,10),...key()});
  const reviewedExtension={...extension,expectedBalance:4,requestId:randomUUID()};
  const changed=await page.request.patch("/api/billing/credit-packages/"+datedPackage.package.id,{headers:{origin},data:reviewedExtension});
  expect(changed.status(),await changed.text()).toBe(200);
  expect((await call("ccp_credits_package_expiry",{packageId:datedPackage.package.id,...reviewedExtension})).data).toMatchObject({replayed:true});
  const expiring=await mcp("package.create",{...pkg,expiresOn:new Date(Date.now()+7*86400000).toISOString().slice(0,10),...key()});
  const expiryRoute=await page.request.get("/api/dashboard/credit-expiry?workplaceId="+workplaceId);
  expect(expiryRoute.status()).toBe(200);
  const expiryList=await expiryRoute.json();
  expect((await call("ccp_professional_credit_expiry_get",{workplaceId})).data).toEqual(expiryList);
  expect(expiryList).toMatchObject({status:"ready",packages:[{packageId:expiring.package.id,studentId,unredeemedUnits:4}]});



  expect(registered).toContain("ccp_coaching_list_provider_refunds");
  expect(registered).toContain("ccp_coaching_preview_provider_refund");
  expect(registered).toContain("ccp_coaching_reconcile_provider_refund");
  const refundProbe={paymentId:randomUUID(),refundId:"re_synthetic"};
  expect((await page.request.post("/api/finance-ledger/provider-refunds",{headers:{origin},data:{operation:"preview",...refundProbe}})).status()).toBe(404);
  expect((await call("ccp_coaching_preview_provider_refund",refundProbe)).error?.code).toBe("NOT_FOUND");
  const listProbe={paymentId:refundProbe.paymentId,after:null,limit:30};
  expect((await page.request.post("/api/finance-ledger/provider-refunds",{headers:{origin},data:{operation:"list",...listProbe}})).status()).toBe(404);
  expect((await call("ccp_coaching_list_provider_refunds",listProbe)).error?.code).toBe("NOT_FOUND");

  const creation={workplaceId,studentId,groupId:null,adHocStudents:null,startsAt:start,title:"Synthetic completed lesson",location:null,durationResolution:"inherit",durationMinutes:null,...key()};
  const created=await web("session.create",creation);
  expect(await mcp("session.create",creation)).toMatchObject({replayed:true,session:{id:created.session.id}});
  const sessionId=created.session.id as string;
  const observed={sessionId,expectedUpdatedAt:created.session.updated_at,changes:{status:"completed",actualStart:start,actualStartOrigin:"teacher_observed",actualDuration:50,actualDurationOrigin:"teacher_observed"},
   attendance:[{studentId,expectedUpdatedAt:null,status:"late",note:"Synthetic observed late arrival",actualMode:"video",attendedMinutes:40,leftEarly:true,deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"}],...key()};
  expect(await mcp("lesson.observe",observed)).toMatchObject({replayed:false,session:{status:"completed",actual_duration_minutes:50}});
  expect(await web("lesson.observe",observed)).toMatchObject({replayed:true});
  const source={sessionId,studentId:null,role:"coach_earning",selectedExtras:[]};
  const preview=await web("occurrence.preview",source);
  expect(await mcp("occurrence.preview",source)).toEqual(preview);
  expect(preview.amountMinor).toBe(6000);
  const approved={...source,expectedHash:preview.previewHash,...key()};
  const posted=await web("occurrence.post",approved,201,"/api/finance-ledger/obligations");
  const obligationId=posted.obligation.id as string;
  expect(await mcp("occurrence.post",approved)).toMatchObject({replayed:true,obligation:{id:obligationId}});
  const receipt={billingAccountId,currency:"USD",amountMinor:4000,receivedAt:new Date().toISOString(),method:"wallet",methodLabel:"Bit",reference:"Synthetic receipt",note:"Confirmed money",...key()};
  const payment=await web("receipt.record",receipt,201,"/api/finance-ledger/payments");
  const paymentId=payment.payment.id as string;
  expect(await mcp("receipt.record",receipt)).toMatchObject({replayed:true,payment:{id:paymentId,method:"wallet",method_label:"Bit"}});
  const allocation={paymentId,obligationId,amountMinor:2500,...key()};
  const applied=await mcp("receipt.allocate",allocation);
  expect(await web("receipt.allocate",allocation,201,"/api/finance-ledger/allocations")).toMatchObject({replayed:true,allocation:{id:applied.allocation.id}});
  const correction={kind:"allocation_reversal",targetId:applied.allocation.id,amountMinor:500,reason:"Synthetic allocation correction",...key()};
  expect(await web("finance.reverse",correction,201,"/api/finance-ledger/reversals")).toMatchObject({replayed:false});
  expect(await mcp("finance.reverse",correction)).toMatchObject({replayed:true});
  for(const [operation,path,input] of [
   ["occurrence.post","obligations",approved],
   ["receipt.record","payments",receipt],
   ["receipt.allocate","allocations",allocation],
   ["finance.reverse","reversals",correction],
  ] as const){
   const denied=await otherPage.request.post("/api/finance-ledger/"+path,{headers:{origin},data:{...input,idempotencyKey:randomUUID()}});
   expect(denied.status(),path).toBe(403);
   expect((await foreign(map[operation],{...input,idempotencyKey:randomUUID()})).error,operation).toBeDefined();
   expect((await page.request.post("/api/finance-ledger/"+path,{headers:{origin},data:{...input,teacherId:neighbor.id}})).status()).toBe(400);
   expect((await page.request.post("/api/finance-ledger/"+path,{headers:{origin:"https://example.invalid"},data:input})).status()).toBe(403);
  }
  const close={agreementId:terms.agreement.id,versionId:terms.version.id,expectedRevision:1,endsOn:new Date().toISOString().slice(0,10),reason:"Synthetic reviewed closure",...key()};
  expect(await web("agreement.closeVersion",close)).toMatchObject({revision:2,endsOn:close.endsOn,replayed:false});
  expect(await mcp("agreement.closeVersion",close)).toMatchObject({revision:2,replayed:true});
  expect((await foreign(map["agreement.closeVersion"],{...close,idempotencyKey:randomUUID()})).error?.code).toBe("42501");
  expect(await web("agreement.list",{workplaceId,agreementId:terms.agreement.id,offset:0,limit:30})).toMatchObject({agreements:[{revision:2,versions:[{closedOn:close.endsOn}]}]});
  const future=new Date(Date.now()+14*86400000),on=future.toISOString().slice(0,10);
  const rule={workplaceId,studentId,groupId:null,weekday:future.getUTCDay(),localTime:"10:00",from:on,to:on,location:null,durationResolution:"inherit",durationMinutes:null,...key()};
  const series=await web("series.create",rule);
  expect(await mcp("series.create",rule)).toMatchObject({replayed:true,series:{id:series.series.id}});
  const calendar={workplaceId,studentId,from:on,to:on};
  const forecast=await web("calendar.preview",calendar);
  expect(await mcp("calendar.preview",calendar)).toEqual(forecast);
  expect(forecast.occurrences).toMatchObject([{seriesId:series.series.id,on,durationMinutes:60,projected:true,participants:[{studentId}]}]);
  expect((await foreign(map["calendar.preview"],calendar)).error?.code).toBe("42501");
  const before=await admin.from("teaching_sessions").select("id").eq("teacher_id",teacher.id).eq("source_series_id",series.series.id);
  expect(before.data).toEqual([]);
  await mcp("series.materialize",{seriesId:series.series.id,on,expectedSlotRevision:series.series.updated_at,idempotencyKey:randomUUID()});
  expect(await web("calendar.preview",calendar)).toMatchObject({occurrences:[]});
  const scope={workplaceId,from:day,to:new Date().toISOString().slice(0,10),currency:"USD",billingAccountId};
  const periodReview={workplaceId,periodStart:day,periodEnd:scope.to,currency:"USD",billingAccountId,offset:0,limit:30};
  const periods=await web("period.review",periodReview);
  expect(await mcp("period.review",periodReview)).toEqual(periods);
  expect(periods).toMatchObject({total:0,items:[]});
  expect((await foreign(map["period.review"],periodReview)).error?.code).toBe("42501");
  const totals=await web("finance.read",scope);
  expect(await mcp("finance.read",scope)).toEqual(totals);
  expect(totals.totals).toMatchObject({grossPostedMinor:6000,netAllocatedMinor:2000,outstandingMinor:4000});
  const choicesInput={invoiceId:null,billingAccountId,currency:"USD",periodStart:day,periodEnd:scope.to,offset:0,limit:30};
  const payable=await web("invoice.choices",choicesInput);
  expect(await mcp("invoice.choices",choicesInput)).toEqual(payable);
  expect(payable.obligations).toEqual(expect.arrayContaining([expect.objectContaining({id:obligationId,netDue:6000,netAllocated:2000})]));
  expect((await foreign(map["invoice.choices"],choicesInput)).error?.code).toBe("42501");
  const draftInput={billingAccountId,currency:"USD",periodStart:day,periodEnd:scope.to,obligationIds:[obligationId],notes:"Synthetic private draft",...key()};
  const draft=await mcp("invoice.createFromObligations",draftInput);
  expect(await web("invoice.createFromObligations",draftInput)).toMatchObject({replayed:true});
  const invoiceId=(draft.invoiceId??draft.invoice?.id) as string;
  expect(invoiceId).toMatch(/^[a-f0-9-]{36}$/);
  expect((await web("invoice.choices",choicesInput)).obligations).not.toEqual(expect.arrayContaining([expect.objectContaining({id:obligationId})]));
  expect((await web("invoice.choices",{...choicesInput,invoiceId})).obligations).toEqual(expect.arrayContaining([expect.objectContaining({id:obligationId})]));
  const snapshot=await web("invoice.preview",{invoiceId});
  expect(await mcp("invoice.preview",{invoiceId})).toEqual(snapshot);
  expect(snapshot).toMatchObject({status:"draft",sentAt:null,balance:{net_due:6000,net_allocated:2000,outstanding:4000}});
  const listed=(await call("ccp_billing_invoices_list",{status:"draft",offset:0,limit:50})).data;
  expect(listed.invoices).toEqual(expect.arrayContaining([expect.objectContaining({id:invoiceId,status:"draft",balance:{net_due:6000,net_allocated:2000,outstanding:4000,settled:false}})]));
  const detail=await page.request.get("/api/billing/invoices/"+invoiceId);
  expect(detail.status()).toBe(200);
  expect((await call("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true})).data).toEqual(await detail.json());
  const exportArgs={from:day,to:scope.to};
  const csv=await page.request.get("/api/billing/export?"+new URLSearchParams(exportArgs));
  expect(csv.status()).toBe(200);
  const exported=(await call("ccp_billing_payments_export",{...exportArgs,confirmed:true})).data;
  expect(exported.csv).toEqual(await csv.text());
  expect(exported.rowCount).toBe(1);
  expect(exported.csv).toContain(paymentId);
  expect(exported.csv).toContain(",4000,USD,wallet,Bit,teacher_confirmed,");
  expect(exported.csv).not.toContain(",6000,USD,");
  const ledger=await page.request.get("/api/finance-ledger");
  expect(ledger.status(),await ledger.text()).toBe(200);
  expect((await call("ccp_finance_ledger_list",{})).data).toEqual(await ledger.json());
  const independent=await admin.from("session_attendance").select("actual_delivery_mode,actual_attended_minutes,status").eq("session_id",sessionId).single();
  expect(independent.error).toBeNull();expect(independent.data).toEqual({actual_delivery_mode:"video",actual_attended_minutes:40,status:"late"});
  const readonlyContext=await browser.newContext({baseURL});
  const readOnly=await delegatedTool(await readonlyContext.newPage(),request,"coach:read",teacher);
  const visible=(await readOnly.listTools()).map(x=>x.name);
  for(const operation of Object.keys(map)){
   const isRead=operation.endsWith(".preview")||operation.endsWith(".list")||operation==="period.review"||operation==="finance.options"||operation==="finance.read"||operation==="invoice.sourcePreview"||operation==="invoice.choices"||operation==="invoice.deliveryPreview";
   expect(visible.includes(map[operation]),operation).toBe(isRead);
  }
  const backupRes=await page.request.get("/api/settings/export");
  expect(backupRes.status(),await backupRes.text()).toBe(200);
  const backup=await backupRes.json();
  expect(backup.contract).toBe("chesscoachpal-clean-successor-2026-12-03");
  expect(backup.tables).not.toHaveProperty("payments");
  expect(backup.tables.compensation_agreement_versions).not.toHaveLength(0);
  expect(backup.tables.received_payments).not.toHaveLength(0);
  const backupProjection=await call("ccp_settings_export",{confirmed:true});
  expect(backupProjection.error).toBeUndefined();
  expect(backupProjection.data.restorable).toBe(false);
  const review=await page.request.put("/api/settings/import",{headers:{origin},data:{payload:backup}});
  expect(review.status(),await review.text()).toBe(200);
  const backupPreview=await review.json();
  expect(backupPreview.operatorRestoreRequired).toBe(true);
  const reviewed=await call("ccp_settings_import_preview",{payload:backup});
  expect(reviewed.error).toBeUndefined();
  expect(reviewed.data.sha256).toBe(backupPreview.sha256);
  const rejected=await page.request.post("/api/settings/import",{headers:{origin},data:{payload:backup,expectedSha256:backupPreview.sha256,confirmed:true}});
  expect(rejected.status()).toBe(409);
  expect((await rejected.json()).code).toBe("OPERATOR_RESTORE_REQUIRED");
  expect((await call("ccp_settings_import_apply",{payload:backup,expectedSha256:backupPreview.sha256,confirmed:true})).error?.code).toBe("OPERATOR_RESTORE_REQUIRED");
  // Dedicated adapters are exercised, not just the generic command gateway.
  const invoicePath="/api/billing/invoices/"+invoiceId;
  const manual={amountMinor:1000,receivedAt:new Date().toISOString(),method:"cash",methodLabel:null,reference:null,note:"Synthetic received cash",allocations:[{lineId:snapshot.items[0].lineId,amountMinor:1000}],expectedHash:snapshot.previewHash,...key()};
  const received=await web("invoice.recordPayment",manual,200,invoicePath+"/mark-paid");
  expect(received.invoice.balance).toMatchObject({net_allocated:3000,outstanding:3000});
  expect((await call("ccp_billing_manual_payment_record",{invoiceId,...manual})).data).toMatchObject({replayed:true,payment:{id:received.payment.id}});
  const undo={allocationId:received.allocations[0].allocation.id,amountMinor:1000,reason:"Synthetic correction of invoice allocation",...key()};
  const undoPath=invoicePath+"/payments/"+received.payment.id;
  const corrected=await page.request.delete(undoPath,{headers:{origin},data:undo});
  expect(corrected.status(),await corrected.text()).toBe(200);
  expect((await call("ccp_billing_manual_payment_delete",{invoiceId,paymentId:received.payment.id,...undo})).data).toMatchObject({replayed:true});
  const revised=await web("invoice.preview",{invoiceId});
  expect(revised.balance).toMatchObject({net_allocated:2000,outstanding:4000});
  const draftEdit={...draftInput,sources:[],expectedHash:revised.previewHash,notes:"Reviewed synthetic invoice",...key()};
  const edited=await page.request.put(invoicePath,{headers:{origin},data:draftEdit});
  expect(edited.status(),await edited.text()).toBe(200);
  expect((await call("ccp_billing_invoice_draft_update",{invoiceId,...draftEdit})).data).toMatchObject({replayed:true});
  const current=await web("invoice.preview",{invoiceId});
  const regeneration={...draftEdit,expectedHash:current.previewHash,notes:"Revised synthetic invoice",...key()};
  expect((await page.request.post(invoicePath+"/regenerate",{headers:{origin},data:regeneration})).status()).toBe(200);
  expect((await call("ccp_billing_invoice_regenerate",{invoiceId,...regeneration})).data).toMatchObject({replayed:true});
  expect((await page.request.delete(invoicePath,{headers:{origin}})).status()).toBe(409);
  expect((await call("ccp_billing_invoice_delete",{invoiceId,confirmed:true})).error).toBeDefined();

  const venueContact=randomUUID();
  expect((await admin.from("contacts").insert({id:venueContact,teacher_id:teacher.id,display_name:"Synthetic venue contact"})).error).toBeNull();
  const places=(await call("ccp_workplaces_list",{})).data;
  const workplace=places.find((p:{id:string})=>p.id===workplaceId);
  const metadata={workplaceId,expectedUpdatedAt:workplace.updated_at,operationalType:"club",coachingContactId:venueContact,coachingNotes:"Synthetic venue notes",idempotencyKey:randomUUID()};
  const metadataWrite=await page.request.post("/api/agent/v1",{headers:{origin},data:{action:"workplaces.update",...metadata}});
  expect(metadataWrite.status(),await metadataWrite.text()).toBe(200);
  expect((await call("ccp_workplaces_update",metadata)).error).toBeUndefined();
  expect((await call("ccp_workplaces_list",{})).data).toEqual(expect.arrayContaining([expect.objectContaining({id:workplaceId,operational_type:"club",coaching_contact_id:venueContact,coaching_notes:"Synthetic venue notes"})]));

  const nextDate=new Date(Date.now()+21*86400000).toISOString().slice(0,10);
  const privateInput={studentId,workplaceId,date:nextDate,time:"11:00",location:null,durationResolution:"inherit",durationMinutes:null,...key()};
  const privateLesson=await web("session.create",privateInput,200,"/api/coaching/calendar/private-sessions");
  expect((await call("ccp_private_sessions_create",privateInput)).data).toMatchObject({replayed:true,session:{id:privateLesson.session.id}});
  const privateId=privateLesson.session.id;
  const attendancePath="/api/coaching/sessions/"+privateId+"/attendance";
  const attendanceRes=await page.request.get(attendancePath);
  expect(attendanceRes.status()).toBe(200);
  const unmarked=await attendanceRes.json();
  expect((await call("ccp_session_attendance_list",{sessionId:privateId})).data).toEqual(unmarked);
  expect(unmarked).toMatchObject([{studentId,status:"unmarked"}]);
  const rosterPath="/api/coaching/sessions/"+privateId+"/roster";
  const frozen=await page.request.get(rosterPath);
  expect(frozen.status()).toBe(200);
  const frozenRoster=await frozen.json();
  expect((await call("ccp_sessions_roster_preview",{sessionId:privateId})).data).toEqual(frozenRoster);
  expect((await page.request.post(rosterPath,{headers:{origin:"https://example.invalid"},data:{}})).status()).toBe(403);
  const revisions=await page.request.get(rosterPath+"?revisions=true");
  expect(revisions.status()).toBe(200);
  expect((await call("ccp_sessions_roster_revisions_list",{sessionId:privateId})).data).toEqual(await revisions.json());
  const slotsPath="/api/coaching/calendar/slots";
  const later=new Date(Date.now()+28*86400000);
  const newRule={...rule,from:later.toISOString().slice(0,10),to:new Date(later.getTime()+7*86400000).toISOString().slice(0,10),weekday:later.getUTCDay(),...key()};
  const nativeSlot=await web("series.create",newRule,200,slotsPath);
  expect((await call("ccp_recurring_slots_create",newRule)).data).toMatchObject({replayed:true,series:{id:nativeSlot.series.id}});
  const listedSlots=await page.request.get(slotsPath+"?studentId="+studentId);
  expect(listedSlots.status()).toBe(200);
  expect((await call("ccp_recurring_slots_list",{studentId})).data).toEqual(await listedSlots.json());
  const retirement={cutoff:newRule.to,expectedUpdatedAt:nativeSlot.series.updated_at,...key()};
  const retired=await page.request.delete(slotsPath+"/"+nativeSlot.series.id,{headers:{origin},data:retirement});
  expect(retired.status(),await retired.text()).toBe(200);
  expect((await call("ccp_recurring_slots_delete",{slotId:nativeSlot.series.id,...retirement})).data).toMatchObject({replayed:true});
  expect((await readOnly(map["receipt.record"],{...receipt,idempotencyKey:randomUUID()})).error).toBeDefined();
  await readonlyContext.close();
 }finally{await otherContext.close();}
 // The disposable stack is destroyed after this test, including test users.
});
