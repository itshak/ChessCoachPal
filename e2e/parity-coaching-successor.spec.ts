import {randomUUID,createHmac,createHash} from "node:crypto";
import {createServer} from "node:http";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {mailpitMessagesTo} from "./helpers/mailpit";

// This exact suite runs against the successor installed on a disposable
// GitHub runner. The protected predecessor E2E suite is not suppressed.
test.skip(process.env.CCP_SUCCESSOR_BROWSER_TEST!=="1","Requires isolated successor schema");
test("successor: real browser and OAuth MCP share defaults, observed attendance, native ledger and private invoice drafts",async({page,request,browser,baseURL})=>{
 test.setTimeout(720000);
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
   "session.create":"ccp_coaching_create_session","session.captureCompletedGroup":"ccp_coaching_capture_completed_group","lesson.observe":"ccp_coaching_commit_lesson_observations",
   "roster.correct":"ccp_coaching_correct_roster","attendance.clear":"ccp_coaching_clear_attendance",
   "group.memberships":"ccp_coaching_list_group_memberships","calendar.preview":"ccp_coaching_preview_calendar","session.reschedule":"ccp_coaching_reschedule_scheduled_session","series.create":"ccp_coaching_create_series",
   "series.materialize":"ccp_coaching_materialize_occurrence","series.changeOccurrence":"ccp_coaching_change_occurrence",
   "series.previewMove":"ccp_coaching_preview_occurrence_move","series.commitMove":"ccp_coaching_commit_occurrence_move",
   "series.revokeCancellation":"ccp_coaching_revoke_cancelled_occurrence","series.previewScopedEdit":"ccp_coaching_preview_scoped_series","series.commitScopedEdit":"ccp_coaching_commit_scoped_series",
   "series.split":"ccp_coaching_split_series",
   "makeup.create":"ccp_coaching_create_makeup","agreement.saveVersion":"ccp_coaching_save_agreement_version","agreement.closeVersion":"ccp_coaching_close_agreement_version",
   "terms.preview":"ccp_coaching_preview_terms_review","terms.commit":"ccp_coaching_commit_terms_review",
   "occurrence.preview":"ccp_coaching_preview_occurrence","occurrence.post":"ccp_finance_obligation_approve",
   "coverage.preview":"ccp_coaching_preview_coverage","coverage.commit":"ccp_coaching_commit_coverage",
   "period.review":"ccp_coaching_review_periods","period.preview":"ccp_coaching_preview_period","period.post":"ccp_coaching_post_period","period.reverseSplit":"ccp_coaching_reverse_period_liabilities","revenue.record":"ccp_coaching_record_revenue_evidence",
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
  expect(Object.keys(map)).toHaveLength(59);
  for(const name of Object.values(map))expect(registered,name).toContain(name);
  // Exercise every independently advertised root object through real signed
  // website and delegated MCP transports. No invalid request may write.
  const catalogue=await call.listTools();
  const beforeInvalid=await page.request.get("/api/settings/export");
  expect(beforeInvalid.status()).toBe(200);
  const originalTables=(await beforeInvalid.json()).tables;
  for(const [operation,name] of Object.entries(map)){
   const schema=catalogue.find(t=>t.name===name)?.inputSchema;
   expect(schema,operation).toMatchObject({type:"object",additionalProperties:false});
   const invalid={unexpectedField:"Synthetic strict command probe"};
   const response=await page.request.post("/api/coaching/"+operation,{headers:{origin},data:invalid});
   expect(response.status(),operation).toBe(400);
   expect((await response.json()).code,operation).toBe("INVALID_INPUT");
   expect((await call(name,invalid)).error?.code,operation).toBe("VALIDATION_ERROR");
  }
  const afterInvalid=await page.request.get("/api/settings/export");
  expect(afterInvalid.status()).toBe(200);
  expect((await afterInvalid.json()).tables).toEqual(originalTables);

  async function web(operation:string,data:Record<string,unknown>,expected=200,path?:string){
   const response=await page.request.post(path??("/api/coaching/"+operation),{headers:{origin},data});
   expect(response.status(),await response.text()).toBe(expected);return response.json();
  }
  async function mcp(operation:string,input:Record<string,unknown>){
   const result=await call(map[operation],input);
   expect(result.error,operation).toBeUndefined();return result.data;
  }
  const key=()=>({idempotencyKey:randomUUID(),confirmed:true as const});
  {
  // A real dated membership is shared by the legacy website and MCP
  // adapters. Cancellation retains an audited interval, not a deleted row.
  const madeGroup=await call("ccp_groups_create",{workplaceId,name:"Synthetic dated class",idempotencyKey:randomUUID()});
  expect(madeGroup.error).toBeUndefined();
  const groupId=madeGroup.data.entityId as string;
  const futureDay=new Date(Date.now()+20*86400000).toISOString().slice(0,10);
  const join={groupId,studentId,startsOn:futureDay,endsOn:null,...key()};
  const joinReceipt=await web("groups.enroll",{action:"groups.enroll",...join},200,"/api/agent/v1");
  expect(joinReceipt.data.membership).toMatchObject({starts_on:futureDay,revision:1});
  expect((await call("ccp_groups_enroll",join)).data).toEqual(joinReceipt.data);
  const query={groupId,on:futureDay,includeHistory:true};
  const read=await web("groups.members",{action:"groups.members",...query},200,"/api/agent/v1");
  expect((await call("ccp_groups_members",query)).data).toEqual(read.data);
  expect(read.data).toHaveLength(1);
  expect(read.data[0]).toMatchObject({student_id:studentId,effectiveOnDate:true,revision:1});
  expect((await foreign("ccp_groups_members",query)).error?.code).toBe("NOT_FOUND");
  const close={membershipId:read.data[0].id,expectedRevision:1,mode:"cancel",endsOn:null,reason:"Synthetic reviewed cancellation",...key()};
  const closed=await call("ccp_groups_unenroll",close);
  expect(closed.error).toBeUndefined();
  expect(closed.data.membership.revision).toBe(2);
  expect((await web("groups.unenroll",{action:"groups.unenroll",...close},200,"/api/agent/v1")).data).toEqual(closed.data);
  const history=await mcp("group.memberships",query);
  expect(history.memberships).toHaveLength(1);
  expect(history.memberships[0].cancelled_at).toBeTruthy();
  expect((await call("ccp_groups_members",{groupId,on:futureDay})).data).toEqual([]);
  expect((await call("ccp_groups_enroll",{...join,confirmed:false})).error).toBeDefined();
  expect((await call("ccp_groups_unenroll",{...close,idempotencyKey:randomUUID()})).error?.code).toBe("CONFLICT");
  }
  {
   const pupil=await call("ccp_students_create",{name:"Synthetic dependent group learner",idempotencyKey:randomUUID()});
   expect(pupil.error).toBeUndefined();
   const learner=pupil.data.entityId as string;
   expect((await admin.from("workplace_enrollments").insert({teacher_id:teacher.id,workplace_id:workplaceId,student_id:learner,starts_on:day,source:"manual"})).error).toBeNull();
   const g=await call("ccp_groups_create",{workplaceId,name:"Synthetic dependent class",idempotencyKey:randomUUID()});
   expect(g.error).toBeUndefined();
   const groupId=g.data.entityId as string;
   const join=await call("ccp_groups_enroll",{groupId,studentId:learner,startsOn:new Date(Date.now()+20*86400000).toISOString().slice(0,10),endsOn:null,...key()});
   expect(join.error).toBeUndefined();
   const p={workplaceId,studentId:learner};
   const review=await call("ccp_workplaces_unenroll_preview",p);
   expect(review.error).toBeUndefined();
   expect((await web("workplaces.unenrollPreview",{action:"workplaces.unenrollPreview",...p},200,"/api/agent/v1")).data).toEqual(review.data);
   expect(review.data).toMatchObject({canEnd:false,canEndAfterGroupReview:true,activeGroups:1});
   expect(review.data.affectedGroupMemberships).toEqual([{membershipId:join.data.membership.id,groupId,expectedRevision:1,mode:"cancel",endsOn:null}]);
   const end={...p,expectedRevision:review.data.revision,reason:"Synthetic reviewed dependent membership closure",...key()};
   expect((await call("ccp_workplaces_unenroll",{...end,groupReviews:[]})).error?.code).toBe("CONFLICT");
   const changes={...end,groupReviews:review.data.affectedGroupMemberships};
   const closed=await web("workplaces.unenroll",{action:"workplaces.unenroll",...changes},200,"/api/agent/v1");
   expect(closed.data).toMatchObject({removed:true,replayed:false,closedGroupMemberships:changes.groupReviews});
   expect((await call("ccp_workplaces_unenroll",changes)).data).toEqual({...closed.data,replayed:true});
   expect((await call("ccp_groups_members",{groupId,includeHistory:true})).data).toMatchObject([{revision:2,cancelled_at:expect.any(String)}]);
   expect((await call("ccp_workplaces_enrollments",{workplaceId})).data.some((row:{student_id:string})=>row.student_id===learner)).toBe(false);
  }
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
  const packageBalance=await web("package.preview",{packageId:made.package.id});
  expect(await mcp("package.preview",{packageId:made.package.id})).toEqual(packageBalance);
  expect(packageBalance).toMatchObject({remainingQuantity:6,fundedQuantity:6});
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
  const gatewayReplay=await page.request.post("/api/agent/v1",{headers:{origin},
   data:{action:"sessions.create",...creation}});
  expect(gatewayReplay.status(),await gatewayReplay.text()).toBe(201);
  expect((await gatewayReplay.json()).data).toEqual({...created,replayed:true});
  const modelReplay=await call("ccp_sessions_create",creation);
  expect(modelReplay.error).toBeUndefined();
  expect(modelReplay.data).toEqual({...created,replayed:true});
  const invalidGateway=await page.request.post("/api/agent/v1",{headers:{origin},
   data:{action:"sessions.create",...creation,unknownField:true}});
  expect(invalidGateway.status()).toBe(400);

  const sessionId=created.session.id as string;
  const actualLocation={...location,label:"Observed video venue"};
  const observed={sessionId,expectedUpdatedAt:created.session.updated_at,changes:{status:"completed",actualStart:start,actualStartOrigin:"teacher_observed",actualDuration:50,actualDurationOrigin:"teacher_observed",instructorOutcome:"worked",instructorOutcomeNote:"Synthetic explicit service observation",actualLocation,actualLocationOrigin:"teacher_observed"},
   attendance:[{studentId,expectedUpdatedAt:null,status:"late",note:"Synthetic observed late arrival",actualMode:"video",attendedMinutes:40,leftEarly:true,deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"}],...key()};
  const observationReceipt=await mcp("lesson.observe",observed);
  expect(observationReceipt).toMatchObject({replayed:false,session:{status:"completed",actual_duration_minutes:50,actual_location:actualLocation,actual_location_origin:"teacher_observed"}});
  expect(await web("lesson.observe",observed)).toEqual({...observationReceipt,replayed:true});
  const gatewayObservation=await page.request.post("/api/agent/v1",{headers:{origin},
   data:{action:"sessions.update",...observed}});
  expect(gatewayObservation.status(),await gatewayObservation.text()).toBe(200);
  expect((await gatewayObservation.json()).data).toEqual({...observationReceipt,replayed:true});
  const modelObservation=await call("ccp_sessions_edit",observed);
  expect(modelObservation.error).toBeUndefined();
  expect(modelObservation.data).toEqual({...observationReceipt,replayed:true});

  // Discovery and the inspector must expose the exact new fields, not
  // just a successful mutation receipt. Both read the same row revision.
  const listRequest={action:"sessions.list",workplaceId};
  const listWeb=await page.request.post("/api/agent/v1",{headers:{origin},data:listRequest});
  expect(listWeb.status(),await listWeb.text()).toBe(200);
  const webSessions=(await listWeb.json()).data;
  const listedSessions=await call("ccp_sessions_list",{workplaceId});
  expect(listedSessions.error).toBeUndefined();
  expect(listedSessions.data).toEqual(webSessions);
  const readback=webSessions.find((row:{id:string})=>row.id===sessionId);
  expect(readback).toMatchObject({id:sessionId,revision:observationReceipt.session.updated_at,
   actual_start_origin:"teacher_observed",actual_duration_origin:"teacher_observed",actual_location_origin:"teacher_observed",
   actual_duration_minutes:50,actual_location:actualLocation,instructor_outcome:"worked",instructor_outcome_note:observed.changes.instructorOutcomeNote,
   instructor_outcome_origin:"teacher_observed",planned_location_source:"workplace",
   planned_duration_source:"workplace"});
  const details=await call("ccp_sessions_details",{sessionId});
  expect(details.error).toBeUndefined();
  expect(details.data).toMatchObject({id:sessionId,revision:readback.revision,actual_location:actualLocation,
   actual_location_origin:"teacher_observed",actual_duration_origin:"teacher_observed",
   instructor_outcome:"worked",instructor_outcome_note:observed.changes.instructorOutcomeNote,instructor_outcome_origin:"teacher_observed"});
  expect((await foreign("ccp_sessions_details",{sessionId})).error?.code).toBe("NOT_FOUND");
  const gatewayDetails=await page.request.post("/api/agent/v1",{headers:{origin},
   data:{action:"sessions.details",sessionId}});
  expect(gatewayDetails.status(),await gatewayDetails.text()).toBe(200);
  expect((await gatewayDetails.json()).data).toEqual(details.data);
  const reportDay=start.slice(0,10);
  const reportRange={workplaceId,from:reportDay,to:reportDay};
  const reportHTTP=await page.request.get("/api/coaching/report?"+new URLSearchParams(reportRange));
  expect(reportHTTP.status(),await reportHTTP.text()).toBe(200);
  const actualReport=await reportHTTP.json();
  expect(actualReport.report).toMatchObject({sessions:1,bookedMinutes:60,teachingMinutes:50,unknownTeachingSessions:0});
  const reportMCP=await call("ccp_reports_workplace_summary",reportRange);
  expect(reportMCP.error).toBeUndefined();
  expect(reportMCP.data).toEqual(actualReport);
  const historyRange={...reportRange,studentId};
  const historyHTTP=await page.request.get("/api/coaching/unified-lessons?"+new URLSearchParams(historyRange));
  expect(historyHTTP.status(),await historyHTTP.text()).toBe(200);
  const history=await historyHTTP.json();
  expect(history.summary).toMatchObject({bookedInstructorMinutes:60,evidencedInstructorMinutes:50,
   evidencedMinutesWithoutStart:0,participantAttendanceDecisions:1});
  expect(history.entries[0]).toMatchObject({id:sessionId,delivered:true,actualDurationMinutes:50});
  const historyMCP=await call("ccp_lessons_history_unified",historyRange);
  expect(historyMCP.error).toBeUndefined();
  expect(historyMCP.data).toEqual(history);


  const readExport=await page.request.get("/api/settings/export");
  expect(readExport.status(),await readExport.text()).toBe(200);
  const lessonExport=await readExport.json();
  expect(lessonExport.tables.teaching_sessions.find((row:{id:string})=>row.id===sessionId)).toMatchObject({
   instructor_outcome:"worked",instructor_outcome_note:observed.changes.instructorOutcomeNote});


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
  const correction={kind:"allocation_reversal",targetId:applied.allocation.id,amountMinor:500,reason:"Synthetic allocation correction",effectiveAt:receipt.receivedAt,...key()};
  const reversal=await web("finance.reverse",correction,201,"/api/finance-ledger/reversals");
  expect(reversal).toMatchObject({replayed:false});
  expect(await mcp("finance.reverse",correction)).toMatchObject({...reversal,replayed:true});
  const storedReversal=await admin.from("financial_reversals").select("effective_at,operation_request_id,created_at").eq("teacher_id",teacher.id).eq("id",reversal.reversal.id).single();
  expect(storedReversal.error).toBeNull();
  expect(new Date(storedReversal.data!.effective_at).toISOString()).toBe(correction.effectiveAt);
  expect(storedReversal.data!.operation_request_id).toBe(correction.idempotencyKey);
  expect(Date.parse(storedReversal.data!.created_at)).toBeGreaterThanOrEqual(Date.parse(correction.effectiveAt));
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
  // Real teacher page reads, not only direct preview RPCs, must remain read-only.
  await page.goto("/schedule?week="+on+"&view=week");
  await expect(page.locator('[data-calendar-projection="series-'+series.series.id+'-'+on+'"]')).toBeVisible();
  await page.goto("/dashboard");
  const afterReads=await admin.from("teaching_sessions").select("id").eq("teacher_id",teacher.id).eq("source_series_id",series.series.id);
  expect(afterReads.error).toBeNull();
  expect(afterReads.data).toEqual([]);
  const materialization={seriesId:series.series.id,on,expectedSlotRevision:series.series.updated_at,idempotencyKey:randomUUID()};
  const materialized=await mcp("series.materialize",materialization);
  expect(materialized).toMatchObject({replayed:false,existing:false});
  expect(await web("series.materialize",materialization)).toEqual({...materialized,replayed:true});
  const occurrences=await admin.from("teaching_sessions").select("id").eq("teacher_id",teacher.id).eq("source_series_id",series.series.id);
  expect(occurrences.error).toBeNull();
  expect(occurrences.data).toEqual([{id:materialized.session.id}]);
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
  const historicalScope={...scope,recordedAsOf:applied.allocation.created_at};
  const historicalTotals=await web("finance.read",historicalScope);
  expect(await mcp("finance.read",historicalScope)).toEqual(historicalTotals);
  expect(historicalTotals.settlementBasis).toBe("recorded_as_of");
  expect(historicalTotals.totals).toMatchObject({grossPostedMinor:6000,netAllocatedMinor:2500,outstandingMinor:3500});
  expect((await foreign(map["finance.read"],historicalScope)).error?.code).toBe("42501");
  const beforePosting={...scope,recordedAsOf:"2000-01-01T00:00:00Z"};
  expect((await web("finance.read",beforePosting)).totals).toMatchObject({grossPostedMinor:0,netAllocatedMinor:0,outstandingMinor:0});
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
   const isRead=operation.endsWith(".preview")||operation==="series.previewMove"||operation==="series.previewScopedEdit"||operation.endsWith(".list")||operation==="group.memberships"||operation==="period.review"||operation==="finance.options"||operation==="finance.read"||operation==="invoice.sourcePreview"||operation==="invoice.choices"||operation==="invoice.deliveryPreview";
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
  const crossOwnerReview=await otherPage.request.put("/api/settings/import",{headers:{origin},data:{payload:backup}});
  expect(crossOwnerReview.status(),await crossOwnerReview.text()).toBe(403);
  expect((await crossOwnerReview.json()).code).toBe("BACKUP_OWNER_MISMATCH");
  expect((await foreign("ccp_settings_import_preview",{payload:backup})).error?.code).toBe("BACKUP_OWNER_MISMATCH");
  expect((await foreign("ccp_settings_import_apply",{payload:backup,expectedSha256:backupPreview.sha256,confirmed:true})).error?.code).toBe("BACKUP_OWNER_MISMATCH");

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
  // Reviewed generation uses only posted obligations or exact pending sources.
  const generationChoices=await web("invoice.choices",{operation:"choices",...choicesInput},200,"/api/billing/generate");
  expect((await call("ccp_billing_generation_preview",choicesInput)).data).toEqual(generationChoices);
  const extraStart=new Date(Date.now()-86400000*3).toISOString();
  const extra=await web("session.create",{...creation,startsAt:extraStart,title:"Synthetic pending invoice source",...key()});
  const completion={sessionId:extra.session.id,expectedUpdatedAt:extra.session.updated_at,
   observations:{instructorOutcome:"worked",instructorOutcomeNote:"Synthetic observed instructor work"},
   attendance:[{studentId,expectedUpdatedAt:null,status:"present",note:"Observed attendance"}],...key()};
  const completed=await web("sessions.complete",{action:"sessions.complete",...completion},200,"/api/agent/v1");
  expect(completed.data.session).toMatchObject({status:"completed",instructor_outcome:"worked",instructor_outcome_note:"Synthetic observed instructor work"});
  expect((await call("ccp_sessions_complete",completion)).data).toEqual({...completed.data,replayed:true});
  const recipe={kind:"occurrence",sessionId:extra.session.id,studentId:null,role:"coach_earning",selectedExtras:[]};
  const sourcePreview=await web("invoice.sourcePreview",{operation:"sourcePreview",recipe},200,"/api/billing/generate");
  expect(await mcp("invoice.sourcePreview",{recipe})).toEqual(sourcePreview);
  const draftRecipe={invoiceId:null,expectedHash:null,billingAccountId,currency:"USD",periodStart:day,periodEnd:scope.to,obligationIds:[],sources:[{recipe,previewHash:sourcePreview.previewHash}],notes:"Synthetic pending draft",...key()};
  const generated=await web("invoice.saveDraft",{operation:"saveDraft",...draftRecipe},200,"/api/billing/generate");
  expect((await call("ccp_billing_generation_commit",draftRecipe)).data).toMatchObject({invoiceId:generated.invoiceId,replayed:true});
  expect(generated.pendingSources).toHaveLength(1);
  expect(generated.balance.net_due).toBe(0);
  const voidReview={expectedRevision:generated.revision,...key()};
  const voidResult=await web("invoice.void",voidReview,200,"/api/billing/invoices/"+generated.invoiceId+"/void");
  expect(voidResult).toBeTruthy();
  expect((await call("ccp_billing_invoice_void",{invoiceId:generated.invoiceId,...voidReview})).data).toMatchObject({replayed:true});
  expect(await web("invoice.preview",{invoiceId:generated.invoiceId})).toMatchObject({status:"void"});

  // Dedicated lifecycle and attendance routes exercise reviewed writes.
  const newStart=nextDate+"T13:00:00.000Z";
  const move={expectedUpdatedAt:privateLesson.session.updated_at,newStart,reviewedLocalStart:nextDate+"T13:00:00",reviewedOffsetMinutes:0,location:null,durationResolution:"inherit",durationMinutes:null,reason:"Synthetic reviewed move",...key()};
  const moved=await page.request.patch("/api/coaching/sessions/"+privateId+"/lifecycle",{headers:{origin},data:{operation:"session.reschedule",...move}});
  expect(moved.status(),await moved.text()).toBe(200);
  expect((await call("ccp_sessions_reschedule",{sessionId:privateId,...move})).data).toMatchObject({replayed:true});
  const moveGateway=await page.request.post("/api/agent/v1",{headers:{origin},
   data:{action:"sessions.reschedule",sessionId:privateId,...move}});
  expect(moveGateway.status(),await moveGateway.text()).toBe(200);
  expect((await moveGateway.json()).data).toEqual({...await moved.json(),replayed:true});

  const beforeRegister=await page.request.get("/api/coaching/sessions/"+extra.session.id+"/attendance");
  expect(beforeRegister.status()).toBe(200);
  const marked=(await beforeRegister.json())[0];
  const row={studentId,status:"present",note:"Reviewed video attendance",noticeAt:null,cancelReason:"",expectedUpdatedAt:marked.updatedAt,actualMode:"video",attendedMinutes:35,provider:"Synthetic video",privateLocationNote:null,leftEarly:false,deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"};
  const mark={...row,expectedSessionUpdatedAt:marked.sessionUpdatedAt,...key()};
  const markPath="/api/coaching/sessions/"+extra.session.id+"/attendance";
  const markResponse=await page.request.put(markPath,{headers:{origin},data:mark});
  expect(markResponse.status(),await markResponse.text()).toBe(200);
  expect((await call("ccp_session_attendance_set",{sessionId:extra.session.id,...mark})).data).toMatchObject({replayed:true});
  const afterMark=(await (await page.request.get(markPath)).json())[0];
  const batch={expectedSessionUpdatedAt:afterMark.sessionUpdatedAt,attendance:[{...row,expectedUpdatedAt:afterMark.updatedAt,attendedMinutes:40}],...key()};
  expect((await page.request.post(markPath,{headers:{origin},data:batch})).status()).toBe(200);
  expect((await call("ccp_session_attendance_bulk_set",{sessionId:extra.session.id,...batch})).data).toMatchObject({replayed:true});
  const latestMarkResponse=await page.request.get(markPath);
  expect(latestMarkResponse.status()).toBe(200);
  const latestMark=(await latestMarkResponse.json())[0];
  expect(latestMark).toMatchObject({actualMode:"video",attendedMinutes:40,provider:"Synthetic video"});
  const noteOnly={sessionId:extra.session.id,studentId,status:"present",note:"Synthetic note-only correction",noticeAt:null,cancelReason:"",
   expectedSessionUpdatedAt:latestMark.sessionUpdatedAt,expectedUpdatedAt:latestMark.updatedAt,...key()};
  const noteReceipt=await web("attendance.record",{action:"attendance.record",...noteOnly},200,"/api/agent/v1");
  expect((await call("ccp_attendance_record",noteOnly)).data).toEqual({...noteReceipt.data,replayed:true});
  const retainedMark=(await (await page.request.get(markPath)).json())[0];
  expect(retainedMark).toMatchObject({actualMode:"video",attendedMinutes:40,provider:"Synthetic video",note:noteOnly.note,deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"});
  const clear={sessionId:extra.session.id,studentId,expectedSessionUpdatedAt:retainedMark.sessionUpdatedAt,expectedAttendanceUpdatedAt:retainedMark.updatedAt,...key()};
  expect(await web("attendance.clear",clear)).toMatchObject({cleared:true,replayed:false});
  expect(await mcp("attendance.clear",clear)).toMatchObject({cleared:true,replayed:true});
  expect(await (await page.request.get(markPath)).json()).toMatchObject([{studentId,status:"unmarked",updatedAt:null}]);

  // Verify actual hosted checkout/refund adapters using only the CI loopback
  // provider. This is a real signed webhook, not a direct ledger fixture.
  if(process.env.CCP_SYNTHETIC_STRIPE_ORIGIN!=="http://127.0.0.1:3997")throw Error("Synthetic provider required");
  type Checkout={id:string;object:string;mode:string;status:string;payment_status:string;amount_total:number;currency:string;metadata:Record<string,string>;livemode:boolean;url:string;payment_intent:string|null};
  const checkouts=new Map<string,Checkout>(),keys=new Map<string,string>();
  const account="acct_successor_fixture",refundId="re_successor_fixture",intentId="pi_successor_fixture";
  let paid:Checkout|undefined,expiredCount=0;
  let refundCreated=0;
  const refund=()=>({id:refundId,object:"refund",status:"succeeded",amount:500,currency:"usd",payment_intent:intentId,created:refundCreated});
  const provider=createServer(async(req,res)=>{
   const respond=(body:unknown,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body));};
   if(!req.headers.authorization?.startsWith("Bearer sk_live_chesscoachpal_ci_"))return respond({error:{message:"Synthetic authorization required"}},401);
   const path=new URL(req.url??"/","http://127.0.0.1").pathname;
   if(path==="/v1/account"&&req.method==="GET")return respond({id:account,object:"account"});
   if(path==="/v1/checkout/sessions"&&req.method==="POST"){
    let body="";for await(const chunk of req)body+=String(chunk);
    const form=new URLSearchParams(body),idempotency=String(req.headers["idempotency-key"]??"");
    if(!idempotency)return respond({error:{message:"Missing idempotency"}},400);
    const prior=keys.get(idempotency);if(prior)return respond(checkouts.get(prior));
    const id="cs_test_successor_"+String(checkouts.size+1);
    const s:Checkout={id,object:"checkout.session",mode:"payment",status:"open",payment_status:"unpaid",amount_total:Number(form.get("line_items[0][price_data][unit_amount]")),currency:form.get("line_items[0][price_data][currency]")??"",metadata:{teacher_id:form.get("metadata[teacher_id]")??"",invoice_id:form.get("metadata[invoice_id]")??""},livemode:false,url:"https://checkout.stripe.com/c/pay/"+id,payment_intent:null};
    checkouts.set(id,s);keys.set(idempotency,id);return respond(s);
   }
   const match=/^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/.exec(path);
   if(match){const s=checkouts.get(match[1]);if(!s)return respond({error:{message:"Unknown synthetic session"}},404);
    if(match[2]&&req.method==="POST"){if(s.status!=="open"||s.payment_status!=="unpaid")return respond({error:{message:"Not expirable"}},400);s.status="expired";expiredCount++;}
    return respond(s);
   }
   if(paid&&path==="/v1/payment_intents/"+intentId)return respond({id:intentId,object:"payment_intent",status:"succeeded",amount_received:paid.amount_total,currency:paid.currency,livemode:false,metadata:paid.metadata});
   if(paid&&path==="/v1/refunds/"+refundId)return respond(refund());
   if(paid&&path==="/v1/refunds")return respond({object:"list",data:[refund()],has_more:false,url:path});
   return respond({error:{message:"Unexpected synthetic provider request"}},404);
  });
  await new Promise<void>((resolve,reject)=>{provider.once("error",reject);provider.listen(3997,"127.0.0.1",resolve);});
  try{
   const webhookSecret="whsec_"+randomUUID();
   const config=await page.request.put("/api/settings/policy",{headers:{origin},data:{paymentProvider:"stripe",stripeSecretKey:"sk_"+"live_"+"chesscoachpal_ci_"+randomUUID().replaceAll("-",""),stripePublishableKey:"pk_"+"live_"+"chesscoachpal_ci_"+randomUUID().replaceAll("-",""),stripeWebhookSecret:webhookSecret}});
   expect(config.status()).toBe(200);
   const checkoutPath=invoicePath+"/checkout",finalInvoice=await web("invoice.preview",{invoiceId});
   const approval={expectedHash:finalInvoice.previewHash,confirmed:true,confirmedExternal:true};
   expect((await page.request.post(checkoutPath,{headers:{origin},data:{...approval,confirmedExternal:false}})).status()).toBe(400);
   const first=await web("checkout",approval,200,checkoutPath);
   expect((await call("ccp_billing_invoice_checkout",{invoiceId,...approval})).data).toEqual(first);
   expect(checkouts.size).toBe(1);
   const reviewResponse=await page.request.get(checkoutPath);
   expect(reviewResponse.status()).toBe(200);
   const checkoutReview=await reviewResponse.json();
   expect((await call("ccp_billing_invoice_checkout_review",{invoiceId})).data).toEqual(checkoutReview);
   expect(checkoutReview.checkout).toMatchObject({sessionId:first.sessionId,amountMinor:4000,currency:"USD",state:"open"});
   expect(checkoutReview.checkout).not.toHaveProperty("url");
   const fenced=await page.request.post(invoicePath+"/mark-paid",{headers:{origin},data:{...manual,expectedHash:finalInvoice.previewHash,...key()}});
   expect(fenced.status()).toBe(409);
   const expiry={sessionId:first.sessionId,...approval,expectedHash:checkoutReview.previewHash};
   const cancellation=await page.request.delete(checkoutPath,{headers:{origin},data:expiry});
   expect(cancellation.status(),await cancellation.text()).toBe(200);
   expect((await call("ccp_billing_invoice_checkout_cancel",{invoiceId,...expiry})).data).toMatchObject({state:"expired",replayed:true});
   expect(expiredCount).toBe(1);
   expect((await (await page.request.get(checkoutPath)).json()).checkout).toBeNull();
   const [secondResponse,parallel]=await Promise.all([page.request.post(checkoutPath,{headers:{origin},data:approval}),call("ccp_billing_invoice_checkout",{invoiceId,...approval})]);
   expect(secondResponse.status(),await secondResponse.text()).toBe(200);
   const second=await secondResponse.json();
   expect(parallel.data).toEqual(second);
   expect(second.sessionId).not.toBe(first.sessionId);expect(checkouts.size).toBe(2);
   const session=checkouts.get(second.sessionId)!;
   async function notify(type:string,object:unknown){
    const timestamp=Math.floor(Date.now()/1000);
    const body=JSON.stringify({id:"evt_"+randomUUID(),object:"event",type,created:timestamp,livemode:false,account,data:{object}});
    const signature=createHmac("sha256",webhookSecret).update(timestamp+"."+body).digest("hex");
    const response=await request.post("/api/webhooks/stripe/"+teacher.id,{headers:{"content-type":"application/json","stripe-signature":"t="+timestamp+",v1="+signature},data:body});
    expect(response.status(),await response.text()).toBe(200);return response.json();
   }
   session.status="complete";
   expect(await notify("checkout.session.completed",session)).toMatchObject({pending:true});
   expect((await web("invoice.preview",{invoiceId})).balance.outstanding).toBe(4000);
   session.payment_status="paid";session.payment_intent=intentId;paid=session;
   await notify("checkout.session.async_payment_succeeded",session);
   await notify("checkout.session.completed",session);
   expect((await web("invoice.preview",{invoiceId})).balance).toMatchObject({outstanding:0,net_allocated:6000});
   const receipts=await admin.from("received_payments").select("id,amount_cents").eq("teacher_id",teacher.id).eq("external_reference",intentId);
   expect(receipts.error).toBeNull();expect(receipts.data).toHaveLength(1);expect(receipts.data![0].amount_cents).toBe(4000);
   const verifiedId=receipts.data![0].id;
   const pdf=await page.request.get(invoicePath+"/pdf");
   expect(pdf.status()).toBe(200);expect((await pdf.body()).subarray(0,5).toString()).toBe("%PDF-");
   const remotePdf=await call("ccp_billing_invoice_pdf",{invoiceId,confirmed:true});
   expect(remotePdf.error).toBeUndefined();expect(Buffer.from(remotePdf.data.base64,"base64").subarray(0,5).toString()).toBe("%PDF-");
   refundCreated=Math.ceil(Date.now()/1000);
   expect(await notify("refund.created",refund())).toMatchObject({reviewRequired:true});
   const reviewInput={paymentId:verifiedId,refundId};
   const refundPath="/api/finance-ledger/provider-refunds";
   const refundReview=await web("refund",{operation:"preview",...reviewInput},200,refundPath);
   expect((await call("ccp_coaching_preview_provider_refund",reviewInput)).data).toEqual(refundReview);
   const refundList={paymentId:verifiedId,after:null,limit:30};
   expect((await call("ccp_coaching_list_provider_refunds",refundList)).data).toEqual(await web("refund",{operation:"list",...refundList},200,refundPath));
   const allocationRows=await admin.from("payment_allocations").select("id").eq("teacher_id",teacher.id).eq("received_payment_id",verifiedId);
   expect(allocationRows.error).toBeNull();expect(allocationRows.data).toHaveLength(1);
   await mcp("finance.reverse",{kind:"allocation_reversal",targetId:allocationRows.data![0].id,amountMinor:500,reason:"Reviewed provider refund unallocation",...key()});
   const refundCommit={...reviewInput,amountMinor:500,currency:"USD",package:null,reason:"Reviewed provider refund",...key()};
   expect(await web("refund",{operation:"commit",...refundCommit},200,refundPath)).toMatchObject({replayed:false});
   expect((await call("ccp_coaching_reconcile_provider_refund",refundCommit)).data).toMatchObject({replayed:true});
   expect(await web("refund",{operation:"list",...refundList},200,refundPath)).toMatchObject({items:[{refundId,reconciled:true}]});
   expect((await web("invoice.preview",{invoiceId})).balance.outstanding).toBe(500);
   const refundDate=new Date(refundCreated*1000).toISOString().slice(0,10);
   const refundExportArgs={from:refundDate,to:refundDate};
   const refundCsv=await page.request.get("/api/billing/export?"+new URLSearchParams(refundExportArgs));
   expect(refundCsv.status()).toBe(200);
   const refundExport=(await call("ccp_billing_payments_export",{...refundExportArgs,confirmed:true})).data;
   expect(refundExport.csv).toBe(await refundCsv.text());
   expect(refundExport.csv.split("\n").find((line:string)=>line.includes(",refund,"))).toContain(",500,USD,card,");

  }finally{await new Promise<void>(resolve=>{provider.close(()=>resolve());provider.closeAllConnections();});}
  // A real SMTP delivery of a native invoice pins the exact original bytes.
  // The provider is closed; this test never contacts any external transport.
  const sendRecipient="successor-issued-"+randomUUID()+"@example.invalid",sendContact=randomUUID();
  expect((await admin.from("contacts").insert({id:sendContact,teacher_id:teacher.id,display_name:"Synthetic invoice office",email:sendRecipient,kind:"organization",preferred_locale:"en"})).error).toBeNull();
  expect((await admin.from("billing_accounts").update({contact_id:sendContact}).eq("teacher_id",teacher.id).eq("id",billingAccountId)).error).toBeNull();
  const sendPath=invoicePath+"/send";
  const sendPreviewResponse=await page.request.get(sendPath+"?includeRecipients=true");
  expect(sendPreviewResponse.status(),await sendPreviewResponse.text()).toBe(200);
  const sendPreview=await sendPreviewResponse.json();
  const sendModelPreview=await call("ccp_billing_invoice_send_preview",{invoiceId,includeRecipients:true,confirmed:true});
  expect(sendModelPreview.data).toEqual(sendPreview);
  const sendApproval={approvalDigest:sendPreview.approvalDigest,idempotencyKey:randomUUID(),confirmed:true,confirmedEmail:true};
  const [siteSend,modelSend]=await Promise.all([page.request.post(sendPath,{headers:{origin},data:sendApproval}),call("ccp_billing_invoice_send",{invoiceId,...sendApproval,idempotencyKey:randomUUID()})]);
  expect(Number(siteSend.status()===200)+Number(modelSend.error===undefined)).toBe(1);
  await expect.poll(async()=> (await mailpitMessagesTo(request,sendRecipient)).length,{timeout:10000}).toBe(1);
  const storedPdf=await admin.from("invoice_delivery_claims").select("pdf_sha256,pdf_base64,document_hash,state").eq("teacher_id",teacher.id).eq("invoice_id",invoiceId).eq("state","delivered").single();
  expect(storedPdf.error).toBeNull();
  const originalBytes=Buffer.from(storedPdf.data!.pdf_base64,"base64");
  expect(createHash("sha256").update(originalBytes).digest("hex")).toBe(storedPdf.data!.pdf_sha256);
  const originalResponse=await page.request.get(invoicePath+"/pdf");
  expect(originalResponse.status()).toBe(200);
  expect((await originalResponse.body()).equals(originalBytes)).toBe(true);
  // Later receipt and settings changes affect balance, not the issued PDF.
  const afterIssue=await web("invoice.preview",{invoiceId});
  expect(afterIssue).toMatchObject({status:"sent",balance:{outstanding:500}});
  const remainingPayment={...manual,expectedHash:afterIssue.previewHash,amountMinor:500,receivedAt:new Date().toISOString(),allocations:[{lineId:afterIssue.items[0].lineId,amountMinor:500}],...key()};
  await web("invoice.recordPayment",{invoiceId,...remainingPayment});
  expect((await web("invoice.preview",{invoiceId})).balance.outstanding).toBe(0);
  expect((await page.request.put("/api/settings/policy",{headers:{origin},data:{businessName:"Synthetic changed issuer",paymentInstructions:"Changed after issue"}})).status()).toBe(200);
  expect((await admin.from("billing_accounts").update({display_name:"Changed payer name"}).eq("teacher_id",teacher.id).eq("id",billingAccountId)).error).toBeNull();
  const historical=await page.request.get(invoicePath+"/pdf");
  expect(historical.status()).toBe(200);expect((await historical.body()).equals(originalBytes)).toBe(true);
  const archivedModel=await call("ccp_billing_invoice_pdf",{invoiceId,confirmed:true});
  expect(archivedModel.error).toBeUndefined();expect(Buffer.from(archivedModel.data.base64,"base64").equals(originalBytes)).toBe(true);
  expect((await otherPage.request.get(invoicePath+"/pdf")).status()).toBe(404);
  expect((await foreign("ccp_billing_invoice_pdf",{invoiceId,confirmed:true})).error?.code).toBe("NOT_FOUND");
  expect((await mailpitMessagesTo(request,sendRecipient)).length).toBe(1);
  // A separate participant service carries one assessment and two liabilities.
  // Use the native browser and delegated model commands, not privileged writes.
  const splitPrimary=randomUUID(),splitSponsor=randomUUID();
  expect((await admin.from("billing_accounts").insert([
   {id:splitPrimary,teacher_id:teacher.id,display_name:"Synthetic primary payer",account_kind:"organization"},
   {id:splitSponsor,teacher_id:teacher.id,display_name:"Synthetic sponsor payer",account_kind:"organization"}
  ])).error).toBeNull();
  const splitStart=new Date(Date.now()-86400000*3+7200000).toISOString();
  const splitSession=await web("session.create",{...creation,startsAt:splitStart,title:"Synthetic split liability lesson",...key()});
  const splitId=splitSession.session.id,splitDay=splitStart.slice(0,10);
  await mcp("agreement.saveVersion",{...agreement,studentId,sessionId:splitId,role:"participant_charge",payerMode:"exact",
   billingAccountId:splitPrimary,model:"per_lesson",from:splitDay,to:splitDay,note:"Reviewed split charge terms",
   components:[{kind:"per_session",role:"standalone",eligibility:"all_qualifying",amountMinor:10000,extraAllQualifyingConfirmed:false}],...key()});
  await web("lesson.observe",{sessionId:splitId,expectedUpdatedAt:splitSession.session.updated_at,changes:{status:"completed"},
   attendance:[{studentId,expectedUpdatedAt:null,status:"present",note:"Reviewed split service attendance"}],...key()});
  const splitInput={sessionId:splitId,studentId,role:"participant_charge",selectedExtras:[],liabilityPortions:[
   {billingAccountId:splitPrimary,amountMinor:6000,reason:"Reviewed parent contribution"},
   {billingAccountId:splitSponsor,amountMinor:4000,reason:"Reviewed sponsor contribution"}]};
  const splitPreview=await mcp("occurrence.preview",splitInput);
  expect(await web("occurrence.preview",splitInput)).toEqual(splitPreview);
  expect(splitPreview.amountMinor).toBe(10000);
  expect((await foreign(map["occurrence.preview"],splitInput)).error?.code).toBe("42501");
  const splitApproval={...splitInput,expectedHash:splitPreview.previewHash,...key()};
  const splitPosted=await web("occurrence.post",splitApproval,201,"/api/finance-ledger/obligations");
  expect(splitPosted).toMatchObject({obligation:null,decision:{kind:"split_charge",service_amount_minor:10000},replayed:false});
  expect(splitPosted.obligations).toHaveLength(2);
  expect(await mcp("occurrence.post",splitApproval)).toEqual({...splitPosted,replayed:true});
  const primary=splitPosted.obligations.find((o:{billing_account_id:string})=>o.billing_account_id===splitPrimary);
  const sponsor=splitPosted.obligations.find((o:{billing_account_id:string})=>o.billing_account_id===splitSponsor);
  expect(primary.amount_cents).toBe(6000);expect(sponsor.amount_cents).toBe(4000);
  for(const debt of [primary,sponsor]){
   const filters={workplaceId,from:splitDay,to:splitDay,currency:"USD",billingAccountId:debt.billing_account_id};
   const balances=await web("finance.read",filters);
   expect(await mcp("finance.read",filters)).toEqual(balances);
   expect(balances.totals).toMatchObject({grossPostedMinor:debt.amount_cents,outstandingMinor:debt.amount_cents});
   const doc=await web("invoice.createFromObligations",{billingAccountId:debt.billing_account_id,currency:"USD",periodStart:splitDay,periodEnd:splitDay,obligationIds:[debt.id],notes:"Reviewed payer share",...key()});
   expect((await web("invoice.preview",{invoiceId:doc.invoiceId??doc.invoice?.id})).balance.net_due).toBe(debt.amount_cents);
  }
  const returnSplit={sessionId:splitId,studentId,expectedDecision:splitPosted.decision.id,reason:"Reviewed reversal of both liabilities",...key()};
  const splitReversed=await mcp("settlement.reverse",returnSplit);
  expect(splitReversed.liabilityReversalIds).toHaveLength(2);
  expect(await web("settlement.reverse",returnSplit)).toEqual({...splitReversed,replayed:true});
  for(const debt of [primary,sponsor]){
   expect((await web("finance.read",{workplaceId,from:splitDay,to:splitDay,currency:"USD",billingAccountId:debt.billing_account_id})).totals.correctedPostedMinor).toBe(0);
  }
  // Split fixed contract period on the enrolled student, without a second
  // receivable for the assessment itself. The interval starts on the known
  // enrollment date; no backdated enrollment is invented.
  const assignment=await call("ccp_student_billing_assignments_create",{studentId,workplaceId,billingAccountId:splitPrimary,effectiveFrom:day,effectiveTo:splitDay,...key()});
  expect(assignment.error).toBeUndefined();
  const periodTerms=await mcp("agreement.saveVersion",{...agreement,studentId,role:"participant_charge",payerMode:"assignment",billingAccountId:null,
   model:"term",from:day,to:splitDay,periodStart:day,periodEnd:splitDay,note:"Reviewed fixed contract split",
   components:[{kind:"fixed_course",role:"standalone",eligibility:"all_qualifying",amountMinor:12000,periodCadence:"contract_period",extraAllQualifyingConfirmed:false}],...key()});
  const splitPeriod={versionId:periodTerms.version.id,studentId,groupId:null,periodStart:day,periodEnd:splitDay,slices:null,liabilityPortions:[
   {billingAccountId:splitPrimary,amountMinor:7000,reason:"Reviewed parent period share"},
   {billingAccountId:splitSponsor,amountMinor:5000,reason:"Reviewed sponsor period share"}]};
  const periodPreview=await web("period.preview",splitPeriod);
  expect(await mcp("period.preview",splitPeriod)).toEqual(periodPreview);expect(periodPreview.amountMinor).toBe(12000);
  const periodApproval={...splitPeriod,expectedHash:periodPreview.previewHash,...key()};
  const periodPosted=await mcp("period.post",periodApproval);
  expect(periodPosted).toMatchObject({obligation:null,assessment:{amount_minor:12000}});
  expect(periodPosted.obligations).toHaveLength(2);
  expect(await web("period.post",periodApproval)).toEqual({...periodPosted,replayed:true});
  const periodReturn={assessmentId:periodPosted.assessment.id,reason:"Reviewed period liability reversal",...key()};
  expect((await foreign(map["period.reverseSplit"],periodReturn)).error?.code).toBe("42501");
  const periodReversed=await web("period.reverseSplit",periodReturn);
  expect(periodReversed.liabilityReversalIds).toHaveLength(2);
  expect(await mcp("period.reverseSplit",periodReturn)).toEqual({...periodReversed,replayed:true});
  await readonlyContext.close();
 }finally{await otherContext.close();}
 // The disposable stack is destroyed after this test, including test users.
});
