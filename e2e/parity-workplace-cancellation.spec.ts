import {createHash,randomBytes,randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {reviewedKey,invoiceTestOrigin} from "./helpers/native-invoice";
import {financeClient} from "./helpers/native-finance";

/** Cancellation windows determine make-up eligibility, not charges or posted finance. */
test("PARITY: workplace cancellation uses typed inherited or explicit terms and preserves the original decision",async({page,request})=>{
 test.setTimeout(90_000);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const client=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 const owner=client(),foreign=client(),identities:{id:string;email:string;password:string}[]=[];
 const provision=async(viewer:ReturnType<typeof client>)=>{
  const email="cancellation-"+randomUUID()+"@example.invalid",password="SyntheticCancelWindow-123!";
  const identity=await admin.auth.admin.createUser({email,password,email_confirm:true});
  expect(identity.error).toBeNull();
  const id=identity.data.user!.id;
  identities.push({id,email,password});
  expect((await admin.from("teachers").insert({
   id,email,display_name:"Synthetic cancellation coach",onboarding_tour_completed_at:new Date().toISOString(),
  })).error).toBeNull();
  const auth=await viewer.auth.signInWithPassword({email,password});
  expect(auth.error).toBeNull();
  return {id,email,password,bearer:auth.data.session!.access_token};
 };
 const insert=async(table:string,row:Record<string,unknown>)=>{
  const result=await admin.from(table).insert(row).select("id").single();
  expect(result.error,table).toBeNull();
  return result.data!.id as string;
 };
 const makeToken=()=>randomBytes(32).toString("base64url");
 const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
 try{
  const coach=await provision(owner), outsider=await provision(foreign);
  const teacher_id=coach.id;
  const call=await delegatedTool(page,request,"coach:read coach:write",coach);
  const f=financeClient(page,call);
  const global=async(hours:number,timely:boolean,late:boolean)=>{
   const result=await admin.from("teacher_settings").upsert({
    teacher_id,cancellation_window_hours:hours,timely_cancel_earns_makeup:timely,
    late_cancel_earns_makeup:late,makeup_credit_expiry_days:null,
   },{onConflict:"teacher_id"});
   expect(result.error).toBeNull();
  };
  await global(24,true,false);
  const personal=await admin.from("workplaces").select("id").eq("teacher_id",teacher_id).eq("kind","personal").single();
  expect(personal.error).toBeNull();
  const personalId=personal.data!.id,schoolId=await insert("workplaces",{
   teacher_id,name:"Synthetic cancellation school",kind:"professional",timezone:"UTC",currency:"USD",locale:"en",
   policy:{cancellationWindowHours:7},
  });
  const studentId=await insert("students",{teacher_id,name:"Synthetic cancellation learner"});
  for(const workplace_id of [personalId,schoolId])
   await insert("workplace_enrollments",{teacher_id,student_id:studentId,workplace_id,source:"manual",starts_on:"2020-01-01"});
  const readWorkplace=async(id:string)=>{
   const row=await owner.from("workplaces").select("cancellation_window_hours,updated_at").eq("id",id).single();
   expect(row.error).toBeNull();
   return row.data!;
  };
  const patch=(id:string,revision:string,hours:number|null)=>({
   workplaceId:id,expectedUpdatedAt:revision,cancellationWindowHours:hours,idempotencyKey:randomUUID(),
  });
  const fromSite=await page.request.post("/api/agent/v1",{headers:f.headers,data:{
   action:"workplaces.update",...patch(schoolId,(await readWorkplace(schoolId)).updated_at,48),
  }});
  expect(fromSite.status(),await fromSite.text()).toBe(200);
  expect((await readWorkplace(schoolId)).cancellation_window_hours).toBe(48);
  expect((await readWorkplace(personalId)).cancellation_window_hours).toBeNull();
  const denied=await page.request.post("/api/agent/v1",{
   headers:{origin:invoiceTestOrigin,Authorization:"Bearer "+outsider.bearer},data:{
    action:"workplaces.update",...patch(schoolId,(await readWorkplace(schoolId)).updated_at,99),
   },
  });
  expect([404,409]).toContain(denied.status());
  expect((await readWorkplace(schoolId)).cancellation_window_hours).toBe(48);
  const setPersonal=async(hours:number|null)=>{
   const result=await call("ccp_workplaces_update",patch(personalId,(await readWorkplace(personalId)).updated_at,hours));
   expect(result.error).toBeUndefined();
   expect((await readWorkplace(personalId)).cancellation_window_hours).toBe(hours);
  };
  const createLesson=async(workplaceId:string,startsAt:string,title:string)=>{
   const result=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
    workplaceId,studentId,startsAt,title,durationMinutes:45,lessonNote:"",idempotencyKey:randomUUID(),
   });
   expect(result.error).toBeUndefined();
   const id=result.data.session.id as string;
   const row=await owner.from("teaching_sessions").select("id,starts_at,updated_at").eq("id",id).single();
   expect(row.error).toBeNull();
   return row.data!;
  };
  const at=(days:number,hour=13)=>new Date(new Date().setUTCHours(hour,0,0,0)+days*86400000).toISOString();
  const equal=await createLesson(schoolId,at(8),"Meeting exact cancellation threshold");
  const late=await createLesson(schoolId,at(9),"Meeting late cancellation threshold");
  const inherited=await createLesson(personalId,at(10),"Private inherited threshold");
  const guest=await createLesson(schoolId,at(5),"Guest cancellation threshold");
  const mark=async(session:{id:string;starts_at:string;updated_at:string},advanceHours:number,extraMs=0)=>{
   const noticeAt=new Date(Date.parse(session.starts_at)-advanceHours*3600000+extraMs).toISOString();
   const input={studentId,status:"student_cancelled",noticeAt,expectedUpdatedAt:null,
    expectedSessionUpdatedAt:session.updated_at,note:"Observed cancellation",cancelReason:"",...reviewedKey()};
   const result=await page.request.put("/api/coaching/sessions/"+session.id+"/attendance",{headers:f.headers,data:input});
   expect(result.status(),await result.text()).toBe(200);
   expect(await f.run("ccp_session_attendance_set",{sessionId:session.id,...input})).toEqual({...await result.json(),replayed:true});
  };
  await mark(equal,48);
  await mark(late,48,1);
  await mark(inherited,24);
  await setPersonal(0);
  const zero=await createLesson(personalId,at(11),"An explicitly zero-hour threshold");
  await mark(zero,0);
  await setPersonal(null);
  const contact_id=await insert("contacts",{teacher_id,display_name:"Synthetic cancellation contact",preferred_locale:"en"});
  await insert("student_contacts",{teacher_id,student_id:studentId,contact_id,relationship_label:"Recipient"});
  const token=makeToken();
  await insert("portal_access_grants",{
   teacher_id,student_id:studentId,contact_id,workplace_id:schoolId,permissions:["calendar","cancel"],
   token_digest:digest(token),issued_at:new Date().toISOString(),expires_at:at(14),
  });
  await page.goto("/portal/"+token);
  await expect(page.getByRole("heading",{name:/Synthetic cancellation contact/})).toBeVisible();
  await expect(page.getByText("Guest cancellation threshold",{exact:true})).toHaveCount(0);
  const guestControl=page.getByRole("button",{name:"Cancel lesson"});
  await expect(guestControl).toHaveCount(1);
  await guestControl.click();
  await expect(page.getByText(/48 hours/)).toBeVisible();
  const cancelUrl=(sessionId:string)=>"/api/portal/"+token+"/sessions/"+sessionId+"/students/"+studentId+"/cancel";
  expect((await request.post(cancelUrl(inherited.id),{data:{note:"Wrong venue"}})).status()).toBe(404);
  const cancel=await request.post(cancelUrl(guest.id),{data:{note:"Approved guest notice"}});
  expect(cancel.status(),await cancel.text()).toBe(200);
  const cancelled=await cancel.json();
  const replay=await request.post(cancelUrl(guest.id),{data:{note:"Ignored replay note"}});
  expect(replay.status(),await replay.text()).toBe(200);
  expect(await replay.json()).toMatchObject({replayed:true,noticeAt:cancelled.noticeAt});

  const snapshot=async(id:string)=>{
   const result=await owner.from("session_attendance").select("*").eq("session_id",id).eq("student_id",studentId).single();
   expect(result.error).toBeNull();
   return result.data!;
  };
  const readTerms=(row:Awaited<ReturnType<typeof snapshot>>)=>{
   const fields=row as unknown as Record<string,unknown>;
   return {
    windowHours:fields.cancellation_window_hours_snapshot,
    timely:fields.cancellation_timely_earns_makeup_snapshot,
    late:fields.cancellation_late_earns_makeup_snapshot,
    startsAt:new Date(String(fields.cancellation_session_starts_at_snapshot)).toISOString(),
    origin:fields.cancellation_policy_snapshot_origin,
    wasTimely:fields.cancellation_was_timely_snapshot,
   };
  };
  for(const [lesson,hours] of [[equal,48],[late,48],[inherited,24],[zero,0],[guest,48]] as const){
   expect(readTerms(await snapshot(lesson.id))).toEqual({
    windowHours:hours,timely:true,late:false,startsAt:new Date(lesson.starts_at).toISOString(),
    origin:"observed",wasTimely:lesson.id!==late.id,
   });
  }
  const existing=await snapshot(equal.id);
  await global(72,false,false);
  const changed=await call("ccp_workplaces_update",patch(schoolId,(await readWorkplace(schoolId)).updated_at,96));
  expect(changed.error).toBeUndefined();
  expect(await snapshot(equal.id)).toEqual(existing);
  const changedSnapshot=await admin.from("session_attendance").update({cancellation_window_hours_snapshot:72})
   .eq("id",existing.id);
  expect(changedSnapshot.error?.code).toBe("42501");
  const preserved=await snapshot(equal.id);
  expect(readTerms(preserved)).toEqual(readTerms(existing));
  const detail=await f.run("ccp_sessions_details",{sessionId:equal.id});
  const correction={sessionId:equal.id,studentId,status:"student_cancelled",noticeAt:existing.notice_at,
   expectedSessionUpdatedAt:detail.updated_at,expectedUpdatedAt:preserved.updated_at,note:"Reviewed note correction",
   cancelReason:existing.cancel_reason??"",...reviewedKey()};
  await f.run("ccp_session_attendance_set",correction);
  expect(readTerms(await snapshot(equal.id))).toEqual(readTerms(existing));
  expect((await snapshot(guest.id)).cancel_reason).toBe("Approved guest notice");
  const after=await createLesson(schoolId,at(12),"Cancellation after the policy changed");
  await mark(after,96);
  expect(readTerms(await snapshot(after.id))).toMatchObject({windowHours:96,timely:false,late:false});

  // A caller cannot fabricate historical cancellation evidence or use a
  // sparse predecessor backup to overwrite current attendance.
  const restored=await createLesson(schoolId,at(13),"Unverified restored cancellation");
  const restoreRow={
   id:randomUUID(),teacher_id,session_id:restored.id,student_id:studentId,status:"student_cancelled",
   notice_at:new Date(Date.parse(restored.starts_at)-48*3600000).toISOString(),cancelled_by:"student",
   cancellation_window_hours_snapshot:48,cancellation_session_starts_at_snapshot:restored.starts_at,
   cancellation_timely_earns_makeup_snapshot:true,cancellation_late_earns_makeup_snapshot:false,
   cancellation_policy_snapshot_origin:"observed",cancellation_was_timely_snapshot:true,
  };
  const {cancellation_was_timely_snapshot:generatedTimeliness,...legacyInsert}=restoreRow;
  expect(generatedTimeliness).toBe(true);
  expect((await admin.from("session_attendance").insert(legacyInsert)).error?.code).toBe("42501");
  const restoreTables={session_attendance:[restoreRow]};
  expect((await call("ccp_settings_import_preview",{payload:{tables:restoreTables}})).error?.code).toBe("VALIDATION_ERROR");
  expect((await owner.from("session_attendance").select("id").eq("session_id",restored.id)).data).toEqual([]);

  // An open schedule and a contact report alone do not create redeemable
  // entitlements. Explicitly review every source lesson before closing it.
  const pending=await f.run("ccp_canonical_makeup_credits_list",{});
  expect(pending.credits).toEqual([]);
  for(const lesson of [equal,late,inherited,zero,guest,after]){
   const previous=await snapshot(lesson.id);
   const current=await f.run("ccp_sessions_details",{sessionId:lesson.id});
   if(lesson.id===guest.id)expect(previous.status_origin).toBe("contact_reported");
   const input={
    expectedUpdatedAt:current.updated_at,
    changes:{status:"cancelled",instructorOutcome:"not_performed",instructorOutcomeNote:"Reviewed cancellation; lesson not performed"},
    attendance:[{studentId,status:"student_cancelled",noticeAt:previous.notice_at,
     note:previous.note,cancelReason:previous.cancel_reason??"",expectedUpdatedAt:previous.updated_at}],
    ...reviewedKey(),
   };
   const closed=await page.request.patch("/api/coaching/sessions/"+lesson.id+"/lifecycle",{
    headers:f.headers,data:{operation:"lesson.observe",...input},
   });
   expect(closed.status(),await closed.text()).toBe(200);
   const receipt=await closed.json();
   expect(receipt.session.status).toBe("cancelled");
   expect(await f.run("ccp_sessions_cancel",{sessionId:lesson.id,...input})).toEqual({...receipt,replayed:true});
   const observed=await snapshot(lesson.id);
   expect(observed.status_origin).toBe("teacher_observed");
   expect(readTerms(observed)).toEqual(readTerms(previous));
   expect(observed.makeup_eligible_snapshot).toBe(previous.makeup_eligible_snapshot);
   expect(observed.makeup_expires_at_snapshot).toBe(previous.makeup_expires_at_snapshot);
  }
  const creditRead=await page.request.get("/api/coaching/calendar/makeup-credits");
  expect(creditRead.status(),await creditRead.text()).toBe(200);
  const site=(await creditRead.json()).credits;
  const mcp=await call("ccp_canonical_makeup_credits_list",{});
  expect(mcp.error).toBeUndefined();
  expect(mcp.data.credits).toEqual(site);
  const ids=site.map((row:{sourceSessionId:string})=>row.sourceSessionId);
  expect(ids.sort()).toEqual([equal.id,inherited.id,zero.id,guest.id].sort());
  const redeem=async(source:string,day:string)=>{
   const credit=site.find((row:{sourceSessionId:string})=>row.sourceSessionId===source);
   const session=await f.run("ccp_sessions_details",{sessionId:source});
   const mark=await owner.from("session_attendance").select("updated_at").eq("session_id",source).eq("student_id",studentId).maybeSingle();
   expect(mark.error).toBeNull();
   return {studentId,sourceSessionId:source,startsAt:day+"T10:00:00Z",location:null,
    durationResolution:"specified",durationMinutes:45,
    expectedSourceRevision:credit?.sourceRevision??session.updated_at,
    expectedAttendanceRevision:credit?.attendanceRevision??mark.data?.updated_at??session.updated_at,...reviewedKey()};
  };
  const valid=await redeem(equal.id,"2082-08-18");
  const created=await f.web("makeup.create",valid);
  expect(created.session).toMatchObject({makeup_for_session_id:equal.id,makeup_for_student_id:studentId});
  expect(await f.run("ccp_coaching_create_makeup",valid)).toEqual({...created,replayed:true});
  expect((await call("ccp_coaching_create_makeup",{...valid,...reviewedKey()})).error).toBeDefined();
  expect((await call("ccp_coaching_create_makeup",await redeem(late.id,"2082-08-20"))).error).toBeDefined();
  expect((await call("ccp_coaching_create_makeup",await redeem(restored.id,"2082-08-21"))).error).toBeDefined();
  const ledger=await f.ledger();
  expect(ledger.obligations).toEqual([]);expect(ledger.receivedPayments).toEqual([]);expect(ledger.allocations).toEqual([]);
 }finally{
  for(const identity of identities.reverse())await eraseNativeSeriesFixture(admin,url,identity.id,identity.email,identity.password);
 }
});
