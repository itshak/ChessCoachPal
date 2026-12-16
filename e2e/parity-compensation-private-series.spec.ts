import {chooseOption,selectBacking} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {createNativeSeries,splitNativeSeries,materializeNativeSeries} from "./helpers/native-series";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";

test("PARITY: private recurring coach terms use the proven root and actual non-UTC taught day",async({page,request,browser,baseURL,isolatedTeacher})=>{
 test.setTimeout(145_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"Private series venue "+randomUUID(),timezone:"Asia/Jerusalem",currency:"ILS",idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId),billingAccountId=await f.payer();
 const day="2059-12-01",taught="2059-12-02",later="2059-12-08",weekday=new Date(day+"T00:00:00Z").getUTCDay();
 const base=f.coachTerms(workplaceId,billingAccountId,day,[f.component("per_session",9000)],{currency:"ILS",to:later});
 const broad=await f.save(base);
 const rule=await createNativeSeries(call,{workplaceId,studentId,weekday,localTime:"00:15",from:day,to:later,durationMinutes:60});
 const otherRule=await createNativeSeries(call,{workplaceId,studentId,weekday,localTime:"14:00",from:day,to:later,durationMinutes:60});
 const first=await materializeNativeSeries(call,rule,day);
 const tail=await splitNativeSeries(call,rule,later,"00:45");
 expect(tail.series_id).toBe(rule.id);expect(tail.id).not.toBe(rule.id);
 const priority=await materializeNativeSeries(call,tail,later);
 const unrelated=await materializeNativeSeries(call,otherRule,day);
 expect(first.starts_at.slice(0,10)).not.toBe(day);
 const moved={sessionId:first.id,expectedUpdatedAt:first.updated_at,newStart:"2059-12-01T22:15:00Z",
  reviewedLocalStart:taught+"T00:15:00",reviewedOffsetMinutes:120,location:null,durationResolution:"specified",durationMinutes:60,reason:"Reviewed movement to the following local day",...reviewedKey()};
 const rescheduled=await f.web("session.reschedule",moved);
 expect(await f.run("ccp_sessions_reschedule",moved)).toEqual({...rescheduled,replayed:true});
 const saved=await f.run("ccp_sessions_details",{sessionId:first.id});
 expect(saved).toMatchObject({source_series_id:rule.id,slot_occurrence_date:day,rescheduled_from_date:day});
 expect(new Date(saved.starts_at).toISOString()).toBe("2059-12-01T22:15:00.000Z");
 for(const row of [saved,priority,unrelated]){
  await f.run("ccp_sessions_complete",{sessionId:row.id,expectedUpdatedAt:row.updated_at,observations:reviewedPlannedTeaching(row),
   attendance:[{studentId,status:"present",note:"Synthetic private attendance notes",expectedUpdatedAt:null}],...reviewedKey()});
 }
 const before=await f.occurrence(first.id);
 expect(before).toMatchObject({serviceOn:taught,versionId:broad.version.id,amountMinor:9000});
 const exact=await f.save({...base,sessionId:priority.id,from:later,to:later,components:[f.component("per_session",20000)],...reviewedKey()});
 const options=await f.paired("finance.options","ccp_coaching_finance_options",{workplaceId,studentId:null});
 expect(options.series.map((s:{id:string})=>s.id).sort()).toEqual([rule.id,otherRule.id].sort());
 // A successor segment is not a valid agreement root.
 const invalid={...base,seriesId:tail.id,...reviewedKey()};
 expect((await call("ccp_coaching_save_agreement_version",invalid)).error?.code).toBe("23514");
 // Create terms on the rendered Settings workspace, selecting the durable
 // root rather than the segment. Confirm exact amount and date.
 await page.goto("/settings#compensation");
 const form=page.locator("form").filter({has:page.getByRole("heading",{name:"New agreement",exact:true})});
 await chooseOption(form.getByLabel("Workplace",{exact:true}), workplaceId);
 const roots=form.getByLabel("Recurring series",{exact:true});
 await expect(selectBacking(roots).locator("option")).toHaveCount(3);
 await chooseOption(roots, rule.id);
 await chooseOption(form.getByLabel("Billing account",{exact:true}), billingAccountId);
 await form.getByLabel("Effective from",{exact:true}).fill(taught);
 await form.getByLabel("Effective until (optional)",{exact:true}).fill(later);
 await form.getByLabel("Amount (minor currency units)",{exact:true}).fill("12500");
 const response=page.waitForResponse(r=>r.url().endsWith("/api/coaching/agreement.saveVersion")&&r.request().method()==="POST");
 await form.getByRole("button",{name:"Review and confirm",exact:true}).press("Enter");
 await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
 const accepted=await response;expect(accepted.status(),await accepted.text()).toBe(200);
 const payload=accepted.request().postDataJSON(),receipt=await accepted.json();
 expect(payload).toMatchObject({seriesId:rule.id,from:taught,to:later,confirmed:true});
 expect(await f.run("ccp_coaching_save_agreement_version",payload)).toEqual({...receipt,replayed:true});
 const series=receipt;
 expect(await f.occurrence(first.id)).toEqual(before);
 expect((await f.review(first.id)).snapshot.version_id).toBe(series.version.id);
 expect((await f.review(priority.id)).snapshot.version_id).toBe(exact.version.id);
 const current=await f.occurrence(first.id);
 expect(current).toMatchObject({serviceOn:taught,versionId:series.version.id,amountMinor:12500});
 expect((await f.occurrence(priority.id))).toMatchObject({versionId:exact.version.id,amountMinor:20000});
 expect((await f.occurrence(unrelated.id))).toMatchObject({versionId:broad.version.id,amountMinor:9000});
 const reader=await browser.newContext({baseURL});
 try{
  const readOnly=await delegatedTool(await reader.newPage(),request,"coach:read",isolatedTeacher);
  expect((await readOnly("ccp_coaching_preview_occurrence",f.source(first.id))).data).toEqual(current);
  expect((await readOnly.listTools()).some(t=>t.name==="ccp_finance_obligation_approve")).toBe(false);
 }finally{await reader.close();}
 const wrong={...f.source(unrelated.id),expectedHash:current.previewHash,...reviewedKey()};
 expect((await call("ccp_finance_obligation_approve",wrong)).error?.code).toBe("23514");
 expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:wrong})).status()).toBe(409);
 expect((await f.ledger()).obligations).toEqual([]);
 const approval={...f.source(first.id),expectedHash:current.previewHash,...reviewedKey()};
 const posted=await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations");
 expect(posted.obligation).toMatchObject({session_id:first.id,period_start:taught,period_end:taught,agreement_version_id:series.version.id,amount_cents:12500});
 expect(await f.run("ccp_finance_obligation_approve",approval)).toEqual({...posted,replayed:true});
 expect((await call("ccp_finance_obligation_approve",{...approval,...reviewedKey()})).error?.code).toBe("23514");
 // Overlap and closure are reviewed, append-only version operations.
 const competing={...base,seriesId:otherRule.id,components:[f.component("per_session",7000)],...reviewedKey()};
 const winner=await f.save(competing);
 expect((await call("ccp_coaching_save_agreement_version",{...competing,...reviewedKey()})).error?.code).toBe("23P01");
 const close={agreementId:winner.agreement.id,versionId:winner.version.id,expectedRevision:1,endsOn:day,reason:"Explicitly end unused prospective terms",...reviewedKey()};
 const closed=await f.web("agreement.closeVersion",close);
 expect(await f.run("ccp_coaching_close_agreement_version",close)).toEqual({...closed,replayed:true});
 const next=await f.save({...competing,agreementId:winner.agreement.id,expectedRevision:2,from:taught,components:[f.component("per_session",4500)],...reviewedKey()});
 expect(next.agreement.revision).toBe(3);
 const retired=await f.run("ccp_billing_accounts_create",{displayName:"Retiring payer "+randomUUID(),accountKind:"organization",...reviewedKey()});
 await f.run("ccp_billing_accounts_update",{billingAccountId:retired.id,status:"archived",expectedRevision:retired.revision,...reviewedKey()});
 expect((await call("ccp_coaching_save_agreement_version",{...competing,billingAccountId:retired.id,from:later,to:later,...reviewedKey()})).error?.code).toBe("42501");
 const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(1);
 expect(ledger.receivedPayments).toEqual([]);expect(ledger.allocations).toEqual([]);
});
