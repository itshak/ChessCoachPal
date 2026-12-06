import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";

test("PARITY: dated compensation preserves posted rates, binds one payer per lesson and posts a full fixed month only",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const school=await f.venue("ILS"),privateVenue=await f.venue("ILS"),schoolPayer=await f.payer(),guardian=await f.payer(),federation=await f.payer();
 const pupil=await f.learner(school);
 await f.run("ccp_workplaces_enroll",{workplaceId:privateVenue,studentId:pupil,idempotencyKey:randomUUID()});
 const completed=(workplaceId:string,date:string)=>f.lesson({workplaceId,studentId:pupil,startsAt:date+"T09:00:00Z",durationMinutes:90},[pupil]);
 const oldDay="2049-02-10",newDay="2049-03-10";
 const base=f.coachTerms(school,schoolPayer,"2049-02-01",[f.component("hourly",12000,{hourlyBasis:"instructor_actual"})],{currency:"ILS"});
 const old=await f.save(base),oldSession=await completed(school,oldDay);
 const post=async(sessionId:string,amount:number,studentId:string|null=null)=>{
  const preview=await f.occurrence(sessionId,studentId);expect(preview.amountMinor).toBe(amount);
  const approval={...f.source(sessionId,studentId),expectedHash:preview.previewHash,...reviewedKey()};
  const saved=await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations");
  expect(await f.run("ccp_finance_obligation_approve",approval)).toEqual({...saved,replayed:true});
  return {saved,approval,preview};
 };
 const oldPosted=await post(oldSession,18000);
 expect(oldPosted.saved.obligation).toMatchObject({session_id:oldSession,agreement_version_id:old.version.id,billing_account_id:schoolPayer,amount_cents:18000});
 // Effective closure is append-only; a new version cannot erase the
 // already posted historical terms. Pin the next version before teaching.
 const versions=await f.paired("agreement.list","ccp_coaching_list_agreements",{workplaceId:school,agreementId:old.agreement.id,offset:0,limit:30});
 const previousComponentId=versions.agreements[0].versions[0].components[0].id;
 const next=await f.save({...base,agreementId:old.agreement.id,expectedRevision:1,from:"2049-03-01",to:"2049-04-30",closePrevious:old.version.id,
  components:[f.component("hourly",14000,{hourlyBasis:"instructor_actual",previousComponentId:previousComponentId})],...reviewedKey()});
 expect(next.agreement.revision).toBe(2);
 const newSession=await completed(school,newDay),newPosted=await post(newSession,21000);
 expect(newPosted.saved.obligation).toMatchObject({agreement_version_id:next.version.id,billing_account_id:schoolPayer,amount_cents:21000});
 expect(await f.web("occurrence.post",oldPosted.approval,201,"/api/finance-ledger/obligations")).toEqual({...oldPosted.saved,replayed:true});
 const schoolScope={workplaceId:school,from:oldDay,to:newDay,currency:"ILS",billingAccountId:schoolPayer};
 expect(await f.paired("finance.read","ccp_coaching_obligation_read",schoolScope)).toMatchObject({teachingEarnings:{obligationCount:2,grossPostedMinor:39000,outstandingMinor:39000,netAllocatedMinor:0}});
 const privateDay="2049-03-09",sponsorDay="2049-03-12";
 const assign=await f.run("ccp_student_billing_assignments_create",{studentId:pupil,workplaceId:privateVenue,billingAccountId:guardian,effectiveFrom:"2049-03-01",...reviewedKey()});
 const participant=f.coachTerms(privateVenue,guardian,"2049-03-01",[f.component("per_session",8000)],{role:"participant_charge",payerMode:"assignment",billingAccountId:null,model:"per_lesson",currency:"ILS",studentId:pupil,to:"2049-03-31"});
 const terms=await f.save(participant),firstPrivate=await completed(privateVenue,privateDay);
 const privatePosted=await post(firstPrivate,8000,pupil);
 expect(privatePosted.saved.obligation).toMatchObject({agreement_version_id:terms.version.id,billing_account_id:guardian,student_id:pupil});
 await f.run("ccp_student_billing_assignments_end",{studentId:pupil,assignmentId:assign.id,expectedRevision:1,effectiveTo:"2049-03-11",...reviewedKey()});
 await f.run("ccp_student_billing_assignments_create",{studentId:pupil,workplaceId:privateVenue,billingAccountId:federation,effectiveFrom:sponsorDay,effectiveTo:sponsorDay,...reviewedKey()});
 const sponsored=await completed(privateVenue,sponsorDay);
 const original=await f.occurrence(sponsored,pupil);expect(original).toMatchObject({accountId:federation,amountMinor:8000});
 const sponsorTerms=await f.save({...participant,sessionId:sponsored,payerMode:"exact",billingAccountId:federation,from:sponsorDay,to:sponsorDay,components:[f.component("per_session",9000)],...reviewedKey()});
 expect((await f.occurrence(sponsored,pupil)).previewHash).toBe(original.previewHash);
 await f.review(sponsored,pupil);
 const sponsorPosted=await post(sponsored,9000,pupil);
 expect(sponsorPosted.saved.obligation).toMatchObject({billing_account_id:federation,agreement_version_id:sponsorTerms.version.id,student_id:pupil,session_id:sponsored});
 expect(await f.web("occurrence.post",privatePosted.approval,201,"/api/finance-ledger/obligations")).toEqual({...privatePosted.saved,replayed:true});
 const salary=await f.save({...base,agreementId:old.agreement.id,expectedRevision:2,from:"2049-05-01",to:"2049-05-31",components:[f.component("fixed_period",60000,{periodCadence:"calendar_month"})],...reviewedKey()});
 const period={versionId:salary.version.id,studentId:null,groupId:null,periodStart:"2049-05-01",periodEnd:"2049-05-31"};
 expect((await call("ccp_coaching_preview_period",{...period,periodStart:"2049-05-02"})).error?.code).toBe("23514");
 const month=await f.paired("period.preview","ccp_coaching_preview_period",period);
 expect(month.amountMinor).toBe(60000);
 const salaryApproval={...period,expectedHash:month.previewHash,...reviewedKey()};
 const fixed=await f.web("period.post",salaryApproval);
 expect(await f.run("ccp_coaching_post_period",salaryApproval)).toEqual({...fixed,replayed:true});
 expect(fixed.obligation).toMatchObject({kind:"period_compensation",session_id:null,student_id:null,amount_cents:60000,billing_account_id:schoolPayer,period_start:"2049-05-01",period_end:"2049-05-31"});
 const expected=new Map([[oldPosted.saved.obligation.id,[schoolPayer,18000]],[newPosted.saved.obligation.id,[schoolPayer,21000]],[privatePosted.saved.obligation.id,[guardian,8000]],[sponsorPosted.saved.obligation.id,[federation,9000]],[fixed.obligation.id,[schoolPayer,60000]]]);
 const ledger=await f.ledger();
 expect(Object.fromEntries(ledger.obligations.map((x:{id:string;billing_account_id:string;amount_cents:number})=>[x.id,[x.billing_account_id,x.amount_cents]]))).toEqual(Object.fromEntries(expected));
 expect(ledger.receivedPayments).toEqual([]);expect(ledger.allocations).toEqual([]);
 expect(await f.paired("finance.read","ccp_coaching_obligation_read",{...schoolScope,to:"2049-05-31"})).toMatchObject({teachingEarnings:{obligationCount:3,grossPostedMinor:99000,netAllocatedMinor:0}});
});
