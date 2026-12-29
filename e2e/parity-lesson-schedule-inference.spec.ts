import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import {reviewedJoin} from "./helpers/native-membership";
import {invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";
import {createClient} from "@supabase/supabase-js";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {configureSyntheticStudentCapacity} from "./helpers/normalized-entitlements";

type Call=Awaited<ReturnType<typeof delegatedTool>>;
const unique=(name:string)=>name+" "+randomUUID().slice(0,10);
const localDate="2060-01-06";

async function setup(call:Call,timezone="Asia/Jerusalem"){
 const workplace=await call("ccp_workplaces_create",{
  name:unique("Weekly capture club"),timezone,currency:"ILS",locale:"he",
  policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const workplaceId=workplace.data.entityId as string;
 const students:string[]=[];
 const names:string[]=[];
 for(let i=0;i<3;i++){
  const name=unique("Weekly learner "+i);
  const student=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
  expect(student.error).toBeUndefined();
  const studentId=student.data.entityId as string;
  expect((await call("ccp_workplaces_enroll",{
    workplaceId,studentId,idempotencyKey:randomUUID(),
  })).error).toBeUndefined();
  students.push(studentId);names.push(name);
 }
 return {workplaceId,students,names,timezone};
}
async function createSlot(call:Call,workplaceId:string,studentId:string|null,
 startTime:string,date=localDate,durationMinutes=90,endDate:string|null=date,groupId:string|null=null){
 const result=await call("ccp_recurring_slots_create",{
  studentId,workplaceId,groupId,weekday:new Date(date+"T00:00:00Z").getUTCDay(),
  localTime:startTime,durationMinutes,durationResolution:"specified",location:null,from:date,to:endDate,...reviewedKey(),
 });
 expect(result.error).toBeUndefined();
 return result.data.series;
}
async function createGroup(call:Call,workplaceId:string,students:string[]){
 const group=await call("ccp_groups_create",{workplaceId,name:unique("Recurring group"),idempotencyKey:randomUUID()});
 expect(group.error).toBeUndefined();
 const id=group.data.entityId as string;
 for(const studentId of students)expect((await call("ccp_groups_enroll",await reviewedJoin(call,workplaceId,id,studentId))).error).toBeUndefined();
 return id;
}
const headers={origin:invoiceTestOrigin};
async function materialize(page:Page,call:Call,booking:{occurrence:{seriesId:string;on:string;slotRevision:string}}){
 const {seriesId,on,slotRevision}=booking.occurrence;
 const input={seriesId,on,expectedSlotRevision:slotRevision,idempotencyKey:randomUUID()};
 const response=await page.request.post("/api/coaching/series.materialize",{headers,data:input});
 expect(response.status(),await response.text()).toBe(200);
 const receipt=await response.json();
 expect((await call("ccp_coaching_materialize_occurrence",input)).data).toEqual({...receipt,replayed:true});
 return receipt.session.id as string;
}
async function previewWebsite(page:import("@playwright/test").Page,payload:Record<string,unknown>){
 const response=await page.request.post("/api/coaching/lesson-capture/preview",{data:payload});
 expect(response.status(),await response.text()).toBe(200);
 return await response.json();
}

isolatedTeacherTest("PARITY:PARITY-weekly-slot-unique-time-and-existing-session-denial",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const groupId=await createGroup(call,workplaceId,students);
 const slot=await createSlot(call,workplaceId,null,"13:00",localDate,90,localDate,groupId);
 const payload={names,workplaceId,localDate,title:unique("Inferred endgames lesson"),lessonNote:"Unverified understanding"};
 const web=await previewWebsite(page,payload);
 const mcp=await call("ccp_lessons_capture_preview",payload);
 expect(mcp.error).toBeUndefined();expect(mcp.data).toEqual(web);
 expect(web.canCommit).toBe(false);expect(web.proposedSession).toBeNull();
 expect(web.review).toMatchObject({timeSource:"weekly_slot",slotIds:[slot.id],instructorMinutes:90,writesPerformed:false});
 const booking=web.review.existingBooking;
 expect(booking).toMatchObject({studentIds:[...students].sort(),durationMinutes:90,occurrence:{seriesId:slot.id,on:localDate,slotRevision:slot.updated_at}});
 expect(new Date(booking.startsAt).toISOString()).toBe("2060-01-06T11:00:00.000Z");
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
 // Explicit ad-hoc duplicate is also rejected before committing.
 const explicit={names,workplaceId,title:payload.title,lessonNote:payload.lessonNote};
 const overlap=await previewWebsite(page,{...explicit,startsAt:booking.startsAt,durationMinutes:90});
 expect(overlap.canCommit).toBe(false);
 expect(overlap.issues.map((i:{code:string})=>i.code)).toContain("SCHEDULE_CONFLICT");
 expect((await call("ccp_sessions_ad_hoc_create",{workplaceId,studentIds:students,title:payload.title,startsAt:booking.startsAt,durationMinutes:90,lessonNote:"",...reviewedKey()})).error).toBeDefined();
 const sessionId=await materialize(page,call,booking);
 const audit=await call("ccp_sessions_details",{sessionId});
 expect(audit.error).toBeUndefined();
 expect(audit.data.participants.map((x:{student_id:string})=>x.student_id).sort()).toEqual([...students].sort());
 const nowWeb=await previewWebsite(page,payload);
 const nowMcp=await call("ccp_lessons_capture_preview",payload);
 expect(nowMcp.error).toBeUndefined();expect(nowMcp.data).toEqual(nowWeb);
 expect(nowWeb.canCommit).toBe(false);expect(nowWeb.proposedSession).toBeNull();
 expect(nowWeb.review.existingBooking).toMatchObject({id:sessionId,occurrence:null});
 expect((await call("ccp_sessions_list",{workplaceId})).data).toHaveLength(1);
});

isolatedTeacherTest("PARITY:PARITY-weekly-slot-missing-conflicting-and-ambiguous-time-denial",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const date="2060-01-13",input={names,workplaceId,localDate:date,title:unique("Uncertain weekday"),lessonNote:""};
 const verify=async(code:string)=>{
  const site=await previewWebsite(page,input);expect((await call("ccp_lessons_capture_preview",input)).data).toEqual(site);
  expect(site.canCommit).toBe(false);expect(site.issues.map((i:{code:string})=>i.code)).toContain(code);
  return site;
 };
 await verify("MISSING_SCHEDULE");
 await createSlot(call,workplaceId,students[0],"10:00",date,45);
 await createSlot(call,workplaceId,students[1],"11:00",date,45);
 await verify("TIME_AMBIGUOUS");
 await createSlot(call,workplaceId,students[2],"12:00",date,45);
 await verify("TIME_AMBIGUOUS");
 const groupId=await createGroup(call,workplaceId,students);
 const first=await createSlot(call,workplaceId,null,"13:00",date,60,date,groupId);
 const uniqueWeb=await verify("SCHEDULE_CONFLICT");expect(uniqueWeb.review.existingBooking.occurrence.seriesId).toBe(first.id);
 await createSlot(call,workplaceId,null,"15:00",date,60,date,groupId);
 const ambiguous=await verify("TIME_AMBIGUOUS");expect(ambiguous.review.existingBooking).toBeNull();
 // Collision guard rejects a competing private recurrence instead of
 // letting the inference fabricate a shared lesson from overlapping slots.
 const competing={workplaceId,studentId:students[0],groupId:null,weekday:new Date(date+"T00:00:00Z").getUTCDay(),localTime:"13:00",durationMinutes:60,durationResolution:"specified",location:null,from:date,to:date,...reviewedKey()};
 const denied=await page.request.post("/api/coaching/calendar/slots",{headers,data:competing});
 expect(denied.status()).toBe(409);expect((await call("ccp_recurring_slots_create",competing)).error).toBeDefined();
 const malformed={...input,startsAt:"2060-01-13T11:00:00Z",durationMinutes:90};
 expect((await page.request.post("/api/coaching/lesson-capture/preview",{data:malformed})).status()).toBe(400);
 expect((await call("ccp_lessons_capture_preview",malformed)).error).toBeDefined();
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
});

isolatedTeacherTest("PARITY:PARITY-weekly-slot-DST-gap-and-fold-rejected",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call,"America/New_York");
 const groupId=await createGroup(call,workplaceId,students);
 const gap="2027-03-14";
 const impossible={workplaceId,studentId:null,groupId,weekday:0,localTime:"02:30",durationMinutes:90,durationResolution:"specified",location:null,from:gap,to:gap,...reviewedKey()};
 const denied=await page.request.post("/api/coaching/calendar/slots",{headers,data:impossible});
 expect(denied.status()).toBe(400);expect((await call("ccp_recurring_slots_create",impossible)).error).toBeDefined();
 const spring={names,workplaceId,localDate:gap,title:unique("DST spring"),lessonNote:""};
 const webSpring=await previewWebsite(page,spring);
 expect((await call("ccp_lessons_capture_preview",spring)).data).toEqual(webSpring);
 expect(webSpring.canCommit).toBe(false);expect(webSpring.review.existingBooking).toBeNull();
 // The approved native recurrence policy chooses the earliest real
 // instant for a fall fold. Capture may review that booking, not create
 // an ambiguous new lesson or infer a different offset.
 const fold="2027-11-07";
 const rule=await createSlot(call,workplaceId,null,"01:30",fold,90,fold,groupId);
 const fall={...spring,localDate:fold,title:unique("DST fall")};
 const webFall=await previewWebsite(page,fall);
 expect((await call("ccp_lessons_capture_preview",fall)).data).toEqual(webFall);
 expect(webFall.canCommit).toBe(false);expect(webFall.proposedSession).toBeNull();
 expect(webFall.review.existingBooking.occurrence.seriesId).toBe(rule.id);
 expect(new Date(webFall.review.existingBooking.startsAt).toISOString()).toBe("2027-11-07T05:30:00.000Z");
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
});

