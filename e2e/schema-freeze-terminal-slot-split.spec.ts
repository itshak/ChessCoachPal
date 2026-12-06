import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
import {financeClient} from "./helpers/native-finance";
import {createNativeSeries,materializeNativeSeries} from "./helpers/native-series";
import {createNativeLesson,reviewedPlannedTeaching} from "./helpers/native-lesson";
import {reviewedKey} from "./helpers/native-invoice";

const ep="/api/coaching/calendar/slots/scoped";
const previewTool="ccp_recurring_series_edit_preview",commitTool="ccp_recurring_series_edit_commit";
type Call=Awaited<ReturnType<typeof delegatedTool>>;
async function fixture(page:Page,call:Call,email:string,timezone:string){
 const f=financeClient(page,call);
 const workplaceId=(await f.run("ccp_workplaces_create",{name:"Synthetic terminal series "+randomUUID(),timezone,currency:"USD",idempotencyKey:randomUUID()})).entityId;
 const studentId=await f.learner(workplaceId);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const owner=await admin.from("teachers").select("id").eq("email",email).single();
 expect(owner.error).toBeNull();const teacherId=owner.data!.id;
 const rows=async(table:string)=>{
  const r=await admin.from(table).select("*").eq("teacher_id",teacherId).order(table==="agent_tool_receipts"?"idempotency_key":"id");
  expect(r.error,table).toBeNull();return r.data!;
 };
 const state=()=>Promise.all(["lesson_slots","teaching_sessions","slot_occurrence_exceptions","agent_tool_receipts"].map(rows));
 const preview=async(input:Record<string,unknown>)=>{
  const r=await page.request.post(ep,{headers:f.headers,data:input});expect(r.status(),await r.text()).toBe(200);
  const result=await r.json();expect(await f.run(previewTool,input)).toEqual(result);return result;
 };
 return {f,workplaceId,studentId,admin,teacherId,rows,state,preview};
}

