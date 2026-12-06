import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {recurrenceReviewFixture,dateOffset} from "./helpers/native-recurrence-review";
import {splitNativeSeries,materializeNativeSeries,readNativeRule} from "./helpers/native-series";
import {reviewedPlannedTeaching,createNativeLesson} from "./helpers/native-lesson";
import {reviewedKey} from "./helpers/native-invoice";
type Args=Parameters<typeof recurrenceReviewFixture>;
async function weekdayFixture(page:Args[0],call:Args[1],email:string){
 const x=await recurrenceReviewFixture(page,call,email);
 const today=new Date().toISOString().slice(0,10),d=(n:number)=>dateOffset(today,n);
 const first=await x.create(d(10),d(66),"09:00"),later=await splitNativeSeries(call,first,d(45),"10:00");
 const root=await readNativeRule(x.admin,x.teacherId,first.id);
 const prior=await materializeNativeSeries(call,root,d(10));
 await x.f.run("ccp_sessions_complete",{sessionId:prior.id,expectedUpdatedAt:prior.updated_at,observations:reviewedPlannedTeaching(prior),
  attendance:[{studentId:x.studentId,status:"present",note:"Protected prior teaching",expectedUpdatedAt:null}],...reviewedKey()});
 const weekday=(root.day_of_week+2)%7;
 const args={slotId:root.id,scope:"this_and_future",originalCutoff:d(17),successorId:randomUUID(),reviewThrough:d(66),expectedUpdatedAt:root.updated_at,changes:{dayOfWeek:weekday}};
 return {...x,d,root,later,prior,args,weekday};
}
test("reviewed prospective weekday change reports explicit old/new dates and replaces only pristine suffix drafts",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await weekdayFixture(page,call,isolatedTeacher.email);
 const before=await x.state();
 await x.deny({...x.args,reviewThrough:x.d(60)},"RECURRENCE_SCOPE_WEEKDAY_COMPLETE_FINITE_RANGE_REQUIRED",400);
 const initial=await x.preview(x.args);
 // With the successor, even a pristine materialized draft is preserved;
 // this positive scenario changes only unmaterialized original dates.
 expect(initial).toMatchObject({replaceableDrafts:0,affectedSegments:2,weekdayDateChanges:[
  {sourceSlotId:x.root.id,targetSlotId:x.args.successorId,oldOriginalDates:[17,24,31,38].map(x.d),newOriginalDates:[19,26,33,40].map(x.d)},
  {sourceSlotId:x.later.id,targetSlotId:x.later.id,oldOriginalDates:[45,52,59,66].map(x.d),newOriginalDates:[47,54,61].map(x.d)},
 ]});
 expect(await x.state()).toEqual(before);
 const blocker=await createNativeLesson(call,{workplaceId:x.workplaceId,studentId:x.studentId,startsAt:x.d(47)+"T10:00:00Z",title:"Competing weekday booking",durationMinutes:45});
 const blocked=await x.state();
 await x.deny(x.approve(x.args,initial),"SESSION_CONFLICT",409,true);
 expect(await x.state()).toEqual(blocked);
 await x.f.run("ccp_sessions_reschedule",{sessionId:blocker.id,expectedUpdatedAt:blocker.updated_at,newStart:x.d(47)+"T15:00:00Z",reviewedLocalStart:x.d(47)+"T15:00:00",reviewedOffsetMinutes:0,location:null,durationResolution:"specified",durationMinutes:45,reason:"Move competing synthetic lesson",...reviewedKey()});
 const next=await x.preview(x.args),approval=x.approve(x.args,next),prior=await x.state();
 const saved=await x.commit(approval);
 expect(saved).toMatchObject({removedFutureDrafts:0,planned:7,preservedHistory:0});
 expect(await x.rows("teaching_sessions")).toEqual(prior[1]);expect(await x.rows("slot_occurrence_exceptions")).toEqual(prior[2]);
 const rules=await x.rows("lesson_slots");
 expect(rules.find(r=>r.id===x.root.id)).toMatchObject({day_of_week:x.root.day_of_week,end_date:x.d(16)});
 expect(rules.find(r=>r.id===x.args.successorId)).toMatchObject({series_id:x.root.id,day_of_week:x.weekday,start_date:x.d(17),end_date:x.d(44)});
 expect(rules.find(r=>r.id===x.later.id)).toMatchObject({series_id:x.root.id,day_of_week:x.weekday,start_date:x.d(45),end_date:x.d(66),start_time:"10:00:00"});
 const projected=await x.f.paired("calendar.preview","ccp_coaching_preview_calendar",{workplaceId:x.workplaceId,studentId:x.studentId,from:x.d(17),to:x.d(66)});
 expect(projected.occurrences.map((o:{on:string})=>o.on)).toEqual([19,26,33,40,47,54,61].map(x.d));
 expect(await x.commit(approval)).toEqual({...saved,replayed:true});
 await x.deny({...approval,changes:{dayOfWeek:(x.weekday+1)%7}},"RECURRENCE_SCOPE_REPLAY_CONFLICT",409,true);
});
for(const evidence of ["approved exception","evidenced draft","noncanonical frozen roster"] as const){
 test("weekday rewrite refuses "+evidence+" on the original date without writes",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await weekdayFixture(page,call,isolatedTeacher.email);
  const initial=await x.preview(x.args);
  if(evidence==="approved exception"){
   await x.f.run("ccp_coaching_change_occurrence",{seriesId:x.root.id,on:x.d(52),expectedUpdatedAt:x.later.updated_at,action:"cancel",newStart:null,location:null,durationResolution:"inherit",durationMinutes:null,reason:"Explicit original date cancellation",...reviewedKey()});
  }else{
   const lesson=await materializeNativeSeries(call,x.later,x.d(52));
   if(evidence==="evidenced draft"){
    await x.f.run("ccp_sessions_edit",{sessionId:lesson.id,expectedUpdatedAt:lesson.updated_at,changes:{lessonNote:"Protected reviewed draft note"},attendance:[],...reviewedKey()});
   }else{
    const second=await x.f.learner(x.workplaceId);
    // Unreviewed participant writes are denied, and even the original
    // canonical materialized roster is enough to block a weekday rewrite.
    expect((await x.admin.from("session_participants").insert({teacher_id:x.teacherId,session_id:lesson.id,student_id:second})).error?.code).toBe("42501");
   }
  }
  const before=await x.state();
  await x.deny(x.approve(x.args,initial),"RECURRENCE_SCOPE_WEEKDAY_ORIGINAL_EVIDENCE",409,true);
  await x.deny(x.args,"RECURRENCE_SCOPE_WEEKDAY_ORIGINAL_EVIDENCE",409);
  expect(await x.state()).toEqual(before);
 });
}
test("weekday changes reject invalid target local times before writing any rule",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await recurrenceReviewFixture(page,call,isolatedTeacher.email,"Europe/Berlin");
 const year=new Date().getUTCFullYear()+1;
 for(const month of [3,10]){
  const sunday=new Date(Date.UTC(year,month,0));sunday.setUTCDate(sunday.getUTCDate()-sunday.getUTCDay());
  const target=sunday.toISOString().slice(0,10),original=dateOffset(target,-1);
  const slot=await x.create(original,target,"02:30"),before=await x.state();
  await x.deny({slotId:slot.id,scope:"this_and_future",originalCutoff:original,successorId:null,reviewThrough:target,expectedUpdatedAt:slot.updated_at,changes:{dayOfWeek:0}},"RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME",409);
  expect(await x.state()).toEqual(before);
 }
});
