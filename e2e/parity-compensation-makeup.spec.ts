import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {createNativeLesson,reviewedPlannedTeaching} from "./helpers/native-lesson";

test("PARITY: canceled and unattended lessons do not post native earnings; a taught make-up earns once without implying payment",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=financeClient(page,call);
 const workplaceId=await f.venue("ILS"),studentId=await f.learner(workplaceId),billingAccountId=await f.payer();
 const sourceDay="2051-04-08",makeupDay="2051-04-09",absentDay="2051-04-10";
 const terms=await f.save(f.coachTerms(workplaceId,billingAccountId,"2051-04-01",[f.component("hourly",12000,{hourlyBasis:"instructor_actual"})],
  {currency:"ILS",to:"2051-04-30",makeup:true,instructorPolicy:{worked:true,availability:false}}));
 const lesson=(date:string,title:string)=>createNativeLesson(call,{workplaceId,studentId,title,startsAt:date+"T14:00:00Z",durationMinutes:90});
 const original=await lesson(sourceDay,"Teacher-canceled original lesson");
 const sourceSessionId=original.id;
 const cancellation={sessionId:sourceSessionId,expectedUpdatedAt:original.updated_at,
  changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Teacher absence, no work performed"},
  attendance:[{studentId,status:"teacher_cancelled",note:"Teacher absence",cancelReason:"Teacher sick",noticeAt:null,expectedUpdatedAt:null}],...reviewedKey()};
 const cancelled=await f.run("ccp_sessions_cancel",cancellation);
 const web=await page.request.get("/api/coaching/calendar/makeup-credits");expect(web.status(),await web.text()).toBe(200);
 const credits=await web.json();expect(await f.run("ccp_canonical_makeup_credits_list",{})).toEqual(credits);
 expect(credits.credits).toHaveLength(1);
 const credit=credits.credits[0];
 expect(credit).toMatchObject({sourceSessionId,studentId,status:"teacher_cancelled",sourceRevision:cancelled.session.updated_at});
 const scope={workplaceId,billingAccountId,from:sourceDay,to:absentDay,currency:"ILS"};
 const check=async(count:number,amount:number)=>{
  const report=await f.paired("finance.read","ccp_coaching_obligation_read",scope);
  expect(report.categories[0]).toMatchObject({kind:"coach_earning",obligationCount:count,grossPostedMinor:amount,outstandingMinor:amount,netAllocatedMinor:0});
  const ledger=await f.ledger();expect(ledger.obligations).toHaveLength(count);
  expect(ledger.receivedPayments).toEqual([]);expect(ledger.allocations).toEqual([]);return ledger;
 };
 const zero=async(sessionId:string)=>{
  const preview=await f.occurrence(sessionId);
  expect(preview).toMatchObject({versionId:terms.version.id,billable:false,amountMinor:0});
  const approval={...f.source(sessionId),expectedHash:preview.previewHash,...reviewedKey()};
  const posted=await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations");
  expect(posted.obligation).toBeNull();
  expect(await f.run("ccp_finance_obligation_approve",approval)).toEqual({...posted,replayed:true});
 };
 await zero(sourceSessionId);await check(0,0);
 const create={sourceSessionId,studentId,expectedSourceRevision:credit.sourceRevision,expectedAttendanceRevision:credit.attendanceRevision,
  startsAt:makeupDay+"T10:00:00Z",location:null,durationResolution:"specified",durationMinutes:90,...reviewedKey()};
 const makeup=await f.web("makeup.create",create);
 expect(await f.run("ccp_coaching_create_makeup",create)).toEqual({...makeup,replayed:true});
 expect(makeup.session).toMatchObject({makeup_for_session_id:sourceSessionId,makeup_for_student_id:studentId});
 const makeupId=makeup.session.id;
 expect((await call("ccp_coaching_preview_occurrence",f.source(makeupId))).error?.code).toBe("23514");
 expect((await f.run("ccp_canonical_makeup_credits_list",{})).credits).toEqual([]);
 expect((await call("ccp_coaching_create_makeup",{...create,...reviewedKey()})).error?.code).toBe("23514");
 const absent=await lesson(absentDay,"No-show, no instructor work");
 await f.run("ccp_sessions_complete",{sessionId:absent.id,expectedUpdatedAt:absent.updated_at,
  observations:{instructorOutcome:"not_performed",instructorOutcomeNote:"No teaching or availability"},attendance:[{studentId,status:"absent",note:"Synthetic no-show",expectedUpdatedAt:null}],...reviewedKey()});
 await zero(absent.id);await check(0,0);
 await f.run("ccp_sessions_complete",{sessionId:makeupId,expectedUpdatedAt:makeup.session.updated_at,
  observations:reviewedPlannedTeaching(makeup.session),attendance:[{studentId,status:"present",note:"Synthetic observed teaching",expectedUpdatedAt:null}],...reviewedKey()});
 await check(0,0);
 const preview=await f.occurrence(makeupId);
 expect(preview).toMatchObject({amountMinor:18000,actualMinutes:90,billable:true,instructorOutcome:"worked"});
 const approval={...f.source(makeupId),expectedHash:preview.previewHash,...reviewedKey()};
 const posted=await f.run("ccp_finance_obligation_approve",approval);
 expect(posted.obligation).toMatchObject({session_id:makeupId,kind:"coach_earning",billing_account_id:billingAccountId,amount_cents:18000});
 expect(await f.web("occurrence.post",approval,201,"/api/finance-ledger/obligations")).toEqual({...posted,replayed:true});
 expect((await call("ccp_finance_obligation_approve",{...approval,...reviewedKey()})).error?.code).toBe("23514");
 expect((await check(1,18000)).obligations[0].id).toBe(posted.obligation.id);
 // A learner's absence alone cannot rule out instructor earnings.
 const worked=await f.lesson({workplaceId,studentId,startsAt:absentDay+"T17:00:00Z",durationMinutes:90},[studentId],false);
 const details=await f.run("ccp_sessions_details",{sessionId:worked});
 await f.run("ccp_sessions_complete",{sessionId:worked,expectedUpdatedAt:details.updated_at,observations:reviewedPlannedTeaching(details),
  attendance:[{studentId,status:"absent",note:"Instructor explicitly worked",expectedUpdatedAt:null}],...reviewedKey()});
 expect(await f.occurrence(worked)).toMatchObject({amountMinor:18000,billable:true,instructorOutcome:"worked"});
 await check(1,18000);
});