test("terminal split preserves original dates, reconciles future drafts and rolls back stale or conflicting reviews",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email,"Asia/Jerusalem");
 const first="2060-01-01",cut="2060-01-08",cancelled="2060-01-15",draft="2060-01-22",end="2060-01-29";
 const root=await createNativeSeries(call,{workplaceId:x.workplaceId,studentId:x.studentId,weekday:new Date(first+"T00:00:00Z").getUTCDay(),localTime:"00:30",from:first,to:end,durationMinutes:45});
 const earlier=await materializeNativeSeries(call,root,first),completed=await materializeNativeSeries(call,root,cut),scheduled=await materializeNativeSeries(call,root,draft);
 const finished=await x.f.run("ccp_sessions_complete",{sessionId:completed.id,expectedUpdatedAt:completed.updated_at,observations:reviewedPlannedTeaching(completed),
  attendance:[{studentId:x.studentId,status:"present",note:"Observed synthetic attendance",expectedUpdatedAt:null}],lessonNote:"Protected initial note",...reviewedKey()});
 await x.f.run("ccp_coaching_change_occurrence",{seriesId:root.id,on:cancelled,expectedUpdatedAt:root.updated_at,action:"cancel",newStart:null,location:null,durationResolution:"inherit",durationMinutes:null,reason:"Reviewed original cancellation",...reviewedKey()});
 const args={slotId:root.id,scope:"this_and_future",originalCutoff:cut,successorId:randomUUID(),changes:{startTime:"02:00"},reviewThrough:end,expectedUpdatedAt:root.updated_at};
 const before=await x.state(),initial=await x.preview(args);
 expect(initial).toMatchObject({seriesId:root.id,anchorId:root.id,successorId:args.successorId,cutoff:cut,planned:1,replaceableDrafts:0,preservedHistory:2,writesPerformed:false,requiresExplicitApproval:true});
 expect(initial.occurrences.map((o:{on:string})=>o.on)).toEqual([end]);
 expect(await x.state()).toEqual(before);
 // Strict request validation and exact review, no unreviewed change.
 expect((await page.request.post(ep,{headers:x.f.headers,data:{...args,changes:{timezone:"UTC"}}})).status()).toBe(400);
 expect((await call(previewTool,{...args,changes:{timezone:"UTC"}})).error?.code).toBe("VALIDATION_ERROR");
 expect((await page.request.put(ep,{headers:x.f.headers,data:{...args,reviewDigest:initial.reviewDigest,...reviewedKey(),confirmed:false}})).status()).toBe(400);
 await x.f.run("ccp_sessions_edit",{sessionId:completed.id,expectedUpdatedAt:finished.session.updated_at,changes:{lessonNote:"Protected corrected note"},attendance:[],...reviewedKey()});
 const stale={...args,reviewDigest:initial.reviewDigest,...reviewedKey()},afterCorrection=await x.state();
 const staleWeb=await page.request.put(ep,{headers:x.f.headers,data:stale});
 expect(staleWeb.status(),await staleWeb.text()).toBe(409);
 expect((await call(commitTool,stale)).error?.code).toBe("RECURRENCE_SCOPE_REVIEW_CONFLICT");
 expect(await x.state()).toEqual(afterCorrection);
 const review=await x.preview(args);expect(review.reviewDigest).not.toBe(initial.reviewDigest);
 const approval={...args,reviewDigest:review.reviewDigest,...reviewedKey()};
 const blocker=await createNativeLesson(call,{workplaceId:x.workplaceId,studentId:x.studentId,title:"Synthetic conflicting lesson",startsAt:"2060-01-29T00:00:00Z",durationMinutes:45});
 const blocked=await x.state();
 const denied=await page.request.put(ep,{headers:x.f.headers,data:approval});
 expect(denied.status(),await denied.text()).toBe(409);expect((await denied.json()).code).toBe("SESSION_CONFLICT");
 expect((await call(commitTool,approval)).error?.code).toBe("SESSION_CONFLICT");
 expect(await x.state()).toEqual(blocked);
 await x.f.run("ccp_sessions_reschedule",{sessionId:blocker.id,expectedUpdatedAt:blocker.updated_at,newStart:end+"T10:00:00Z",reviewedLocalStart:end+"T12:00:00",reviewedOffsetMinutes:120,location:null,durationResolution:"specified",durationMinutes:45,reason:"Move the competing synthetic booking",...reviewedKey()});
 const final=await x.preview(args);
 const confirmed={...approval,reviewDigest:final.reviewDigest};
 const previous=await x.state();
 const [web,mcp]=await Promise.all([page.request.put(ep,{headers:x.f.headers,data:confirmed}),call(commitTool,confirmed)]);
 expect(web.status(),await web.text()).toBe(200);expect(mcp.error).toBeUndefined();
 const receipt=await web.json();expect([receipt.replayed,mcp.data.replayed].sort()).toEqual([false,true]);
 expect(mcp.data).toEqual({...receipt,replayed:!receipt.replayed});
 expect(receipt).toMatchObject({removedFutureDrafts:0,preservedHistory:2,planned:1});
 const written=await x.rows("lesson_slots");
 expect(written).toHaveLength(2);
 expect(written).toEqual(expect.arrayContaining([expect.objectContaining({id:root.id,series_id:root.id,end_date:"2060-01-07"}),expect.objectContaining({id:args.successorId,series_id:root.id,start_date:cut,end_date:end,start_time:"02:00:00"})]));
 // The new rule is intent only: no existing lesson is deleted or
 // silently recreated, and no projected occurrence is materialized.
 expect(await x.rows("teaching_sessions")).toEqual(previous[1]);
 expect(await x.rows("slot_occurrence_exceptions")).toEqual(previous[2]);
 expect((await x.rows("teaching_sessions")).map(r=>r.id)).toEqual(expect.arrayContaining([earlier.id,completed.id,scheduled.id]));
 const replay=await x.f.run(commitTool,confirmed);expect(replay).toEqual({...receipt,replayed:true});
 expect((await call(commitTool,{...confirmed,changes:{durationMinutes:60}})).error?.code).toBe("RECURRENCE_SCOPE_REPLAY_CONFLICT");
 const calendar=await x.f.paired("calendar.preview","ccp_coaching_preview_calendar",{workplaceId:x.workplaceId,studentId:x.studentId,from:first,to:end});
 expect(calendar.occurrences).toMatchObject([{seriesId:root.id,slotId:args.successorId,on:end,durationMinutes:45}]);
 const tail=written.find(r=>r.id===args.successorId)!;
 const materialized=await materializeNativeSeries(call,{series_id:tail.series_id,updated_at:tail.updated_at},end);
 expect(materialized).toMatchObject({source_series_id:root.id,slot_id:tail.id,slot_occurrence_date:end});
 expect(new Date(materialized.starts_at).toISOString()).toBe("2060-01-29T00:00:00.000Z");
 expect((await x.rows("teaching_sessions"))).toHaveLength(5);
});
test("terminal split refuses nonexistent and ambiguous reviewed local starts",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),x=await fixture(page,call,isolatedTeacher.email,"Europe/Berlin");
 const lastSunday=(month:number)=>{const d=new Date(Date.UTC(2060,month,0));d.setUTCDate(d.getUTCDate()-d.getUTCDay());return d.toISOString().slice(0,10);};
 const root=await createNativeSeries(call,{workplaceId:x.workplaceId,studentId:x.studentId,weekday:0,localTime:"10:30",from:"2060-01-01",to:"2060-11-01",durationMinutes:45});
 const before=await x.state();
 for(const day of [lastSunday(3),lastSunday(10)]){
  const input={slotId:root.id,scope:"this_and_future",originalCutoff:day,successorId:randomUUID(),changes:{startTime:"02:30"},reviewThrough:day,expectedUpdatedAt:root.updated_at};
  const denied=await page.request.post(ep,{headers:x.f.headers,data:input});
  expect(denied.status(),await denied.text()).toBe(409);expect((await denied.json()).code).toBe("RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME");
  expect((await call(previewTool,input)).error?.code).toBe("RECURRENCE_SCOPE_AMBIGUOUS_LOCAL_TIME");
 }
 expect(await x.state()).toEqual(before);
});