isolatedTeacherTest("PARITY:PARITY-bulk-exact-student-alias-resolution-web-MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {students,names}=await setup(call);
 const alias=unique("English nickname");
 const updated=await page.request.put("/api/students/"+students[0],{
  data:{nameAliases:[alias]},
 });
 expect(updated.status(),await updated.text()).toBe(200);
 const input={names:[alias,names[1],"Not a real enrolled learner"]};
 const web=await page.request.post("/api/students/resolve",{data:input});
 expect(web.status(),await web.text()).toBe(200);
 const result=await web.json();
 const mcp=await call("ccp_students_resolve",input);
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(result);
 expect(result.allResolved).toBe(false);
 expect(result.studentIds).toEqual([]);
 expect(result.resolutions.map((x:{status:string})=>x.status))
  .toEqual(["resolved","resolved","not_found"]);
 expect(result.resolutions[0].studentId).toBe(students[0]);
 expect(result.issues.map((x:{code:string})=>x.code)).toContain("NOT_FOUND");
 const duplicate={names:[alias,names[0]]};
 const dupWeb=await page.request.post("/api/students/resolve",{data:duplicate});
 expect(dupWeb.status()).toBe(200);
 const dupResult=await dupWeb.json();
 expect(dupResult.issues.map((x:{code:string})=>x.code)).toContain("DUPLICATE_STUDENT");
 expect((await call("ccp_students_resolve",duplicate)).data).toEqual(dupResult);
});

