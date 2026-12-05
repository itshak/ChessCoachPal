import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

test("SCHEMA: one canonical session per recurrence identity, no teacher-owned duplicate on replay",async({page,request,browser,baseURL})=>{
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 async function teacher(){
  const credentials={email:"canonical-slot-"+randomUUID()+"@example.invalid",password:"Canonical-test-"+randomUUID()};
  const user=await admin.auth.admin.createUser({...credentials,email_confirm:true});
  expect(user.error).toBeNull();
  const id=user.data.user!.id;
  expect((await admin.from("teachers").insert({id,email:credentials.email,display_name:"Canonical Slot E2E",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  return {...credentials,id};
 }
 const owner=await teacher(),other=await teacher();
 const call=await delegatedTool(page,request,"coach:read coach:write",owner);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 expect((await db.auth.signInWithPassword({email:owner.email,password:owner.password})).error).toBeNull();
 const workplaceId=randomUUID(),studentId=randomUUID();
 expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:owner.id,name:"Canonical slot venue",timezone:"UTC"})).error).toBeNull();
 expect((await admin.from("students").insert({id:studentId,teacher_id:owner.id,name:"Canonical slot learner"})).error).toBeNull();
 const date=new Date(Date.now()+21*86400000).toISOString().slice(0,10);
 const weekday=new Date(date+"T00:00:00Z").getUTCDay();
 expect((await admin.from("workplace_enrollments").insert({teacher_id:owner.id,workplace_id:workplaceId,student_id:studentId,starts_on:new Date().toISOString().slice(0,10),source:"manual"})).error).toBeNull();
 const input={workplaceId,studentId,groupId:null,weekday,localTime:"15:00",from:date,to:date,
  location:null,durationResolution:"specified",durationMinutes:45,idempotencyKey:randomUUID(),confirmed:true};
 const created=await page.request.post("/api/coaching/calendar/slots",{headers:{origin},data:input});
 expect(created.status(),await created.text()).toBe(200);
 const rule=await created.json();
 expect(rule).toMatchObject({replayed:false,series:{student_id:studentId}});
 const slot=rule.series;
 expect(await call("ccp_recurring_slots_create",input)).toMatchObject({data:{series:{id:slot.id},replayed:true}});
 const readSessions=()=>db.from("teaching_sessions").select("id,student_id,slot_id,source_series_id,slot_occurrence_date,starts_at").eq("source_series_id",slot.id);
 expect(await readSessions()).toMatchObject({error:null,data:[]});
 const projection={workplaceId,studentId,from:date,to:date};
 const preview=await page.request.post("/api/coaching/calendar.preview",{headers:{origin},data:projection});
 expect(preview.status(),await preview.text()).toBe(200);
 const forecast=await preview.json();
 expect(forecast.occurrences).toMatchObject([{seriesId:slot.id,on:date,durationMinutes:45,projected:true,participants:[{studentId}]}]);
 expect((await call("ccp_coaching_preview_calendar",projection)).data).toEqual(forecast);
 const materialize={seriesId:slot.id,on:date,expectedSlotRevision:slot.updated_at,idempotencyKey:randomUUID()};
 const materializeWeb=(data:Record<string,unknown>)=>page.request.post("/api/coaching/series.materialize",{headers:{origin},data});
 const [response,agent]=await Promise.all([materializeWeb(materialize),call("ccp_coaching_materialize_occurrence",materialize)]);
 expect(response.status(),await response.text()).toBe(200);
 expect(agent.error).toBeUndefined();
 const first=await response.json();
 expect(first.session.id).toBe(agent.data.session.id);
 expect([first.replayed,agent.data.replayed].sort()).toEqual([false,true]);
 const replay=await call("ccp_coaching_materialize_occurrence",{...materialize,idempotencyKey:randomUUID()});
 expect(replay.error).toBeUndefined();
 expect(replay.data).toMatchObject({existing:true,session:{id:first.session.id}});
 const sessions=await readSessions();
 expect(sessions.error).toBeNull();
 expect(sessions.data).toHaveLength(1);
 expect(sessions.data![0]).toMatchObject({id:first.session.id,student_id:studentId,slot_id:slot.id,source_series_id:slot.id,slot_occurrence_date:date});
 expect(new Date(sessions.data![0].starts_at).toISOString()).toBe(date+"T15:00:00.000Z");
 expect(await db.from("session_participants").select("student_id").eq("session_id",first.session.id)).toMatchObject({error:null,data:[{student_id:studentId}]});
 const after=await materializeWeb({...materialize,idempotencyKey:randomUUID()});
 expect(after.status(),await after.text()).toBe(200);
 expect(await after.json()).toMatchObject({existing:true,session:{id:first.session.id}});
 // The successor rejects conflicting intent before it creates a slot.
 const overlap={...input,localTime:"15:15",idempotencyKey:randomUUID()};
 const rejected=await page.request.post("/api/coaching/calendar/slots",{headers:{origin},data:overlap});
 expect(rejected.status(),await rejected.text()).toBe(409);
 expect((await rejected.json()).code).toBe("23P01");
 expect((await call("ccp_recurring_slots_create",overlap)).error?.code).toBe("23P01");
 expect(await db.from("lesson_slots").select("id").eq("workplace_id",workplaceId)).toMatchObject({error:null,data:[{id:slot.id}]});
 // Cross-tenant IDs and injected owner identity cannot write a recurrence.
 const foreignContext=await browser.newContext({baseURL});
 try{
  const foreignPage=await foreignContext.newPage();
  const foreign=await delegatedTool(foreignPage,request,"coach:read coach:write",other);
  const foreignRequest={...materialize,idempotencyKey:randomUUID()};
  const forbidden=await foreignPage.request.post("/api/coaching/series.materialize",{headers:{origin},data:foreignRequest});
  expect(forbidden.status()).toBe(409); // non-owned series is not discoverable
  expect((await foreign("ccp_coaching_materialize_occurrence",foreignRequest)).error).toBeDefined();
  expect((await materializeWeb({...materialize,teacherId:other.id})).status()).toBe(400);
  expect((await call("ccp_coaching_materialize_occurrence",{...materialize,teacherId:other.id})).error).toBeDefined();
 }finally{await foreignContext.close();}
 expect(await readSessions()).toMatchObject({error:null,data:[{id:first.session.id}]});
 // The CI runner destroys its isolated synthetic database after the suite.
});
