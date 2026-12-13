import {chooseOption} from "./helpers/ark-select";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-canonical-recurring-slots-crud canonical recurring edits and deletes are atomic, tenant-scoped and protect attended history",
 async({page,request,browser,baseURL})=>{
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 async function teacher(){
  const credentials={email:"recurrence-"+randomUUID()+"@example.invalid",password:"Recurrence-test-"+randomUUID()};
  const user=await admin.auth.admin.createUser({...credentials,email_confirm:true});
  expect(user.error).toBeNull();
  const id=user.data.user!.id;
  expect((await admin.from("teachers").insert({id,email:credentials.email,display_name:"Recurring parity",preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  return {...credentials,id};
 }
 const owner=await teacher(),neighbor=await teacher();
 const call=await delegatedTool(page,request,"coach:read coach:write",owner);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 expect((await db.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
 const workplaceId=randomUUID(),studentId=randomUUID();
 expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:owner.id,name:"Recurring venue",timezone:"UTC"})).error).toBeNull();
 expect((await admin.from("students").insert({id:studentId,teacher_id:owner.id,name:"Recurring pupil"})).error).toBeNull();
 expect((await admin.from("workplace_enrollments").insert({teacher_id:owner.id,workplace_id:workplaceId,student_id:studentId,starts_on:new Date().toISOString().slice(0,10),source:"manual"})).error).toBeNull();
 const start=new Date(Date.now()+21*86400000);
 const date=(offset:number)=>new Date(start.getTime()+offset*86400000).toISOString().slice(0,10);
 const firstDate=date(0),secondDate=date(7),thirdDate=date(14),lastDate=date(21);
 const key=()=>({confirmed:true,idempotencyKey:randomUUID()});
 const location={kind:"online",delivery_mode:"video",label:"Recurring video venue",address:null,remote_platform:"Synthetic platform",meeting_url:null};
 const slotInput={studentId,workplaceId,groupId:null,weekday:start.getUTCDay(),localTime:"05:00",
  durationMinutes:60,durationResolution:"specified",location,from:firstDate,to:lastDate,...key()};
 const slotsPath="/api/coaching/calendar/slots";
 async function web(operation:string,data:Record<string,unknown>,status=200){
  const r=await page.request.post("/api/coaching/"+operation,{headers:{origin},data});
  expect(r.status(),await r.text()).toBe(status);return r.json();
 }
 async function mcp(name:string,input:Record<string,unknown>){
  const result=await call(name,input);expect(result.error,name).toBeUndefined();return result.data;
 }
 const created=await page.request.post(slotsPath,{headers:{origin},data:slotInput});
 expect(created.status(),await created.text()).toBe(200);
 const root=await created.json(),slot=root.series;
 expect(root).toMatchObject({replayed:false,series:{student_id:studentId,default_location:location}});
 expect(await mcp("ccp_recurring_slots_create",slotInput)).toEqual({...root,replayed:true});
 const readSlots=async()=>{
  const response=await page.request.get(slotsPath+"?studentId="+studentId);
  expect(response.status(),await response.text()).toBe(200);
  const rows=await response.json();
  expect(await mcp("ccp_recurring_slots_list",{studentId})).toEqual(rows);
  return rows;
 };
 const forecastInput={workplaceId,studentId,from:firstDate,to:lastDate};
 const forecast=async()=>{
  const data=await web("calendar.preview",forecastInput);
  expect(await mcp("ccp_coaching_preview_calendar",forecastInput)).toEqual(data);
  return data.occurrences;
 };
 expect((await forecast()).map((o:{on:string})=>o.on)).toEqual([firstDate,secondDate,thirdDate,lastDate]);
 expect((await readSlots()).map((r:{id:string})=>r.id)).toEqual([slot.id]);
 const materialization={seriesId:slot.id,on:firstDate,expectedSlotRevision:slot.updated_at,idempotencyKey:randomUUID()};
 const materialized=await mcp("ccp_coaching_materialize_occurrence",materialization);
 expect(await web("series.materialize",materialization)).toEqual({...materialized,replayed:true});
 const protectedId=materialized.session.id;
 // Deliberate synthetic attendance evidence on the materialized record;
 // future rule changes must never replace or detach an existing record.
 const observed={sessionId:protectedId,expectedUpdatedAt:materialized.session.updated_at,changes:{},
  attendance:[{studentId,status:"present",note:"Synthetic reviewed attendance",expectedUpdatedAt:null}],...key()};
 expect(await web("lesson.observe",observed)).toMatchObject({replayed:false});
 expect(await mcp("ccp_coaching_commit_lesson_observations",observed)).toMatchObject({replayed:true});
 const protectedBefore=await db.from("teaching_sessions").select("id,slot_id,source_series_id,slot_occurrence_date,starts_at,updated_at").eq("id",protectedId).single();
 expect(protectedBefore.error).toBeNull();
 const attendanceBefore=await db.from("session_attendance").select("id,status,updated_at").eq("session_id",protectedId).single();
 expect(attendanceBefore).toMatchObject({error:null,data:{status:"present"}});
 // Rendered future-segment editing must round-trip all native fields.
 await page.goto("/schedule#recurring-slots");
 await page.locator('[data-recurring-slot-id="'+slot.id+'"]').getByRole("button",{name:"Change future segment",exact:true}).click();
 const editor=page.getByRole("heading",{name:"Change future segment",exact:true}).locator("..");
 await editor.getByLabel("Original occurrence date",{exact:true}).fill(secondDate);
 await editor.getByLabel("Local start time",{exact:true}).fill("06:00");
 await editor.getByLabel("Minutes",{exact:true}).fill("75");
 await chooseOption(editor.getByLabel("Location type",{exact:true}), "physical_venue");
 await chooseOption(editor.getByLabel("Delivery mode",{exact:true}), "hybrid");
 await editor.getByLabel("Location label",{exact:true}).fill("Synthetic hybrid venue");
 await editor.getByLabel("Address",{exact:true}).fill("Synthetic classroom");
 await editor.getByLabel("Online platform",{exact:true}).fill("Synthetic hybrid platform");
 const changedPromise=page.waitForResponse(r=>r.url().endsWith(slotsPath+"/"+slot.id)&&r.request().method()==="PATCH");
 await editor.getByRole("button",{name:"Review and confirm",exact:true}).click();
 await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
 const changed=await changedPromise;
 expect(changed.status(),await changed.text()).toBe(200);
 const change=changed.request().postDataJSON();
 expect(change).toMatchObject({cutoff:secondDate,expectedUpdatedAt:slot.updated_at,localTime:"06:00",
  durationResolution:"specified",durationMinutes:75,location:{kind:"physical_venue",delivery_mode:"hybrid",
   label:"Synthetic hybrid venue",address:"Synthetic classroom",remote_platform:"Synthetic hybrid platform",meeting_url:null}});
 const split=await changed.json(),tail=split.tail;
 expect(split).toMatchObject({root:slot.id,cutoff:secondDate,replayed:false,tail:{series_id:slot.id,start_date:secondDate,duration_minutes:75,default_location:change.location}});
 expect(tail.id).not.toBe(slot.id);
 expect(await mcp("ccp_recurring_slots_update",{slotId:slot.id,...change})).toEqual({...split,replayed:true});
 expect((await forecast()).map((o:{on:string;durationMinutes:number})=>({on:o.on,durationMinutes:o.durationMinutes})))
  .toEqual([secondDate,thirdDate,lastDate].map(on=>({on,durationMinutes:75})));
 expect((await readSlots()).map((r:{id:string})=>r.id).sort()).toEqual([slot.id,tail.id].sort());
 const stale={...change,idempotencyKey:randomUUID()};
 expect((await page.request.patch(slotsPath+"/"+slot.id,{headers:{origin},data:stale})).status()).toBe(409);
 expect((await call("ccp_recurring_slots_update",{slotId:slot.id,...stale})).error?.code).toBe("23514");
 // Cancel and revoke one exact unmaterialized date without changing its root.
 const cancel={seriesId:slot.id,on:thirdDate,expectedUpdatedAt:tail.updated_at,action:"cancel",newStart:null,
  location:null,durationResolution:"inherit",durationMinutes:null,reason:"Synthetic reviewed cancellation",...key()};
 const cancelled=await web("series.changeOccurrence",cancel);
 expect(cancelled).toMatchObject({replayed:false,exception:{series_id:slot.id,original_occurrence_on:thirdDate,action:"cancel"}});
 expect(await mcp("ccp_coaching_change_occurrence",cancel)).toEqual({...cancelled,replayed:true});
 expect((await forecast()).map((o:{on:string})=>o.on)).toEqual([secondDate,lastDate]);
 const revoke={exceptionId:cancelled.exception.id,expectedRevision:cancelled.exception.revision,...key()};
 const revoked=await mcp("ccp_coaching_revoke_cancelled_occurrence",revoke);
 expect(revoked.exception.revoked_at).not.toBeNull();
 expect(await web("series.revokeCancellation",revoke)).toEqual({...revoked,replayed:true});
 expect((await forecast()).map((o:{on:string})=>o.on)).toEqual([secondDate,thirdDate,lastDate]);
 const history=await db.from("slot_occurrence_exceptions").select("action,revision,revoked_at").eq("id",cancelled.exception.id).single();
 expect(history).toMatchObject({error:null,data:{action:"cancel",revision:2,revoked_at:revoked.exception.revoked_at}});
 // Materializing the revised segment retains the original series root.
 const secondInput={seriesId:slot.id,on:secondDate,expectedSlotRevision:tail.updated_at,idempotencyKey:randomUUID()};
 const second=await web("series.materialize",secondInput);
 expect(await mcp("ccp_coaching_materialize_occurrence",secondInput)).toEqual({...second,replayed:true});
 expect(second.session).toMatchObject({source_series_id:slot.id,slot_id:tail.id,duration_minutes:75,planned_location:change.location});
 expect(new Date(second.session.starts_at).toISOString()).toBe(secondDate+"T06:00:00.000Z");
 const retire={cutoff:lastDate,expectedUpdatedAt:tail.updated_at,...key()};
 const deleted=await mcp("ccp_recurring_slots_delete",{slotId:tail.id,...retire});
 expect(deleted).toMatchObject({root:slot.id,cutoff:lastDate,replayed:false,tail:null});
 const retry=await page.request.delete(slotsPath+"/"+tail.id,{headers:{origin},data:retire});
 expect(retry.status(),await retry.text()).toBe(200);
 expect(await retry.json()).toEqual({...deleted,replayed:true});
 expect((await forecast()).map((o:{on:string})=>o.on)).toEqual([thirdDate]);
 expect(await db.from("teaching_sessions").select("id,slot_id,source_series_id,slot_occurrence_date,starts_at,updated_at").eq("id",protectedId).single())
  .toEqual(protectedBefore);
 expect(await db.from("session_attendance").select("id,status,updated_at").eq("session_id",protectedId).single()).toEqual(attendanceBefore);
 const preserved=await db.from("teaching_sessions").select("id,slot_id,source_series_id").eq("source_series_id",slot.id);
 expect(preserved.error).toBeNull();expect(preserved.data?.map(r=>r.id).sort()).toEqual([protectedId,second.session.id].sort());
 const foreignContext=await browser.newContext({baseURL});
 try{
  const foreignPage=await foreignContext.newPage(),foreign=await delegatedTool(foreignPage,request,"coach:read coach:write",neighbor);
  const foreignEdit={...change,expectedUpdatedAt:tail.updated_at,idempotencyKey:randomUUID()};
  const forbidden=await foreignPage.request.patch(slotsPath+"/"+tail.id,{headers:{origin},data:foreignEdit});
  expect(forbidden.status()).toBe(404);
  const forbiddenModel=await foreign("ccp_recurring_slots_update",{slotId:tail.id,...foreignEdit});
  expect(forbiddenModel.error?.code).toBe("42501");
  expect((await forbidden.json()).code).toBe(forbiddenModel.error?.code);
  expect((await foreignPage.request.post("/api/coaching/calendar.preview",{headers:{origin},data:forecastInput})).status()).toBe(403);
  expect((await foreign("ccp_coaching_preview_calendar",forecastInput)).error?.code).toBe("42501");
 }finally{await foreignContext.close();}
 expect(await db.from("teaching_sessions").select("id,slot_id,source_series_id").eq("source_series_id",slot.id)).toEqual(preserved);
 // A same-time override changes only this exact occurrence, not its rule.
 const ruleBefore=await db.from("lesson_slots").select("*").eq("id",tail.id).single();
 expect(ruleBefore.error).toBeNull();
 // The tail was retired through MCP while this browser was open. Reload
 // the same route explicitly; a hash-only navigation may retain stale props.
 await page.reload();
 await page.locator('[data-recurring-slot-id="'+tail.id+'"]').getByRole("button",{name:"Override occurrence without moving",exact:true}).click();
 const overrideEditor=page.getByRole("heading",{name:"Override occurrence without moving",exact:true}).locator("..");
 await overrideEditor.getByLabel("Original occurrence date",{exact:true}).fill(thirdDate);
 await overrideEditor.getByLabel("Minutes",{exact:true}).fill("85");
 await overrideEditor.getByLabel("Reason (at least 4 characters)",{exact:true}).fill("Synthetic longer lesson at original time");
 const overridePromise=page.waitForResponse(r=>r.url().endsWith("/api/coaching/series.changeOccurrence")&&r.request().method()==="POST");
 await overrideEditor.getByRole("button",{name:"Review and confirm",exact:true}).click();
 await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
 const overrideResponse=await overridePromise;
 const overrideInput=overrideResponse.request().postDataJSON();
 expect(overrideInput.expectedUpdatedAt).toBe(ruleBefore.data!.updated_at);
 expect(overrideResponse.status(),await overrideResponse.text()).toBe(200);
 const overrideReceipt=await overrideResponse.json();
 expect(overrideInput).toMatchObject({seriesId:slot.id,on:thirdDate,action:"override",newStart:thirdDate+"T06:00:00.000Z",durationMinutes:85,location:change.location});
 expect(overrideReceipt).toMatchObject({exception:{action:"override",original_occurrence_on:thirdDate},
  session:{source_series_id:slot.id,slot_id:tail.id,duration_minutes:85,planned_location:change.location}});
 expect(await mcp("ccp_coaching_change_occurrence",overrideInput)).toEqual({...overrideReceipt,replayed:true});
 expect(await db.from("lesson_slots").select("*").eq("id",tail.id).single()).toEqual(ruleBefore);
 expect(await db.from("teaching_sessions").select("id,slot_id,source_series_id,slot_occurrence_date,starts_at,updated_at").eq("id",protectedId).single()).toEqual(protectedBefore);
 // All identities and records are synthetic and isolated by tenant.
});