isolatedTeacherTest("PARITY:PARITY-standalone-day-lookup-uses-identical-tenant-scoped-schedule",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students}=await setup(call),date="2062-01-06";
 const payload={localDate:date,workplaceId,studentIds:students};
 const groupId=await createGroup(call,workplaceId,students);
 const slot=await createSlot(call,workplaceId,null,"11:00",date,45,date,groupId);
 const web=await page.request.post("/api/coaching/lesson-capture/day",{data:payload});
 expect(web.status(),await web.text()).toBe(200);
 const result=await web.json(),mcp=await call("ccp_schedule_day_preview",payload);
 expect(mcp.error).toBeUndefined();expect(mcp.data).toEqual(result);
 expect(result).toMatchObject({canUse:false,writesPerformed:false,timing:{durationMinutes:45,timeSource:"weekly_slot",slotIds:[slot.id],existingBooking:{occurrence:{seriesId:slot.id,on:date}}}});
 expect(new Date(result.timing.startsAt).toISOString()).toBe("2062-01-06T09:00:00.000Z");
 const unauthorized={...payload,workplaceId:randomUUID()};
 const negative=await page.request.post("/api/coaching/lesson-capture/day",{data:unauthorized});
 expect(negative.status()).toBe(503);expect((await negative.json()).code).toBe("NOT_FOUND");
 expect((await call("ccp_schedule_day_preview",unauthorized)).error?.code).toBe("NOT_FOUND");
});

