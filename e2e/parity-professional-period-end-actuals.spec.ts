import {chooseOption} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";

test("PARITY:PARITY-professional-period-end-actuals separates approved earnings, periodic compensation and participant charges",async({page,request,browser,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue("ILS"),otherWorkplace=await f.venue("ILS"),usdVenue=await f.venue("USD");
 const billingAccountId=await f.payer(),guardian=await f.payer(),studentId=await f.learner(workplaceId);
 for(const venue of [otherWorkplace,usdVenue])await f.run("ccp_workplaces_enroll",{workplaceId:venue,studentId,idempotencyKey:randomUUID()});
 const from="2048-02-01",to="2048-02-29";
 const hour=f.component("hourly",12000,{hourlyBasis:"instructor_actual"});
 const terms=await f.save(f.coachTerms(workplaceId,billingAccountId,from,[
  f.component("fixed_period",60000,{role:"base",periodCadence:"calendar_month"}),
  {...hour,role:"extra",eligibility:"teacher_selected"}
 ],{currency:"ILS",to}));
 await f.run("ccp_student_billing_assignments_create",{studentId,workplaceId,billingAccountId:guardian,effectiveFrom:from,...reviewedKey()});
 await f.save(f.coachTerms(workplaceId,guardian,from,[f.component("per_session",8000)],{studentId,role:"participant_charge",payerMode:"assignment",billingAccountId:null,model:"per_lesson",currency:"ILS",to}));
 const lesson=(venue:string,day:string,time:string)=>f.lesson({workplaceId:venue,studentId,startsAt:day+"T"+time+":00Z",durationMinutes:90},[studentId]);
 const post=async(sessionId:string,amount:number,learner:string|null=null,selectedExtras:string[]=[])=>{
  const source={...f.source(sessionId,learner),selectedExtras};
  const preview=await f.paired("occurrence.preview","ccp_coaching_preview_occurrence",source);
  expect(preview.amountMinor).toBe(amount);
  const approval={...source,expectedHash:preview.previewHash,...reviewedKey()};
  const result=await f.run("ccp_finance_obligation_approve",approval);
  expect(await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations")).toEqual({...result,replayed:true});
  return result.obligation;
 };
 const first=await lesson(workplaceId,from,"00:30");
 const extra=terms.components.find((c:{kind:string})=>c.kind==="hourly").id;
 const earning=await post(first,18000,null,[extra]);
 await post(first,8000,studentId);
 const period={versionId:terms.version.id,studentId:null,groupId:null,periodStart:from,periodEnd:to};
 const periodPreview=await f.paired("period.preview","ccp_coaching_preview_period",period);
 expect(periodPreview.amountMinor).toBe(60000);
 await f.run("ccp_coaching_post_period",{...period,expectedHash:periodPreview.previewHash,...reviewedKey()});
 await f.save(f.coachTerms(workplaceId,billingAccountId,"2048-03-01",[hour],{currency:"ILS",to:"2048-03-01"}));
 await post(await lesson(workplaceId,"2048-03-01","10:00"),18000);
 await f.save(f.coachTerms(usdVenue,billingAccountId,from,[hour],{to}));
 await post(await lesson(usdVenue,to,"10:00"),18000);
 await f.save(f.coachTerms(otherWorkplace,billingAccountId,from,[hour],{currency:"ILS",to}));
 const cross=await post(await lesson(otherWorkplace,to,"14:00"),18000);
 const receivedAt=new Date().toISOString();
 const receipt=(await f.run("ccp_finance_payment_record",{billingAccountId,currency:"ILS",amountMinor:100000,receivedAt,method:"bank_transfer",methodLabel:null,reference:"Synthetic actual receipt",note:"Verified outside payment",...reviewedKey()})).payment;
 const allocate=async(obligationId:string,amountMinor:number)=>(await f.run("ccp_finance_allocation_record",{paymentId:receipt.id,obligationId,amountMinor,...reviewedKey()})).allocation;
 const allocation=await allocate(earning.id,8000);await allocate(cross.id,1000);
 for(const [kind,targetId,amountMinor] of [["allocation_reversal",allocation.id,2000],["obligation_correction",earning.id,1000]] as const)
  await f.run("ccp_finance_reversal_record",{kind,targetId,amountMinor,effectiveAt:receivedAt,reason:"Synthetic reviewed correction",...reviewedKey()});
 const tool="ccp_coaching_obligation_read",scope={workplaceId,from,to,currency:"ILS",billingAccountId:null};
 const before=await f.ledger(),read=(filters:Record<string,unknown>)=>f.paired("finance.read",tool,filters);
 const result=await read(scope);
 expect(result).toMatchObject({...scope,settlementBasis:"current",unallocatedCashIncluded:false,
  totals:{obligationCount:3,grossPostedMinor:86000,correctedPostedMinor:85000,netAllocatedMinor:6000,outstandingMinor:79000}});
 expect(result.categories.slice(0,3)).toEqual([
  {kind:"coach_earning",obligationCount:1,grossPostedMinor:18000,correctionMinor:1000,correctedPostedMinor:17000,netAllocatedMinor:6000,outstandingMinor:11000},
  {kind:"period_compensation",obligationCount:1,grossPostedMinor:60000,correctionMinor:0,correctedPostedMinor:60000,netAllocatedMinor:0,outstandingMinor:60000},
  {kind:"participant_charge",obligationCount:1,grossPostedMinor:8000,correctionMinor:0,correctedPostedMinor:8000,netAllocatedMinor:0,outstandingMinor:8000}
 ]);
 expect((await read({...scope,billingAccountId})).categories[2].obligationCount).toBe(0);
 expect((await read({...scope,workplaceId:otherWorkplace})).categories[0].netAllocatedMinor).toBe(1000);
 expect((await read({...scope,currency:"USD"})).totals.obligationCount).toBe(0);
 expect((await read({...scope,workplaceId:usdVenue,currency:"USD"})).categories[0].grossPostedMinor).toBe(18000);
 expect((await request.post("/api/coaching/finance.read",{headers:f.headers,data:scope})).status()).toBe(401);
 expect((await call(tool,{...scope,billingAccountId:randomUUID()})).error?.code).toBe("42501");
 const readOnly=await browser.newPage({baseURL:new URL(page.url()).origin});
 try{
  const reader=await delegatedTool(readOnly,request,"coach:read",isolatedTeacher);
  expect((await reader.listTools()).some(t=>t.name===tool)).toBe(true);
  expect((await reader(tool,scope)).data).toEqual(result);
 }finally{await readOnly.close();}
 await page.setViewportSize({width:320,height:780});
 await page.goto("/billing#ledger");
 const panel=page.getByRole("region",{name:"Native finance ledger"});
 await chooseOption(panel.getByRole("combobox",{name:"Action",exact:true}), "report");
 await chooseOption(panel.getByLabel("Workplace",{exact:true}), workplaceId);
 await panel.getByLabel("Period start",{exact:true}).fill(from);
 await panel.getByLabel("Period end",{exact:true}).fill(to);
 await panel.getByRole("button",{name:"Read posted balances",exact:true}).press("Enter");
 const report=panel.getByRole("region",{name:"Read posted balances"});
 await expect(report.getByText("Occurrence earnings",{exact:true})).toBeVisible();
 await expect(report.getByText(/110\.00/)).toBeVisible();
 await expect(report.getByText("Period compensation",{exact:true})).toBeVisible();
 await expect(report.getByText("Participant charges",{exact:true})).toBeVisible();
 expect(await f.ledger()).toEqual(before);
});
