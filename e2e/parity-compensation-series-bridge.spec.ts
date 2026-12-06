import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {createNativeSeries,materializeNativeSeries} from "./helpers/native-series";
import {reviewedPlannedTeaching} from "./helpers/native-lesson";

test("PARITY: legacy compensation does not reinterpret private recurring terms",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue(),studentId=await f.learner(workplaceId),billingAccountId=await f.payer();
 const day="2059-12-01",end="2059-12-08";
 const base=f.coachTerms(workplaceId,billingAccountId,day,[f.component("per_session",10000)],{to:end});
 const broad=await f.save(base);
 const rule=await createNativeSeries(call,{workplaceId,studentId,weekday:new Date(day+"T00:00:00Z").getUTCDay(),localTime:"10:00",from:day,to:end,durationMinutes:60});
 const target=await materializeNativeSeries(call,rule,day),override=await materializeNativeSeries(call,rule,end);
 const extra=await f.lesson({workplaceId,studentId,startsAt:day+"T14:00:00Z",durationMinutes:60},[studentId]);
 const complete=async(s:typeof target)=>f.run("ccp_sessions_complete",{sessionId:s.id,expectedUpdatedAt:s.updated_at,
  observations:reviewedPlannedTeaching(s),attendance:[{studentId,status:"present",note:"Synthetic teaching",expectedUpdatedAt:null}],...reviewedKey()});
 await complete(target);await complete(override);
 const baseline=await f.occurrence(target.id);
 expect(baseline).toMatchObject({versionId:broad.version.id,amountMinor:10000});
 const series=await f.save({...base,seriesId:rule.series_id,components:[f.component("per_session",22000)],...reviewedKey()});
 const exact=await f.save({...base,sessionId:override.id,from:end,to:end,components:[f.component("per_session",15000)],...reviewedKey()});
 // Retired mutation paths must not become a shortcut to reinterpreting
 // the new immutable version or its historical receipt.
 const oldTools=await call.listTools();
 expect(oldTools.some(t=>t.name==="ccp_compensation_agreements_create")).toBe(false);
 expect((await call("ccp_compensation_agreements_create",{...base,...reviewedKey()})).error?.code).toBe("NOT_FOUND");
 const legacy={agreementId:broad.agreement.id,sessionId:target.id,expectedAmountCents:10000,expectedRevision:1,periodStart:day,periodEnd:day,...reviewedKey()};
 expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:legacy})).status()).toBe(400);
 expect((await call("ccp_finance_obligation_approve",legacy)).error?.code).toBe("VALIDATION_ERROR");
 expect(await f.occurrence(target.id)).toEqual(baseline);
 const scope={workplaceId,agreementId:null,offset:0,limit:30};
 const read=await f.paired("agreement.list","ccp_coaching_list_agreements",scope);
 expect(read.total).toBe(3);
 expect(read.agreements.find((a:{id:string})=>a.id===series.agreement.id)).toMatchObject({seriesId:rule.series_id});
 expect((await f.review(target.id)).snapshot.version_id).toBe(series.version.id);
 expect((await f.review(override.id)).snapshot.version_id).toBe(exact.version.id);
 const selected=await f.occurrence(target.id),priority=await f.occurrence(override.id),unrelated=await f.occurrence(extra);
 expect(selected).toMatchObject({amountMinor:22000,versionId:series.version.id});
 expect(priority).toMatchObject({amountMinor:15000,versionId:exact.version.id});
 expect(unrelated).toMatchObject({amountMinor:10000,versionId:broad.version.id});
 const stale={...f.source(target.id),expectedHash:baseline.previewHash,...reviewedKey()};
 expect((await call("ccp_finance_obligation_approve",stale)).error?.code).toBe("23514");
 expect((await call("ccp_finance_obligation_approve",{...f.source(extra),expectedHash:selected.previewHash,...reviewedKey()})).error?.code).toBe("23514");
 expect((await f.ledger()).obligations).toEqual([]);
 for(const [sessionId,preview,amount] of [[override.id,priority,15000],[extra,unrelated,10000]] as const){
  const approval={...f.source(sessionId),expectedHash:preview.previewHash,...reviewedKey()};
  const posted=await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations");
  expect(posted.obligation).toMatchObject({session_id:sessionId,amount_cents:amount});
  expect(await f.run("ccp_finance_obligation_approve",approval)).toEqual({...posted,replayed:true});
 }
 const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(2);
 expect(ledger.obligations.some((x:{session_id:string})=>x.session_id===target.id)).toBe(false);
 expect(ledger.receivedPayments).toEqual([]);expect(ledger.allocations).toEqual([]);
});