isolatedTeacherTest("PARITY:PARITY-exact-chapter-selection-rejects-unknown-ordinal-without-fiction",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,names}=await setup(call);
 const payload={
  names,workplaceId,title:unique("Indexed classic game"),
  lessonNote:"Comprehension not assessed",
  startsAt:"2064-01-20T12:00:00+02:00",durationMinutes:90,
  chapterSelection:{studyId:"ab12CD34",chapterNumber:32,expectedPlayers:"Steinitz Chigorin"},
 };
 const browser=await page.request.post("/api/coaching/lesson-capture/preview",{
  data:payload,
 });
 expect(browser.status(),await browser.text()).toBe(200);
 const web=await browser.json();
 const mcp=await call("ccp_lessons_capture_preview",payload);
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(web);
 expect(web.canCommit).toBe(false);
 expect(web.selectedChapter).toBeNull();
 expect(web.proposedSession).toBeNull();
 expect(web.issues.map((x:{code:string})=>x.code)).toContain("CHAPTER_NOT_FOUND");
 // No convenient "32nd classic game" fallback: an index needs authentic
 // provider study and chapter IDs before any coaching evidence can be linked.
 const plain={...payload};
 delete (plain as {chapterSelection?:unknown}).chapterSelection;
 const noChapter=await page.request.post("/api/coaching/lesson-capture/preview",{
  data:plain,
 });
 expect(noChapter.status(),await noChapter.text()).toBe(200);
 const withoutChapter=await noChapter.json();
 expect(withoutChapter.canCommit).toBe(true);
 expect(withoutChapter.selectedChapter).toBeNull();
 expect(withoutChapter.review.materialAssociation).toBe("not_written");
});

isolatedTeacherTest("PARITY:PARITY-lichess-index-cannot-be-forged-by-browser-or-delegated-MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 // An authenticated teacher must not be able to bypass the server's
 // external study:read authorization and forge verified PGN chapter records.
 const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
 const login=await client.auth.signInWithPassword(isolatedTeacher);
 expect(login.error).toBeNull();
 expect(login.data.user?.id).toBeTruthy();
 const studyId="FAKE"+randomUUID().replaceAll("-","").slice(0,4).toUpperCase();
 const chapters=[{
  studyName:"Forged study",chapterId:"FORG0001",chapterNumber:1,
  chapterName:"Invented game",white:"Steinitz",black:"Chigorin",
  event:"Not an authorized source",date:"1892.01.01",eco:null,
  opening:null,fen:null,
 }];
 const blocked=await client.rpc("ccp_teacher_study_index_replace",{
  p_teacher_id:login.data.user!.id,p_study_id:studyId,p_chapters:chapters,
 });
 expect(blocked.error).not.toBeNull();
 const oldContract=await client.rpc("ccp_teacher_study_index_replace",{
  p_study_id:studyId,p_chapters:chapters,
 });
 expect(oldContract.error).not.toBeNull();
 const web=await page.request.get(
  "/api/lichess/chapter-index?studyId="+studyId+"&chapterId=FORG0001",
 );
 expect(web.status()).toBe(404);
 const mcp=await call("ccp_materials_chapters_get",{
  studyId,chapterId:"FORG0001",
 });
 expect(mcp.error?.code).toBe("NOT_FOUND");
});

isolatedTeacherTest("PARITY:PARITY-website-reviewer-date-only-form-commits-matching-roster",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call),date="2066-01-06";
 const groupId=await createGroup(call,workplaceId,students);
 const slot=await createSlot(call,workplaceId,null,"16:00",date,60,date,groupId);
 await page.goto("/coaching#lesson-capture");
 await expect(page.getByRole("heading",{name:"Capture a lesson from student names"})).toBeVisible();
 await page.getByLabel("Student names, one per line (1–50)").fill(names.join("\n"));
 await page.getByLabel("Workplace / time zone").selectOption(workplaceId);
 await page.getByLabel("Lesson title").fill(unique("Verified weekly UI session"));
 await page.getByLabel("How to determine lesson time").selectOption("weekly");
 await page.getByLabel("Lesson date in workplace time zone").fill(date);
 await page.getByRole("button",{name:"Preview only"}).click();
 await expect(page.getByRole("heading",{name:"Identity and enrollment review"})).toBeVisible();
 const link=page.getByRole("link",{name:"Review existing lesson in Calendar"});
 await expect(link).toBeVisible();
 await expect(page.getByRole("button",{name:"Confirm and create one lesson"})).toHaveCount(0);
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
 await link.click();
 await expect(page).toHaveURL(new RegExp("calendar-detail-series-"+slot.id+"-"+date+"$"));
 const card=page.locator('[data-calendar-projection="series-'+slot.id+'-'+date+'"]');
 const action=card.getByRole("button",{name:"Book / open lesson",exact:true});
 await expect(action).toBeVisible();
 await expect(action).toHaveText("");
 await expect(action.locator("svg")).toBeVisible();
 await expect(card.locator(".coach-session")).toHaveAccessibleName(/Projected recurrence/);
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
 const book=page.getByRole("button",{name:"Book / open lesson"}).last();
 await expect(book).toBeVisible();await book.click();
 // Calendar performs a separate confirmation of the exact occurrence.
 const dialog=page.getByRole("alertdialog");
 await expect(dialog).toBeVisible();await dialog.getByRole("button",{name:/confirm/i}).click();
 await expect.poll(async()=>((await call("ccp_sessions_list",{workplaceId})).data??[]).length).toBe(1);
 const created=(await call("ccp_sessions_list",{workplaceId})).data;
 const details=(await call("ccp_sessions_details",{sessionId:created[0].id})).data;
 expect(details.participants.map((x:{student_id:string})=>x.student_id).sort()).toEqual([...students].sort());
 expect(details.source_series_id).toBe(slot.id);
});

