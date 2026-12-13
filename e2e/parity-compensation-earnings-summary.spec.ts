import {chooseOption,selectBacking} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";

test("PARITY:PARITY-earnings-summary displays exact posted, applied and outstanding amounts and rejects stale approval",async({page,request,browser,baseURL,isolatedTeacher})=>{
 test.setTimeout(150_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue("ILS"),students=[await f.learner(workplaceId),await f.learner(workplaceId)];
 const groupId=await f.group(workplaceId,students);
 const account=await f.run("ccp_billing_accounts_create",{displayName:"Synthetic reconciliation account "+randomUUID(),accountKind:"organization",...reviewedKey()});
 const billingAccountId=account.id;
 const from="2047-02-01",to="2047-02-28",dates=["05","12","19","26"].map(d=>"2047-02-"+d);
 const hourly=(amountMinor:number)=>f.component("hourly",amountMinor,{hourlyBasis:"instructor_actual"});
 const base=f.coachTerms(workplaceId,billingAccountId,from,[hourly(14000)],{currency:"ILS",to});
 const version=await f.save(base);
 const scope={workplaceId,from,to,currency:"ILS",billingAccountId};
 const tool="ccp_coaching_obligation_read";
 const report=async(expected:Record<string,number>)=>{
  const data=await f.paired("finance.read",tool,scope);
  expect(data).toMatchObject({...scope,settlementBasis:"current",unallocatedCashIncluded:false,totals:expected});
  expect(data.categories[0]).toMatchObject({kind:"coach_earning",...expected});
  return data;
 };
 const lessons:string[]=[],quotes=[];
 for(const date of dates){
  const id=await f.lesson({workplaceId,groupId,startsAt:date+"T09:00:00Z",durationMinutes:90},students);
  const quote=await f.occurrence(id);
  expect(quote).toMatchObject({amountMinor:21000,versionId:version.version.id});
  lessons.push(id);quotes.push(quote);
 }
 await report({obligationCount:0,grossPostedMinor:0,correctedPostedMinor:0,netAllocatedMinor:0,outstandingMinor:0});
 expect((await request.post("/api/coaching/finance.read",{headers:f.headers,data:scope})).status()).toBe(401);
 expect((await call(tool,{...scope,workplaceId:randomUUID()})).error?.code).toBe("42501");
 expect((await f.paired("finance.read",tool,{...scope,currency:"USD"})).totals.obligationCount).toBe(0);
 // An exact review replaces only the selected frozen terms; earlier quote
 // hashes cannot post against the new version. No writes happen at preview.
 const obligations:string[]=[];
 for(const [i,sessionId] of lessons.entries()){
  const exact=await f.save({...base,sessionId,from:dates[i],to:dates[i],components:[hourly(12000)],...reviewedKey()});
  expect((await f.occurrence(sessionId)).previewHash).toBe(quotes[i].previewHash);
  await f.review(sessionId);
  const fresh=await f.occurrence(sessionId);expect(fresh).toMatchObject({versionId:exact.version.id,amountMinor:18000});
  const stale={...f.source(sessionId),expectedHash:quotes[i].previewHash,...reviewedKey()};
  expect((await call("ccp_finance_obligation_approve",stale)).error?.code).toBe("23514");
  expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:stale})).status()).toBe(409);
  const input={...f.source(sessionId),expectedHash:fresh.previewHash,...reviewedKey()};
  const posted=await f.web("occurrence.post",input,201,"/api/finance-ledger/obligations");
  expect(posted.obligation).toMatchObject({session_id:sessionId,agreement_version_id:exact.version.id,billing_account_id:billingAccountId,amount_cents:18000});
  expect(await f.run("ccp_finance_obligation_approve",input)).toEqual({...posted,replayed:true});
  obligations.push(posted.obligation.id);
 }
 await report({obligationCount:4,grossPostedMinor:72000,correctedPostedMinor:72000,netAllocatedMinor:0,outstandingMinor:72000});
 expect((await f.ledger()).receivedPayments).toEqual([]);
 await page.goto("/billing#ledger");
 const panel=page.getByRole("region",{name:"Native finance ledger"});
 await chooseOption(panel.getByRole("combobox",{name:"Action",exact:true}), "report");
 await chooseOption(panel.getByLabel("Workplace",{exact:true}), workplaceId);
 await chooseOption(panel.getByLabel("Billing account",{exact:true}), billingAccountId);
 await panel.getByLabel("Period start",{exact:true}).fill(from);
 await panel.getByLabel("Period end",{exact:true}).fill(to);
 const show=panel.getByRole("button",{name:"Read posted balances",exact:true}),region=panel.getByRole("region",{name:"Read posted balances"});
 const category=()=>region.getByRole("heading",{name:"Occurrence earnings",exact:true}).locator("..");
 await show.press("Enter");await expect(category()).toContainText("720.00");
 await panel.getByLabel("Currency",{exact:true}).fill("USD");
 await expect(region).toHaveCount(0);
 await show.press("Enter");await expect(category()).toContainText("0.00");
 await panel.getByLabel("Currency",{exact:true}).fill("ILS");
 const receivedAt=new Date().toISOString();
 const cash={billingAccountId,currency:"ILS",amountMinor:72000,receivedAt,method:"bank_transfer",methodLabel:null,reference:"Synthetic offline receipt",note:"Verified receipt",...reviewedKey()};
 const receipt=await f.web("receipt.record",cash,201,"/api/finance-ledger/payments");
 expect(await f.run("ccp_finance_payment_record",cash)).toEqual({...receipt,replayed:true});
 await report({netAllocatedMinor:0,outstandingMinor:72000});
 const allocations=[];
 for(const [i,obligationId] of obligations.entries()){
  const input={paymentId:receipt.payment.id,obligationId,amountMinor:18000,...reviewedKey()};
  const applied=await f.run("ccp_finance_allocation_record",input);
  expect(await f.web("allocation.record",input,201,"/api/finance-ledger/allocations")).toEqual({...applied,replayed:true});
  allocations.push(applied.allocation.id);
  await report({netAllocatedMinor:(i+1)*18000,outstandingMinor:72000-(i+1)*18000});
 }
 await show.press("Enter");await expect(category()).toContainText("720.00");
 for(const [kind,targetId,amountMinor] of [["allocation_reversal",allocations[0],5000],["obligation_correction",obligations[0],2000]] as const){
  const input={kind,targetId,amountMinor,effectiveAt:receivedAt,reason:"Synthetic reviewed correction",...reviewedKey()};
  const result=await f.run("ccp_finance_reversal_record",input);
  expect(await f.web("reversal.record",input,201,"/api/finance-ledger/reversals")).toEqual({...result,replayed:true});
 }
 const final=await report({grossPostedMinor:72000,correctedPostedMinor:70000,netAllocatedMinor:67000,outstandingMinor:3000});
 const reader=await browser.newContext({baseURL});
 try{
  const readOnly=await delegatedTool(await reader.newPage(),request,"coach:read",isolatedTeacher);
  expect((await readOnly.listTools()).some(x=>x.name===tool)).toBe(true);
  expect((await readOnly(tool,scope)).data).toEqual(final);
 }finally{await reader.close();}
 // Archived payers remain available for historical reports but not new cash.
 await f.run("ccp_billing_accounts_update",{billingAccountId,status:"archived",expectedRevision:account.revision,...reviewedKey()});
 await page.reload();
 await chooseOption(panel.getByRole("combobox",{name:"Action",exact:true}), "report");
 await chooseOption(panel.getByLabel("Workplace",{exact:true}), workplaceId);
 await chooseOption(panel.getByLabel("Billing account",{exact:true}), billingAccountId);
 await panel.getByLabel("Period start",{exact:true}).fill(from);
 await panel.getByLabel("Period end",{exact:true}).fill(to);
 await show.press("Enter");
 await expect(category()).toContainText("30.00");
 expect(await f.paired("finance.read",tool,scope)).toEqual(final);
 await chooseOption(panel.getByRole("combobox",{name:"Action",exact:true}), "payment");
 await expect(selectBacking(panel.getByLabel("Billing account",{exact:true}))).toHaveValue("");
 await expect(selectBacking(panel.getByLabel("Billing account",{exact:true})).locator('option[value="'+billingAccountId+'"]')).toHaveCount(0);
 const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(4);expect(ledger.receivedPayments).toHaveLength(1);expect(ledger.allocations).toHaveLength(4);expect(ledger.reversals).toHaveLength(2);
});
