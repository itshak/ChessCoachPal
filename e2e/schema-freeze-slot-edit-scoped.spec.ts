import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {recurrenceReviewFixture,dateOffset} from "./helpers/native-recurrence-review";
import {splitNativeSeries,materializeNativeSeries,readNativeRule} from "./helpers/native-series";
import {createNativeLesson,reviewedPlannedTeaching} from "./helpers/native-lesson";
import {reviewedKey} from "./helpers/native-invoice";

for(const action of ["this_and_future","entire_series"] as const){
 test(action+" edits linked segments atomically and preserves history and gaps",async({page,request,isolatedTeacher})=>{
  test.setTimeout(120_000);
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email);
  const today=new Date().toISOString().slice(0,10),d=(n:number)=>dateOffset(today,n);
  // Both segments are future; the entire scope begins tomorrow.
  const initial=await x.create(d(7),d(49),"08:00");
  const later=await splitNativeSeries(call,initial,d(35),"10:00");
  const root=await readNativeRule(x.admin,x.teacherId,initial.id);
  const first=await materializeNativeSeries(call,root,d(7));
  const frozen=await materializeNativeSeries(call,root,d(21));
  await x.f.run("ccp_sessions_complete",{sessionId:frozen.id,expectedUpdatedAt:frozen.updated_at,observations:reviewedPlannedTeaching(frozen),attendance:[{studentId:x.studentId,status:"present",note:"Frozen synthetic group evidence",expectedUpdatedAt:null}],...reviewedKey()});
  await x.f.run("ccp_coaching_change_occurrence",{seriesId:initial.id,on:d(42),expectedUpdatedAt:later.updated_at,action:"cancel",newStart:null,location:null,durationResolution:"inherit",durationMinutes:null,reason:"Reviewed cancelled future date",...reviewedKey()});
  const input={slotId:action==="entire_series"?later.id:root.id,scope:action,originalCutoff:action==="entire_series"?null:d(14),
   successorId:action==="entire_series"?null:randomUUID(),reviewThrough:d(49),expectedUpdatedAt:action==="entire_series"?later.updated_at:root.updated_at,changes:{startTime:"11:15"}};
  const before=await x.state(),review=await x.preview(input);
  expect(review).toMatchObject({scope:action,affectedSegments:2,replaceableDrafts:0,preservedHistory:action==="entire_series"?2:1,writesPerformed:false});
  expect(review.occurrences.map((o:{on:string})=>o.on)).toEqual([14,28,35,49].map(d));
  expect(await x.state()).toEqual(before);
  await x.deny({...input,reviewThrough:d(28)},"RECURRENCE_SCOPE_REVIEW_RANGE_INCOMPLETE",400);
  const approval=x.approve(input,review);
  // Changing already materialized evidence invalidates the review,
  // regardless of which rule was used as its anchor.
  const lesson=await x.f.run("ccp_sessions_details",{sessionId:frozen.id});
  await x.f.run("ccp_sessions_edit",{sessionId:frozen.id,expectedUpdatedAt:lesson.updated_at,changes:{lessonNote:"Protected corrected historical note"},attendance:[],...reviewedKey()});
  const changed=await x.state();
  await x.deny(approval,"RECURRENCE_SCOPE_REVIEW_CONFLICT",409,true);
  expect(await x.state()).toEqual(changed);
  const fresh=await x.preview(input);
  const blocker=await createNativeLesson(call,{workplaceId:x.workplaceId,studentId:x.studentId,startsAt:d(49)+"T11:15:00Z",title:"Competing booking",durationMinutes:45});
  const blocked=await x.state();
  await x.deny(x.approve(input,fresh),"SESSION_CONFLICT",409,true);
  expect(await x.state()).toEqual(blocked);
  await x.f.run("ccp_sessions_reschedule",{sessionId:blocker.id,expectedUpdatedAt:blocker.updated_at,newStart:d(49)+"T15:00:00Z",reviewedLocalStart:d(49)+"T15:00:00",reviewedOffsetMinutes:0,location:null,durationResolution:"specified",durationMinutes:45,reason:"Reviewed move of competing booking",...reviewedKey()});
  const acceptedReview=await x.preview(input),confirmed=x.approve(input,acceptedReview),prior=await x.state();
  const result=await x.commit(confirmed);
  expect(result).toMatchObject({removedFutureDrafts:0,affectedSegments:2,planned:4});
  expect(await x.rows("teaching_sessions")).toEqual(prior[1]);expect(await x.rows("slot_occurrence_exceptions")).toEqual(prior[2]);
  const rules=await x.rows("lesson_slots");
  expect(rules.find(r=>r.id===later.id)).toMatchObject({series_id:root.id,start_time:"11:15:00"});
  expect(rules.find(r=>r.id===(input.successorId??root.id))).toMatchObject({series_id:root.id,start_time:"11:15:00"});
  expect((await x.rows("teaching_sessions")).map(r=>r.id)).toEqual(expect.arrayContaining([first.id,frozen.id,blocker.id]));
  expect(await x.commit(confirmed)).toEqual({...result,replayed:true});
  await x.deny({...confirmed,changes:{durationMinutes:60}},"RECURRENCE_SCOPE_REPLAY_CONFLICT",409,true);
 });
}
test("scoped edit refuses nonexistent and ambiguous local starts",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email,"Europe/Berlin");
 const year=new Date().getUTCFullYear()+1;
 for(const month of [3,10]){
  const sunday=new Date(Date.UTC(year,month,0));sunday.setUTCDate(sunday.getUTCDate()-sunday.getUTCDay());
  const day=sunday.toISOString().slice(0,10),rule=await x.create(day,day,"10:30");
  const before=await x.state();
  await x.deny({slotId:rule.id,scope:"this_and_future",originalCutoff:day,successorId:null,reviewThrough:day,expectedUpdatedAt:rule.updated_at,changes:{startTime:"02:30"}},"RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME",409);
  expect(await x.state()).toEqual(before);
 }
});
function scheduleClock(){
 const now=Date.now();
 const offset=[0,-8,8].find(h=>{const hour=new Date(now+h*3600000).getUTCHours();return hour>=8&&hour<16;})!;
 const zone=offset===0?"UTC":offset>0?`Etc/GMT-${offset}`:`Etc/GMT+${-offset}`;
 const local=(ms:number)=>new Date(Date.now()+offset*3600000+ms).toISOString();
 return {zone,today:local(0).slice(0,10),time:(ms:number)=>local(ms).slice(11,19)};
}
for(const action of ["this_and_future","entire_series"] as const){
 test(action+" includes a still-future occurrence today without accepting a proposed past start",async({page,request,isolatedTeacher})=>{
  const {zone,today,time}=scheduleClock();
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email,zone);
  const end=dateOffset(today,7),rule=await x.create(today,end,time(3600000));
  const input={slotId:rule.id,scope:action,originalCutoff:action==="entire_series"?null:today,successorId:null,reviewThrough:end,expectedUpdatedAt:rule.updated_at,changes:{startTime:time(7200000)}};
  const before=await x.state();
  await x.deny({...input,changes:{startTime:time(-3600000)}},"RECURRENCE_SCOPE_PROPOSED_START_PASSED",409);
  const review=await x.preview(input);expect(review).toMatchObject({cutoff:today,planned:2,replaceableDrafts:0});
  expect(await x.state()).toEqual(before);
  const lesson=await materializeNativeSeries(call,rule,today),after=await x.state();
  await x.deny(x.approve(input,review),"RECURRENCE_SCOPE_REVIEW_CONFLICT",409,true);
  const fresh=await x.preview(input);expect(fresh).toMatchObject({cutoff:today,preservedHistory:1,planned:1});
  const receipt=await x.commit(x.approve(input,fresh));expect(receipt.removedFutureDrafts).toBe(0);
  expect(await x.rows("teaching_sessions")).toEqual(after[1]);
  expect((await x.rows("teaching_sessions"))[0].id).toBe(lesson.id);
 });
}
test("same-day review expires at the original start and renewed entire-series edit leaves today untouched",async({page,request,isolatedTeacher})=>{
 const {zone,today,time}=scheduleClock();
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email,zone);
 const end=dateOffset(today,7),localStart=time(25000),rule=await x.create(today,end,localStart);
 const original=await materializeNativeSeries(call,rule,today);
 const args={slotId:rule.id,scope:"entire_series",originalCutoff:null,successorId:null,reviewThrough:end,expectedUpdatedAt:rule.updated_at,changes:{startTime:time(3600000)}};
 const review=await x.preview(args);
 expect(review.cutoff).toBe(today);
 const oldStart=Date.parse(original.starts_at);
 await new Promise(resolve=>setTimeout(resolve,Math.max(0,oldStart+500-Date.now())));
 // The scope now begins tomorrow and requires an explicit successor ID.
 // A stale review must fail without changing the preserved lesson.
 const before=await x.state();
 await x.deny(x.approve(args,review),"RECURRENCE_SCOPE_TAIL_ID_REQUIRED",400,true);
 expect(await x.state()).toEqual(before);
 const next={...args,successorId:randomUUID()},fresh=await x.preview(next);
 expect(fresh.cutoff).toBe(dateOffset(today,1));expect(fresh.reviewDigest).not.toBe(review.reviewDigest);
 await x.commit(x.approve(next,fresh));expect(await x.rows("teaching_sessions")).toEqual(before[1]);
});
