import {chooseOption} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";

test("PARITY: workplace coach estimates respect a frozen effective group without auto-posting",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"Group precedence "+randomUUID(),timezone:"Asia/Jerusalem",currency:"USD",idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId),groupId=await f.group(workplaceId,[studentId]),otherGroup=await f.group(workplaceId,[studentId]);
 const billingAccountId=await f.payer(),day="2059-12-01",next="2059-12-02";
 const base=await f.save(f.coachTerms(workplaceId,billingAccountId,day,[f.component("per_session",10000)]));
 const group=await f.save(f.coachTerms(workplaceId,billingAccountId,day,[f.component("per_session",20000)],{groupId,to:day}));
 const make=(groupId:string,startsAt:string)=>f.lesson({workplaceId,groupId,startsAt,durationMinutes:60},[studentId]);
 const first=await make(groupId,"2059-11-30T22:15:00Z"),second=await make(otherGroup,"2059-12-01T10:00:00Z"),third=await make(groupId,"2059-12-02T10:00:00Z");
 const a=await f.occurrence(first),b=await f.occurrence(second),c=await f.occurrence(third);
 expect(a).toMatchObject({versionId:group.version.id,amountMinor:20000,serviceOn:day});
 expect(b).toMatchObject({versionId:base.version.id,amountMinor:10000,serviceOn:day});
 expect(c).toMatchObject({versionId:base.version.id,amountMinor:10000,serviceOn:next});
 expect((await f.ledger()).obligations).toEqual([]);
 const wrong={...f.source(first),expectedHash:b.previewHash,...reviewedKey()};
 expect((await page.request.post("/api/finance-ledger/obligations",{headers:f.headers,data:wrong})).status()).toBe(409);
 expect((await call("ccp_finance_obligation_approve",wrong)).error?.code).toBe("23514");
 // The browser calculates from the exact frozen group terms, not a
 // selectable unrelated workplace agreement or a caller-entered amount.
 await page.goto("/billing#ledger");
 const panel=page.getByRole("region",{name:"Native finance ledger"});
 await chooseOption(panel.getByLabel("Completed or cancelled lesson"), first);
 await panel.getByRole("button",{name:"Calculate and review",exact:true}).press("Enter");
 await expect(panel.getByRole("region",{name:"Exact reviewed calculation"})).toContainText("200.00");
 expect((await f.ledger()).obligations).toEqual([]);
 const approved={...f.source(first),expectedHash:a.previewHash,...reviewedKey()};
 const posted=await f.run("ccp_finance_obligation_approve",approved);
 expect(posted.obligation).toMatchObject({session_id:first,amount_cents:20000,agreement_version_id:group.version.id});
 expect(await f.web("occurrence.post",approved,201,"/api/finance-ledger/obligations")).toEqual({...posted,replayed:true});
 const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(1);expect(ledger.receivedPayments).toEqual([]);
});
