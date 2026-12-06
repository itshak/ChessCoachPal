import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {recurrenceReviewFixture} from "./helpers/native-recurrence-review";
import {reviewedKey} from "./helpers/native-invoice";
import {createAssignedPayer} from "./helpers/canonical-payer";

test("FINANCE: group session bills distinct frozen students once and locks paid teaching history",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email);
 const {f,workplaceId}=x,students=[x.studentId,await f.learner(workplaceId)],billingAccounts:string[]=[];
 const date="2085-02-10";
 for(const studentId of students){
  const {billingAccountId}=await createAssignedPayer(call,{workplaceId,studentId,effectiveFrom:date,displayName:"Synthetic billing account "+randomUUID()});
  billingAccounts.push(billingAccountId);
 }
 const groupId=await f.group(workplaceId,students),coachPayer=await f.payer();
 await f.save(f.coachTerms(workplaceId,coachPayer,date,[f.component("hourly",12000,{hourlyBasis:"instructor_actual"})],{to:date}));
 await f.save(f.coachTerms(workplaceId,coachPayer,date,[f.component("per_session",3000)],{groupId,role:"participant_charge",model:"per_lesson",payerMode:"assignment",billingAccountId:null,to:date}));
 const sessionId=await f.lesson({workplaceId,groupId,startsAt:date+"T13:00:00Z",durationMinutes:60},students);
 expect((await f.occurrence(sessionId)).amountMinor).toBe(12000);
 const invoices:string[]=[],obligations:string[]=[];
 for(const [i,studentId] of students.entries()){
  const quote=await f.occurrence(sessionId,studentId);
  expect(quote).toMatchObject({amountMinor:3000,accountId:billingAccounts[i]});
  const input={...f.source(sessionId,studentId),expectedHash:quote.previewHash,...reviewedKey()};
  const posted=await f.run("ccp_finance_obligation_approve",input);
  expect(posted.obligation).toMatchObject({session_id:sessionId,student_id:studentId,billing_account_id:billingAccounts[i],amount_cents:3000});
  expect(await f.web("occurrence.post",input,201,"/api/finance-ledger/obligations")).toEqual({...posted,replayed:true});
  expect((await call("ccp_finance_obligation_approve",{...input,...reviewedKey()})).error?.code).toBe("23514");
  obligations.push(posted.obligation.id);
  const draft={billingAccountId:billingAccounts[i],currency:"USD",periodStart:date,periodEnd:date,invoiceId:null,expectedHash:null,obligationIds:[posted.obligation.id],sources:[],notes:"One frozen participant charge",...reviewedKey()};
  const invoice=await f.run("ccp_billing_generation_commit",draft);
  expect(await f.web("invoice.saveDraft",{operation:"saveDraft",...draft},200,"/api/billing/generate")).toEqual({...invoice,replayed:true});
  invoices.push(invoice.invoiceId);
  expect((await call("ccp_billing_generation_commit",{...draft,...reviewedKey()})).error?.code).toBe("CONFLICT");
 }
 // Creating the additional learner changes the ledger lookup catalogue, so
 // take the immutable baseline only after all test fixture setup is complete.
 const additional=await f.learner(workplaceId);
 const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(2);expect(ledger.receivedPayments).toEqual([]);
 const lines=await x.rows("invoice_items");
 expect(lines).toHaveLength(2);expect(new Set(lines.map(r=>r.obligation_id))).toEqual(new Set(obligations));
 expect(new Set(lines.map(r=>r.invoice_id))).toEqual(new Set(invoices));
 const frozen=await x.rows("teaching_sessions"),roster=await x.rows("session_participants");
 const changed=await x.admin.from("teaching_sessions").update({duration_minutes:90}).eq("teacher_id",x.teacherId).eq("id",sessionId);
 expect(changed.error?.code).toBe("42501");
 const details=await f.run("ccp_sessions_details",{sessionId});expect(details.duration_minutes).toBe(60);
 const corrected={sessionId,studentIds:[...students,additional],expectedUpdatedAt:details.updated_at,reason:"Reviewed attempted post-finance roster change",...reviewedKey()};
 expect((await call("ccp_coaching_correct_roster",corrected)).error?.code).toBe("23514");
 expect(await x.rows("teaching_sessions")).toEqual(frozen);expect(await x.rows("session_participants")).toEqual(roster);
 expect(await f.ledger()).toEqual(ledger);expect(await x.rows("invoice_items")).toEqual(lines);
});
