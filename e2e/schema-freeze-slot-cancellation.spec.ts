import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {reviewedKey} from "./helpers/native-invoice";
import {createNativeSeries,materializeNativeSeries,splitNativeSeries} from "./helpers/native-series";
import {createNativeLesson} from "./helpers/native-lesson";

const original="2060-01-08",neighbor="2060-01-15",last="2060-01-22",revised="2060-01-09";
const cancellationPath="/api/coaching/calendar/slots/occurrence-cancellation";
const movePath="/api/coaching/calendar/slots/occurrence-move";
type Call=Awaited<ReturnType<typeof delegatedTool>>;
async function fixture(page:Page,call:Call,email:string,timezone="Asia/Jerusalem"){
 const f=financeClient(page,call);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"Synthetic recurrence "+randomUUID(),timezone,currency:"USD",idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId);
 const rule=await createNativeSeries(call,{workplaceId,studentId,weekday:new Date(original+"T00:00:00Z").getUTCDay(),localTime:"00:30",from:original,to:last,durationMinutes:45});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",email).single();
 expect(owner.error).toBeNull();const teacherId=owner.data!.id;
 const rows=async(table:string)=>{
  const r=await admin.from(table).select("*").eq("teacher_id",teacherId).order(table==="agent_tool_receipts"?"idempotency_key":"id");
  expect(r.error,table).toBeNull();return r.data!;
 };
 const state=async()=>Promise.all(["lesson_slots","teaching_sessions","slot_occurrence_exceptions","agent_tool_receipts"].map(rows));
 const calendar=()=>f.paired("calendar.preview","ccp_coaching_preview_calendar",{workplaceId,studentId,from:original,to:last});
 const read=(action:"cancel"|"restore",on:string=original,slot=rule)=>action==="cancel"?
  {action,slotId:slot.id,originalOccurrenceOn:on,expectedUpdatedAt:slot.updated_at,reason:"Explicitly reviewed original date cancellation"}:
  {action,slotId:slot.id,originalOccurrenceOn:on};
 const preview=async(input:Record<string,unknown>)=>{
  const r=await page.request.post(cancellationPath,{headers:f.headers,data:input});
  expect(r.status(),await r.text()).toBe(200);
  const result=await r.json();expect(await f.run("ccp_recurring_occurrence_cancellation_preview",input)).toEqual(result);
  return result;
 };
 const commit=async(input:Record<string,unknown>)=>{
  const r=await page.request.put(cancellationPath,{headers:f.headers,data:input});
  expect(r.status(),await r.text()).toBe(200);
  const result=await r.json();expect(await f.run("ccp_recurring_occurrence_cancellation_commit",input)).toEqual({...result,replayed:true});
  return result;
 };
 return {f,rule,workplaceId,studentId,admin,teacherId,rows,state,calendar,read,preview,commit};
}
test("owner-approved unmaterialized cancellation is exact and regenerates without a lesson",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email);
 const input=x.read("cancel"),before=await x.state();
 expect((await x.calendar()).occurrences.map((o:{on:string})=>o.on)).toEqual([original,neighbor,last]);
 const review=await x.preview(input);
 expect(review).toMatchObject({originalOccurrenceOn:original,requiresExplicitApproval:true,writesPerformed:false});
 expect(await x.state()).toEqual(before);
 const approval={...input,...reviewedKey()};
 for(const invalid of [{...approval,confirmed:false},{...approval,originalOccurrenceOn:revised},{...approval,expectedUpdatedAt:"2020-01-01T00:00:00Z"}]){
  const denied=await page.request.put(cancellationPath,{headers:x.f.headers,data:invalid});
  expect([400,409]).toContain(denied.status());
  expect((await call("ccp_recurring_occurrence_cancellation_commit",invalid)).error).toBeDefined();
 }
 expect(await x.state()).toEqual(before);
 const [web,mcp]=await Promise.all([page.request.put(cancellationPath,{headers:x.f.headers,data:approval}),call("ccp_recurring_occurrence_cancellation_commit",approval)]);
 expect(web.status(),await web.text()).toBe(200);expect(mcp.error).toBeUndefined();
 const result=await web.json();expect([result.replayed,mcp.data.replayed].sort()).toEqual([false,true]);
 expect(mcp.data).toEqual({...result,replayed:!result.replayed});
 expect(result).toMatchObject({slotId:x.rule.id,originalOccurrenceOn:original,idempotencyKey:approval.idempotencyKey});
 const history=await x.rows("slot_occurrence_exceptions");
 expect(history).toMatchObject([{id:result.exceptionId,series_id:x.rule.id,original_occurrence_on:original,approved_by:x.teacherId,action:"cancel",session_id:null,request_id:approval.idempotencyKey,revision:1}]);
 expect((await x.calendar()).occurrences.map((o:{on:string})=>o.on)).toEqual([neighbor,last]);
 expect(await x.rows("teaching_sessions")).toEqual([]);
 expect((await call("ccp_coaching_materialize_occurrence",{seriesId:x.rule.id,on:original,expectedSlotRevision:x.rule.updated_at,idempotencyKey:randomUUID()})).error?.code).toBe("23514");
 expect((await call("ccp_recurring_occurrence_cancellation_commit",{...approval,reason:"Changed reviewed reason"})).error?.code).toBe("SLOT_CANCELLATION_REPLAY_CONFLICT");
 expect((await call("ccp_recurring_occurrence_cancellation_commit",{...approval,...reviewedKey()})).error?.code).toBe("SLOT_OCCURRENCE_ALREADY_HAS_EXCEPTION");
 const session=await materializeNativeSeries(call,x.rule,neighbor);
 expect(session).toMatchObject({slot_occurrence_date:neighbor,source_series_id:x.rule.id,duration_minutes:45});
 expect((await call("ccp_recurring_occurrence_cancellation_commit",{...approval,originalOccurrenceOn:neighbor,...reviewedKey()})).error).toBeDefined();
 expect((await x.admin.from("slot_occurrence_exceptions").update({reason:"Forbidden mutation"}).eq("id",result.exceptionId)).error?.code).toBe("42501");
 expect((await x.admin.from("lesson_slots").delete().eq("id",x.rule.id)).error?.code).toBe("42501");
 expect(await x.rows("slot_occurrence_exceptions")).toEqual(history);
 expect(await x.commit(approval)).toEqual({...result,replayed:true});
});
test("owner-approved cancellation revocation preserves its original audit and never creates a lesson",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email);
 const approval={...x.read("cancel"),...reviewedKey()},cancelled=await x.commit(approval);
 const prior=(await x.rows("slot_occurrence_exceptions"))[0];
 const before=await x.state();
 const review=await x.preview(x.read("restore"));
 expect(review).toMatchObject({exceptionId:cancelled.exceptionId,expectedRevision:"1",writesPerformed:false});
 expect(await x.state()).toEqual(before);
 const restore={action:"restore",exceptionId:review.exceptionId,expectedRevision:review.expectedRevision,...reviewedKey()};
 expect((await call("ccp_recurring_occurrence_cancellation_commit",{...restore,expectedRevision:"2"})).error?.code).toBe("SLOT_CANCELLATION_REVISION_CONFLICT");
 const [web,mcp]=await Promise.all([page.request.put(cancellationPath,{headers:x.f.headers,data:restore}),call("ccp_recurring_occurrence_cancellation_commit",restore)]);
 expect(web.status(),await web.text()).toBe(200);expect(mcp.error).toBeUndefined();
 const receipt=await web.json();expect([receipt.replayed,mcp.data.replayed].sort()).toEqual([false,true]);
 expect(mcp.data).toEqual({...receipt,replayed:!receipt.replayed});
 expect(await x.rows("slot_occurrence_exceptions")).toEqual([{...prior,revision:2,revoked_at:receipt.revokedAt,revoked_by:x.teacherId,revocation_request_id:restore.idempotencyKey}]);
 expect(await x.rows("teaching_sessions")).toEqual([]);
 expect((await x.calendar()).occurrences.map((o:{on:string})=>o.on)).toEqual([original,neighbor,last]);
 expect(await x.commit(restore)).toEqual({...receipt,replayed:true});
 expect(await x.commit(approval)).toEqual({...cancelled,replayed:true});
 expect((await call("ccp_recurring_occurrence_cancellation_commit",{...restore,...reviewedKey()})).error?.code).toBe("SLOT_CANCELLATION_REVISION_CONFLICT");
 const lesson=await materializeNativeSeries(call,x.rule,original);
 expect(lesson.slot_occurrence_date).toBe(original);
 expect((await x.rows("teaching_sessions"))).toHaveLength(1);
});
test("revocation fails closed for legacy history and resolves the current series segment",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email);
 const cancelled=await x.commit({...x.read("cancel",neighbor),...reviewedKey()});
 const input={action:"restore",exceptionId:cancelled.exceptionId,expectedRevision:"1",...reviewedKey()};
 // Active approved exceptions prevent a silent rule rewrite; legacy
 // direct insertion is not an available path in the successor.
 expect((await call("ccp_coaching_split_series",{slotId:x.rule.id,cutoff:neighbor,expectedUpdatedAt:x.rule.updated_at,localTime:"01:00",location:null,durationResolution:"specified",durationMinutes:45,retire:false,...reviewedKey()})).error?.code).toBe("23514");
 expect((await x.admin.from("slot_occurrence_exceptions").insert({teacher_id:x.teacherId,series_id:x.rule.id,slot_id:x.rule.id,original_occurrence_on:last,action:"cancel",approved_by:x.teacherId,reason:"Forbidden legacy direct approval",request_id:randomUUID()})).error?.code).toBe("42501");
 // A competing real booking prevents restoration of the canceled date.
 const conflict=await createNativeLesson(call,{workplaceId:x.workplaceId,studentId:x.studentId,startsAt:"2060-01-14T22:30:00Z",title:"Competing booking",durationMinutes:45});
 const prior=await x.state();
 expect((await call("ccp_coaching_revoke_cancelled_occurrence",{exceptionId:cancelled.exceptionId,expectedRevision:1,...reviewedKey()})).error?.code).toBe("23P01");
 const blocked=await page.request.put(cancellationPath,{headers:x.f.headers,data:input});
 expect(blocked.status()).toBe(409);
 expect((await blocked.json()).code).toBe("SESSION_CONFLICT");
 expect((await call("ccp_recurring_occurrence_cancellation_commit",input)).error?.code).toBe("SESSION_CONFLICT");
 expect(await x.state()).toEqual(prior);
 await x.f.run("ccp_sessions_reschedule",{sessionId:conflict.id,expectedUpdatedAt:conflict.updated_at,newStart:"2060-01-15T14:00:00Z",reviewedLocalStart:neighbor+"T16:00:00",reviewedOffsetMinutes:120,location:null,durationResolution:"specified",durationMinutes:45,reason:"Explicitly move the competing booking",...reviewedKey()});
 await x.commit(input);
 const tail=await splitNativeSeries(call,x.rule,neighbor,"01:00");
 const second=await x.commit({...x.read("cancel",neighbor,tail),...reviewedKey()});
 const preview=await x.preview(x.read("restore",neighbor,tail));
 expect(preview).toMatchObject({exceptionId:second.exceptionId,expectedRevision:"1"});
 await x.commit({action:"restore",exceptionId:second.exceptionId,expectedRevision:"1",...reviewedKey()});
 const lesson=await materializeNativeSeries(call,tail,neighbor);
 expect(lesson).toMatchObject({source_series_id:x.rule.id,slot_id:tail.id,slot_occurrence_date:neighbor});
 expect(await x.rows("slot_occurrence_exceptions")).toHaveLength(2);
});
test("reviewed one-date rescheduling moves only an unmaterialized occurrence",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email);
 const move={slotId:x.rule.id,originalOccurrenceOn:original,revisedDate:revised,revisedTime:"00:30",expectedUpdatedAt:x.rule.updated_at,reason:"Reviewed movement of only this original date"};
 const before=await x.state();
 const web=await page.request.post(movePath,{headers:x.f.headers,data:move});
 expect(web.status(),await web.text()).toBe(200);const preview=await web.json();
 expect(await x.f.run("ccp_recurring_occurrence_move_preview",move)).toEqual(preview);
 expect(preview).toMatchObject({originalOccurrenceOn:original,timezone:"Asia/Jerusalem",durationMinutes:45,writesPerformed:false,requiresExplicitApproval:true});
 expect(new Date(preview.originalStartsAt).toISOString()).toBe("2060-01-07T22:30:00.000Z");
 expect(new Date(preview.revisedStartsAt).toISOString()).toBe("2060-01-08T22:30:00.000Z");
 expect(await x.state()).toEqual(before);
 const input={...move,reviewDigest:preview.reviewDigest,...reviewedKey()};
 const stale=await page.request.put(movePath,{headers:x.f.headers,data:{...input,reviewDigest:"0".repeat(64)}});
 expect(stale.status()).toBe(409);
 expect(await x.state()).toEqual(before);
 const saved=await page.request.put(movePath,{headers:x.f.headers,data:input});
 expect(saved.status(),await saved.text()).toBe(200);const receipt=await saved.json();
 expect(await x.f.run("ccp_recurring_occurrence_move_commit",input)).toEqual({...receipt,replayed:true});
 expect(await x.rows("teaching_sessions")).toMatchObject([{id:receipt.sessionId,source_series_id:x.rule.id,slot_occurrence_date:original,status:"scheduled",duration_minutes:45}]);
 expect(await x.rows("slot_occurrence_exceptions")).toMatchObject([{id:receipt.exceptionId,session_id:receipt.sessionId,original_occurrence_on:original,action:"reschedule"}]);
 expect((await x.calendar()).occurrences.map((o:{on:string})=>o.on)).toEqual([neighbor,last]);
 expect((await call("ccp_recurring_occurrence_move_commit",{...input,...reviewedKey()})).error).toBeDefined();
 const materialized=await materializeNativeSeries(call,x.rule,original);expect(materialized.id).toBe(receipt.sessionId);
 expect(await x.rows("teaching_sessions")).toHaveLength(1);
});
test("one-date rescheduling rejects nonexistent and ambiguous local starts",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email,"America/New_York");
 const before=await x.state();
 for(const [revisedDate,revisedTime] of [["2060-03-14","02:30"],["2060-11-07","01:30"]]){
  const move={slotId:x.rule.id,originalOccurrenceOn:original,revisedDate,revisedTime,expectedUpdatedAt:x.rule.updated_at,reason:"Synthetic daylight saving time review"};
  const denied=await page.request.post(movePath,{headers:x.f.headers,data:move});
  expect(denied.status()).toBe(409);
  expect((await call("ccp_recurring_occurrence_move_preview",move)).error?.code).toBe((await denied.json()).code);
 }
 expect(await x.state()).toEqual(before);
});
