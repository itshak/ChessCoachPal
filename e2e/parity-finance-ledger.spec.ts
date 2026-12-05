import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey,invoiceTestOrigin} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";
const origin=invoiceTestOrigin;

test("PARITY native ledger: confirm a group earning once, record real cash separately, allocate partially and reverse without editing history",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue("ILS"),billingAccountId=await f.payer();
 const studentIds:string[]=[];
 for(let i=0;i<8;i++)studentIds.push(await f.learner(workplaceId));
 const groupId=await f.group(workplaceId,studentIds);
 const agreement=await f.save(f.coachTerms(workplaceId,billingAccountId,"2046-01-01",[f.component("hourly",12000,{hourlyBasis:"instructor_actual"})],{currency:"ILS"}));
 const sessionId=await f.lesson({workplaceId,groupId,startsAt:"2046-02-05T09:00:00Z",durationMinutes:90},studentIds);
 const preview=await f.occurrence(sessionId);
 expect(preview).toMatchObject({amountMinor:18000,actualMinutes:90,versionId:agreement.version.id});
 expect(preview.attendance).toHaveLength(8);
 expect((await f.ledger()).obligations).toEqual([]);
 const approved={...f.source(sessionId),expectedHash:preview.previewHash,...reviewedKey()};
 const approval=await call("ccp_finance_obligation_approve",approved);
 expect(approval.error).toBeUndefined();
 const obligationId=approval.data.obligation.id as string;
 expect(approval.data.obligation).toMatchObject({
  kind:"coach_earning",amount_cents:18000,
  billing_account_id:billingAccountId,session_id:sessionId,
 });
 const webReplay=await page.request.post("/api/finance-ledger/obligations",{
  headers:{origin},data:approved,
 });
 expect(webReplay.status(),await webReplay.text()).toBe(201);
 expect((await webReplay.json()).replayed).toBe(true);
 const double=await call("ccp_finance_obligation_approve",{
  ...approved,idempotencyKey:randomUUID(),
 });
 expect(double.error).toBeDefined(); // unique instructor occurrence
 const receipt={
  billingAccountId,currency:"ILS",amountMinor:6000,
  receivedAt:new Date().toISOString(),method:"bank_transfer" as const,
  methodLabel:null,reference:"synthetic "+randomUUID(),note:"Actual synthetic receipt",
  idempotencyKey:randomUUID(),confirmed:true as const,
 };
 const recorded=await page.request.post("/api/finance-ledger/payments",{
  headers:{origin},data:receipt,
 });
 expect(recorded.status(),await recorded.text()).toBe(201);
 const paymentId=(await recorded.json()).payment.id as string;
 const replay=await call("ccp_finance_payment_record",receipt);
 expect(replay.error).toBeUndefined();
 expect(replay.data.replayed).toBe(true);
 const allocation={
  paymentId,obligationId,amountMinor:2500,
  idempotencyKey:randomUUID(),confirmed:true as const,
 };
 const allocated=await call("ccp_finance_allocation_record",allocation);
 expect(allocated.error).toBeUndefined();
 const allocationId=allocated.data.allocation.id as string;
 const webAllocation=await page.request.post("/api/finance-ledger/allocations",{
  headers:{origin},data:allocation,
 });
 expect(webAllocation.status(),await webAllocation.text()).toBe(201);
 expect((await webAllocation.json()).replayed).toBe(true);
 const reversal={
  kind:"allocation_reversal" as const,targetId:allocationId,
  amountMinor:500,reason:"Correct an erroneously allocated amount",effectiveAt:receipt.receivedAt,
  idempotencyKey:randomUUID(),confirmed:true as const,
 };
 const reversed=await page.request.post("/api/finance-ledger/reversals",{
  headers:{origin},data:reversal,
 });
 expect(reversed.status(),await reversed.text()).toBe(201);
 expect((await call("ccp_finance_reversal_record",reversal)).data.replayed).toBe(true);
 const refund=await call("ccp_finance_reversal_record",{
  kind:"payment_refund",targetId:paymentId,amountMinor:1000,
  reason:"Teacher confirmed money returned outside the app",effectiveAt:receipt.receivedAt,
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(refund.error).toBeUndefined();
 const overRefund=await call("ccp_finance_reversal_record",{
  kind:"payment_refund",targetId:paymentId,amountMinor:4000,
  reason:"Must fail because allocation remains outstanding",effectiveAt:receipt.receivedAt,
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(overRefund.error?.code).toBe("23514");
 const correction=await call("ccp_finance_reversal_record",{
  kind:"obligation_correction",targetId:obligationId,amountMinor:2000,
  reason:"Teacher corrected projected billing amount",effectiveAt:receipt.receivedAt,
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(correction.error).toBeUndefined();
 const web=await page.request.get("/api/finance-ledger");
 expect(web.status(),await web.text()).toBe(200);
 const mcp=await call("ccp_finance_ledger_list",{});
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(await web.json());
 expect(mcp.data.obligations.some((o:{id:string})=>o.id===obligationId)).toBe(true);
 expect(mcp.data.receivedPayments.some((p:{id:string})=>p.id===paymentId)).toBe(true);
 expect(mcp.data.reversals).toEqual(expect.arrayContaining([
  expect.objectContaining({kind:"payment_refund",amount_cents:1000}),
  expect.objectContaining({kind:"obligation_correction",amount_cents:2000}),
 ]));
 const readOnly=await delegatedTool(page,request,"coach:read");
 const discovered=await readOnly.listTools();
 expect(discovered.some((t:{name:string})=>t.name==="ccp_finance_ledger_list")).toBe(true);
 expect(discovered.some((t:{name:string})=>t.name==="ccp_finance_payment_record")).toBe(false);
});