isolatedTeacherTest("PARITY: dated lesson preview rejects ended, future and cancelled memberships in the writer calendar",
 async({page,request,isolatedTeacher})=>{
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  const owner=await admin.from("teachers").select("id").eq("email",isolatedTeacher.email).single();
  expect(owner.error).toBeNull();
  const teacher_id=owner.data!.id as string;
  await configureSyntheticStudentCapacity(admin,teacher_id,6,6);
  expect((await admin.from("teacher_settings").upsert({
   teacher_id,timezone:"America/Chicago",
  })).error).toBeNull();
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const name=unique("Dated lesson learner");
  const student=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
  expect(student.error).toBeUndefined();
  const student_id=student.data.entityId as string;
  const day="2061-06-15",effective=day;
  const startsAt="2061-06-14T21:30:00.000Z"; // 00:30 Jerusalem, 16:30 Chicago.
  const places:Record<string,string>={};
  for(const [kind,starts_on,ends_on] of [
   ["covered",effective,effective],["ended","2060-01-01","2061-06-14"],
   ["future","2061-06-16",null],["cancelled","2060-01-01",null],
  ]){
   const workplace=await call("ccp_workplaces_create",{
    name:"Dated "+kind,timezone:"Asia/Jerusalem",currency:"ILS",locale:"en",
    policy:{},idempotencyKey:randomUUID(),
   });
   expect(workplace.error).toBeUndefined();
   const workplace_id=places[kind!]=workplace.data.entityId as string;
   const cancellation=kind==="cancelled"?
    {cancelled_at:"2026-01-01T00:00:00Z",cancel_reason:"Synthetic cancelled period"}:{};
   const membership=await admin.from("workplace_enrollments").insert({
    teacher_id,student_id,workplace_id,starts_on,ends_on,...cancellation,
   });
   expect(membership.error,kind??"membership").toBeNull();
  }
  const booked=await createSlot(call,places.covered,student_id,"01:45",day,45,day);
  const peers=(table:string,fields:string)=>admin.from(table).select(fields).eq("teacher_id",teacher_id);
  const before=await peers("workplace_enrollments","id,revision,starts_on,ends_on,cancelled_at").order("id");
  expect(before.error).toBeNull();
  const common={names:[name],title:"Temporal preview is read-only"};
  const parity=async(path:string,tool:string,args:Record<string,unknown>)=>{
   const result=await page.request.post("/api/coaching/lesson-capture/"+path,{data:args});
   expect(result.status(),await result.text()).toBe(200);
   const website=await result.json();
   const mcp=await call(tool,args);
   expect(mcp.error).toBeUndefined();
   expect(mcp.data).toEqual(website);
   return website;
  };
  for(const kind of ["ended","future","cancelled"]){
   const workplaceId=places[kind];
   for(const dateFields of [{startsAt,durationMinutes:45},{localDate:day}]){
    const blocked=await parity("preview","ccp_lessons_capture_preview",{
     ...common,workplaceId,...dateFields,
    });
    expect(blocked).toMatchObject({canCommit:false,proposedSession:null,review:{writesPerformed:false},
     issues:[{code:"STUDENT_NOT_ENROLLED",input:name}]});
   }
   const slots=await parity("day","ccp_schedule_day_preview",{
    workplaceId,localDate:day,studentIds:[student_id],
   });
   expect(slots).toMatchObject({canUse:false,timing:null,writesPerformed:false,
    issues:[{code:"STUDENT_NOT_ENROLLED"}]});
  }
  // All is explicit: the effective venue wins over an ended, future and
  // cancelled relation rather than returning a false venue ambiguity.
  const ready=await parity("preview","ccp_lessons_capture_preview",{...common,workplaceId:null,startsAt,durationMinutes:45});
  expect(ready).toMatchObject({canCommit:true,issues:[],workplace:{id:places.covered},proposedSession:{startsAt,studentIds:[student_id]},review:{writesPerformed:false}});
  const weekly=await parity("preview","ccp_lessons_capture_preview",{...common,workplaceId:null,localDate:day});
  expect(weekly).toMatchObject({canCommit:false,proposedSession:null,workplace:{id:places.covered},review:{writesPerformed:false,existingBooking:{occurrence:{seriesId:booked.id,on:day}}}});
  const slots=await parity("day","ccp_schedule_day_preview",{workplaceId:places.covered,localDate:day,studentIds:[student_id]});
  expect(slots).toMatchObject({canUse:false,timing:{existingBooking:{occurrence:{seriesId:booked.id,on:day}}},writesPerformed:false});
  const after=await peers("workplace_enrollments","id,revision,starts_on,ends_on,cancelled_at").order("id");
  expect(after.error).toBeNull();
  expect(after.data).toEqual(before.data);
  const sessions=await peers("teaching_sessions","id");
  expect(sessions.error).toBeNull();
  expect(sessions.data).toEqual([]);
  const missing=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", workplaceId:places.future,studentId:student_id,
   title:common.title,startsAt,durationMinutes:45,idempotencyKey:randomUUID()});
  expect(missing.error).toBeDefined();
  const confirmed=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", workplaceId:places.covered,studentId:student_id,
   title:common.title,startsAt,durationMinutes:45,idempotencyKey:randomUUID()});
  expect(confirmed.error).toBeUndefined();
 });

