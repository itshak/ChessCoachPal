import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";

test("PARITY:PARITY-compensation-agreements exact scopes, 8-pupil group counted once and web/MCP readback",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue("ILS"),billingAccountId=await f.payer(),students:string[]=[];
 for(let i=0;i<8;i++)students.push(await f.learner(workplaceId));
 const groupId=await f.group(workplaceId,students);
 const day="2046-02-05";
 const input=f.coachTerms(workplaceId,billingAccountId,"2046-01-01",[f.component("hourly",12000,{hourlyBasis:"instructor_actual"})],{currency:"ILS"});
 const terms=await f.save(input);
 const sessionId=await f.lesson({workplaceId,groupId,startsAt:day+"T09:00:00Z",durationMinutes:90},students);
 const list={workplaceId,agreementId:terms.agreement.id,offset:0,limit:30};
 const read=await f.paired("agreement.list","ccp_coaching_list_agreements",list);
 expect(read).toMatchObject({total:1,agreements:[{id:terms.agreement.id,revision:1,versions:[{id:terms.version.id,components:[{amount_minor:12000}]}]}]});
 const initial=await f.occurrence(sessionId);
 expect(initial).toMatchObject({amountMinor:18000,actualMinutes:90,versionId:terms.version.id,currency:"ILS"});expect(initial.attendance).toHaveLength(8);
 expect(await f.ledger()).toMatchObject({obligations:[],receivedPayments:[]});
 expect((await call("ccp_coaching_save_agreement_version",{...input,...reviewedKey()})).error?.code).toBe("23P01");
 // Explicit exact terms change only after reviewing the frozen lesson.
 const exact=await f.save(f.coachTerms(workplaceId,billingAccountId,day,[f.component("hourly",10000,{hourlyBasis:"instructor_actual"})],{currency:"ILS",sessionId,to:day}));
 expect((await f.occurrence(sessionId)).previewHash).toBe(initial.previewHash);
 const reviewed=await f.review(sessionId);expect(reviewed.snapshot.version_id).toBe(exact.version.id);
 const changed=await f.occurrence(sessionId);expect(changed.amountMinor).toBe(15000);
 const stale={...f.source(sessionId),expectedHash:initial.previewHash,...reviewedKey()};
 expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:stale})).status()).toBe(409);
 expect((await call("ccp_finance_obligation_approve",stale)).error?.code).toBe("23514");
 expect(await f.ledger()).toMatchObject({obligations:[],receivedPayments:[]});
 const next={...list,agreementId:randomUUID()};
 expect((await call("ccp_coaching_list_agreements",next)).error?.code).toBe("42501");
});

test("PARITY:PARITY-compensation-agreements do not invent missing payer, salary month or external payment",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue(),billingAccountId=await f.payer();
 const base=f.coachTerms(workplaceId,billingAccountId,"2046-01-01",[f.component("fixed_period",750000,{periodCadence:"calendar_month"})]);
 const missing={...base,billingAccountId:null,...reviewedKey()};
 expect((await page.request.post("/api/coaching/agreement.saveVersion",{headers:f.headers,data:missing})).status()).toBe(409);
 expect((await call("ccp_coaching_save_agreement_version",missing)).error?.code).toBe("23514");
 const studentId=await f.learner(workplaceId);
 const unassigned=f.coachTerms(workplaceId,billingAccountId,"2046-01-01",[f.component("per_session",5000)],{
  studentId,role:"participant_charge",payerMode:"assignment",billingAccountId:null,model:"per_lesson"});
 await f.save(unassigned);
 const unbilled=await f.lesson({workplaceId,studentId,startsAt:"2046-01-10T09:00:00Z",durationMinutes:60},[studentId]);
 const charge=f.source(unbilled,studentId);
 const unassignedPreview=await f.occurrence(unbilled,studentId);
 expect(unassignedPreview).toMatchObject({accountId:null,amountMinor:5000});
 const refused={...charge,expectedHash:unassignedPreview.previewHash,...reviewedKey()};
 expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:refused})).status()).toBe(409);
 expect((await call("ccp_finance_obligation_approve",refused)).error?.code).toBe("23514");
 const agreement=await f.save(base);
 const period={versionId:agreement.version.id,studentId:null,groupId:null,periodStart:"2046-02-01",periodEnd:"2046-02-28"};
 const month=await f.paired("period.preview","ccp_coaching_preview_period",period);
 expect(month).toMatchObject({amountMinor:750000,accountId:billingAccountId});
 expect(await f.ledger()).toMatchObject({obligations:[],receivedPayments:[],allocations:[]});
 const week={...period,periodEnd:"2046-02-07"};
 expect((await page.request.post("/api/coaching/period.preview",{headers:f.headers,data:week})).status()).toBe(409);
 expect((await call("ccp_coaching_preview_period",week)).error?.code).toBe("23514");
 const readOnly=await delegatedTool(page,request,"coach:read");
 const tools=await readOnly.listTools();
 expect(tools.some(t=>t.name==="ccp_coaching_preview_period")).toBe(true);
 expect(tools.some(t=>t.name==="ccp_coaching_save_agreement_version")).toBe(false);
 expect(await f.ledger()).toMatchObject({obligations:[],receivedPayments:[]});
});
