import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

test("PARITY:PARITY-canonical-session-edit canonical teaching session move and cancellation use the same website/MCP SQL writer",async({page,request,baseURL})=>{
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const email="native-lifecycle-"+randomUUID()+"@example.invalid",password=randomUUID()+"-Aa123!";
 const auth=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(auth.error).toBeNull();
 const teacherId=auth.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({id:teacherId,email,display_name:"Synthetic Lifecycle fixture",
   preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  await configureSyntheticStudentCapacity(admin,teacherId,8,3);
  expect((await admin.from("teacher_settings").upsert({teacher_id:teacherId,timezone:"UTC"})).error).toBeNull();
  const call=await delegatedTool(page,request,undefined,{email,password});
 const pupil=await call("ccp_students_create",{
  name:"Lifecycle student "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(pupil.error).toBeUndefined();
 const studentId=pupil.data.entityId as string;
 const workplace=await call("ccp_workplaces_create",{
  name:"Lifecycle workplace "+randomUUID(),timezone:"UTC",
  currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{
  workplaceId,studentId,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const first=new Date(Date.UTC(2088,0,1)+
   (Number.parseInt(randomUUID().slice(0,8),16)%365)*86400000)
    .toISOString().slice(0,10)+"T08:00:00.000Z";
 const created=await call("ccp_sessions_create",{
  workplaceId,studentId,title:"Lifecycle coaching",
  startsAt:first,durationMinutes:60,groupId:null,adHocStudents:null,
  location:null,durationResolution:"specified",confirmed:true,
  lessonNote:"Original title",idempotencyKey:randomUUID(),
 });
 expect(created.error).toBeUndefined();
 const sessionId=created.data.session.id as string;
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 expect((await db.auth.signInWithPassword({email,password})).error).toBeNull();
 const revision=await db.from("teaching_sessions")
  .select("updated_at,starts_at").eq("id",sessionId).single();
 expect(revision.error).toBeNull();
 const next=first.replace("T08:","T09:");
 const key=randomUUID();
 const location={kind:"student_home",delivery_mode:"in_person",label:null,address:null,remote_platform:null,meeting_url:null};
 const move={newStart:next,reviewedLocalStart:next.slice(0,19),reviewedOffsetMinutes:0,
  durationMinutes:45,durationResolution:"specified",location,reason:"Reviewed lifecycle schedule change",
  expectedUpdatedAt:revision.data!.updated_at,idempotencyKey:key,confirmed:true};
 const endpoint="/api/coaching/sessions/"+sessionId+"/lifecycle";
 const invalid=await page.request.patch(endpoint,{headers:{origin},data:{operation:"session.reschedule",...move,reviewedOffsetMinutes:60}});
 expect(invalid.status()).toBe(409);
 const web=await page.request.patch(endpoint,{headers:{origin},data:{operation:"session.reschedule",...move}});
 expect(web.status(),await web.text()).toBe(200);
 const webRow=await web.json();
 expect(webRow).toMatchObject({sessionId,durationMinutes:45,plannedLocation:location,preservedRoster:true,replayed:false});
 expect(new Date(webRow.startsAt).toISOString()).toBe(next);
 const replay=await call("ccp_sessions_reschedule",{sessionId,...move});
 expect(replay.error).toBeUndefined();
 expect(replay.data).toEqual({...webRow,replayed:true});
 const stale=await call("ccp_sessions_edit",{
  sessionId,changes:{title:"Stale title"},attendance:[],
  expectedUpdatedAt:revision.data!.updated_at,
  idempotencyKey:randomUUID(),confirmed:true,
 });
 expect(stale.error?.code).toBe("23514");
 const cancellation={changes:{status:"cancelled"},attendance:[{studentId,status:"teacher_cancelled",
  expectedUpdatedAt:null,note:"Reviewed teacher cancellation",cancelReason:"Teacher unavailable",noticeAt:null}],
  expectedUpdatedAt:webRow.updatedAt,idempotencyKey:randomUUID(),confirmed:true};
 const cancel=await call("ccp_sessions_cancel",{sessionId,...cancellation});
 expect(cancel.error).toBeUndefined();
 expect(cancel.data.session.status).toBe("cancelled");
 const cancellationReplay=await page.request.patch(endpoint,{headers:{origin},data:{operation:"lesson.observe",...cancellation}});
 expect(cancellationReplay.status(),await cancellationReplay.text()).toBe(200);
 expect(await cancellationReplay.json()).toEqual({...cancel.data,replayed:true});
 const websiteCancelled=await page.request.patch(endpoint,{headers:{origin},
  data:{operation:"lesson.observe",changes:{title:"Cannot rewind history"},attendance:[],
   expectedUpdatedAt:webRow.updatedAt,idempotencyKey:randomUUID(),confirmed:true}});
 expect(websiteCancelled.status()).toBe(409);
 const stored=await db.from("teaching_sessions")
  .select("id,status,starts_at,duration_minutes,planned_location").eq("id",sessionId).single();
 expect(stored.error).toBeNull();
 expect(stored.data).toMatchObject({id:sessionId,status:"cancelled",duration_minutes:45,planned_location:location});
 expect(new Date(stored.data!.starts_at).toISOString()).toBe(next);
 const preserved=await db.from("session_participants")
  .select("student_id").eq("session_id",sessionId);
 expect(preserved.error).toBeNull();
 expect(preserved.data).toEqual([{student_id:studentId}]);
 }finally{
  await eraseNativeSeriesFixture(admin,url,teacherId,email,password);
 }
});