isolatedTeacherTest("Calendar date rails span stacked lessons in both directions without booking",async({page,request,isolatedTeacher},info)=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students}=await setup(call);
 const date="2066-01-06";
 await createSlot(call,workplaceId,students[0],"09:00",date,45);
 await createSlot(call,workplaceId,students[1],"10:00",date,45);
 for(const [locale,theme,width] of [["en","dark",1440],["he","light",390],["ru","dark",320]] as const){
  await page.setViewportSize({width,height:910});
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
  await page.goto("/schedule?week="+date+"&view=agenda");
  await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  await page.addStyleTag({content:"html{font-size:125%!important}"});
  const day=page.locator('[data-calendar-date="'+date+'"]');
  await expect(day).toBeVisible();
  await expect(day.locator("[data-calendar-projection]")).toHaveCount(2);
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  expect(await day.evaluate(el=>Math.abs(el.clientHeight-el.querySelector("a")!.clientHeight))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const views=page.locator(".coach-toolbar nav");
  expect(await views.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  for(const time of await day.locator(".coach-session>bdi:first-child").all()){
   expect(await time.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
   await expect(time).toHaveCSS("white-space","nowrap");
  }
  const actions=day.locator(".ccp-calendar-row-actions button");
  await expect(actions).toHaveCount(2);
  for(const button of await actions.all()){
   await expect(button).toHaveAccessibleName(/.+/);
   await expect(button).toHaveText("");
   expect(await button.evaluate(el=>Math.min(el.clientHeight,el.clientWidth))).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({path:info.outputPath(locale+"-rail.png"),animations:"disabled",fullPage:true});
 }
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
});

isolatedTeacherTest("Calendar opens the target immediately but waits for its own private notes",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students}=await setup(call);
 const ids:string[]=[];
 for(const [index,time] of ["09:00","11:00"].entries()){
  const slot=await createSlot(call,workplaceId,students[index],time,localDate,45);
  ids.push(await materialize(page,call,{occurrence:{seriesId:slot.id,on:localDate,slotRevision:slot.updated_at}}));
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/schedule?week="+localDate+"&view=agenda");
 const panel=page.getByRole("dialog",{name:"Teaching session details"});
 const notes=(id:string)=>page.locator("#lesson-notes-"+id);
 const editor=panel.getByLabel(/Teacher-private note/);
 await notes(ids[0]).click();
 await editor.fill("Private draft for first learner");
 let release!:()=>void;
 const hold=new Promise<void>(resolve=>{release=resolve;});
 const path="/api/coaching/sessions/"+ids[1]+"/notes";
 await page.route(url=>url.pathname===path,async route=>{await hold;await route.continue();});
 const reading=page.waitForRequest(req=>new URL(req.url()).pathname===path);
 try{
  await notes(ids[1]).click();
  await reading;
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("status")).toBeVisible();
  await expect(panel.locator("textarea")).toHaveCount(0);
  await expect(panel.getByRole("button",{name:"Notes",exact:true})).toHaveAttribute("aria-pressed","true");
 }finally{release();}
 await expect(editor).toHaveValue("");
 await expect(panel.locator("select").first()).toHaveValue(students[1]);
});

isolatedTeacherTest("Calendar warms a read-only learner profile before the roster click",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const slot=await createSlot(call,workplaceId,students[0],"09:00",localDate,45);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.auth.signInWithPassword(isolatedTeacher);
 expect(auth.error).toBeNull();
 const dimensionCount=async()=>{
  const result=await db.from("skill_dimensions").select("id",{head:true,count:"exact"}).eq("teacher_id",auth.data.user!.id);
  expect(result.error).toBeNull();
  return result.count;
 };
 expect(await dimensionCount()).toBe(0);
 const path="/students/"+students[0];
 let reads=0;
 page.on("request",req=>{if(new URL(req.url()).pathname===path)reads++;});
 const full=page.waitForResponse(response=>new URL(response.url()).pathname===path&&
  response.request().headers().rsc==="1"&&!response.request().headers()["next-router-segment-prefetch"]&&response.ok());
 await page.goto("/schedule?week="+localDate+"&view=agenda");
 await page.locator('[data-calendar-projection="series-'+slot.id+'-'+localDate+'"] .coach-session').click();
 const learner=page.getByRole("dialog").getByRole("link",{name:names[0],exact:true});
 await expect(learner).toBeVisible();
 await full;
 // Require the actual profile and editing controls with the network path
 // blocked. A route tree or empty shell alone cannot satisfy this check.
 await page.route(url=>url.pathname===path,route=>route.abort());
 expect(await dimensionCount()).toBe(0);
 const warmed=reads;
 await learner.click();
 await expect(page.locator("[data-student-detail] h1 button")).toHaveText(names[0]);
 expect(reads).toBe(warmed);
 expect(await dimensionCount()).toBe(0);
 await page.locator('a[data-view-id="student-progress"]').click();
 await expect(page.locator("#student-progress .ccp-skills-overview")).toBeVisible();
 const dimensions=await call("ccp_skill_dimensions_list",{});
 expect(dimensions.error).toBeUndefined();
 expect(dimensions.data.length).toBeGreaterThan(0);
 expect(await dimensionCount()).toBe(dimensions.data.length);
});

isolatedTeacherTest("Calendar opens the roster immediately and honors a second selection while profiles are stalled",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const groupId=await createGroup(call,workplaceId,students);
 const slot=await createSlot(call,workplaceId,null,"16:00",localDate,60,localDate,groupId);
 await page.setViewportSize({width:1440,height:900});
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route(url=>students.some(id=>url.pathname==="/students/"+id),async route=>{
  await gate;
  await route.continue();
 });
 try{
  await page.goto("/schedule?week="+localDate+"&view=agenda");
  await page.locator('[data-calendar-projection="series-'+slot.id+'-'+localDate+'"] .coach-session').click();
  await page.getByRole("dialog").getByRole("link",{name:names[0],exact:true}).press("Enter");
  const preview=page.locator(".ccp-student-arrival");
  await expect(preview.locator("h1")).toHaveText(names[0]);
  await expect(preview.locator(".arrival-lesson")).toBeVisible();
  await expect(preview.locator("h1 button,input,textarea")).toHaveCount(0);
  await expect(preview.locator('a[href$="#student-journal"]')).toHaveAttribute("href","/students/"+students[0]+"#student-journal");
  await preview.locator(".ccp-student-link").filter({hasText:names[1]}).click({noWaitAfter:true});
  await expect(preview.locator("h1")).toHaveText(names[1]);
  await expect(preview.locator('a[href$="#student-journal"]')).toHaveAttribute("href","/students/"+students[1]+"#student-journal");
 }finally{release();}
 await expect(page.locator("[data-student-detail] h1 button")).toHaveText(names[1]);
 await expect(page).toHaveURL(new RegExp("/students/"+students[1]+"$"));
 await expect(page.locator(".ccp-student-arrival")).toHaveCount(0);
});

isolatedTeacherTest("Calendar opens the chosen profile section on a cold mobile visit",async({page,request,isolatedTeacher},info)=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const slot=await createSlot(call,workplaceId,students[0],"09:00",localDate,45);
 const path="/students/"+students[0];
 await page.emulateMedia({reducedMotion:"reduce"});
 for(const [locale,theme,width] of [["he","light",390],["ru","dark",320]] as const){
  await page.setViewportSize({width,height:844});
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.evaluate(theme=>localStorage.setItem("chesscoachpal-teacher-theme",theme),theme);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const matches=(url:URL)=>url.pathname===path;
  await page.route(matches,async route=>{await gate;await route.continue();});
  try{
   await page.goto("/schedule?week="+localDate+"&view=agenda");
   await expect(page.locator("html")).toHaveAttribute("lang",locale);
   await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
   await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
   await page.addStyleTag({content:"html{font-size:125%!important}"});
   await page.locator('[data-calendar-projection="series-'+slot.id+'-'+localDate+'"] .coach-session').click();
   await page.getByRole("dialog").getByRole("link",{name:names[0],exact:true}).click({noWaitAfter:true});
   const preview=page.locator(".ccp-student-arrival");
   await expect(preview.locator("h1")).toHaveText(names[0]);
   await expect(preview.locator(".arrival-lesson")).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
   await expect(page.locator('.ccp-mobile-nav [aria-current="page"]')).toHaveAttribute("href","/students");
   expect(await page.locator(".ccp-mobile-nav .ccp-nav-link > span").evaluateAll(labels=>labels.every(el=>el.scrollWidth<=el.clientWidth))).toBe(true);
   await page.screenshot({path:info.outputPath(locale+"-arrival.png"),animations:"disabled"});
   const journal=preview.locator('a[data-view-id="student-journal"]');
   await journal.click({noWaitAfter:true});
   await expect(journal).toHaveAttribute("aria-current","page");
  }finally{release();}
  await expect(page.locator("[data-student-detail] h1 button")).toHaveText(names[0]);
  await expect(page.locator("#student-journal")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(path+"#student-journal$"));
  await page.unroute(matches);
 }
});

isolatedTeacherTest("Home identifies projected learners without booking either occurrence",async({page,request,isolatedTeacher},info)=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students,names}=await setup(call);
 const slot=await createSlot(call,workplaceId,students[0],"10:00",localDate,45);
 await createSlot(call,workplaceId,students[1],"15:00",localDate,60);
 const path="/dashboard?agendaStart="+localDate;
 for(const [locale,width] of [["en",1440],["he",390],["ru",320]] as const){
  await page.setViewportSize({width,height:900});
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.goto(path);
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  if(width<500)await page.addStyleTag({content:"html{font-size:125%!important}"});
  const links=page.locator("[data-home-agenda] [data-projection=true] .ccp-agenda-link");
  await expect(links).toHaveCount(2);
  for(const i of [0,1]){
   await expect(links.nth(i).locator("strong")).toHaveText(names[i]);
   await expect(links.nth(i).locator(".coach-unbooked")).toBeVisible();
   await expect(links.nth(i)).toHaveAccessibleName(new RegExp(names[i]));
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:info.outputPath(locale+"-agenda.png"),animations:"disabled"});
 }
 await page.locator("[data-home-agenda] [data-projection=true] .ccp-agenda-link").first().click();
 await expect(page.locator('[data-calendar-projection="series-'+slot.id+'-'+localDate+'"] .coach-session')).toHaveAttribute("aria-pressed","true");
 await expect(page.getByRole("dialog").getByRole("link",{name:names[0],exact:true})).toBeVisible();
 expect((await call("ccp_sessions_list",{workplaceId})).data).toEqual([]);
});

isolatedTeacherTest("Calendar selection follows the inspected lesson and its local day across view changes",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {workplaceId,students}=await setup(call);
 const other="2060-01-07";
 const first=await createSlot(call,workplaceId,students[0],"10:00",localDate,45);
 const second=await createSlot(call,workplaceId,students[1],"10:00",other,45);
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/schedule?week="+other+"&view=week#calendar-detail-series-"+first.id+"-"+localDate);
 const selected=page.locator('.coach-day[aria-current="date"] time');
 await expect(selected).toHaveAttribute("datetime",localDate);
 await page.locator('[data-calendar-projection="series-'+second.id+'-'+other+'"] .coach-session').click();
 await expect(selected).toHaveAttribute("datetime",other);
 await page.locator('[data-calendar-projection="series-'+first.id+'-'+localDate+'"] .coach-session').click();
 await expect(selected).toHaveAttribute("datetime",localDate);
 await page.locator('[data-view-choice="day"]').click();
 await expect(page).toHaveURL(new RegExp("week="+localDate+"&view=day"));
 await expect(page.locator("[data-calendar-date]")).toHaveCount(1);
 await expect(selected).toHaveAttribute("datetime",localDate);
});
