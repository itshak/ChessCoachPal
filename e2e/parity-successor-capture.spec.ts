import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

// This exact suite runs against the successor installed on a disposable
// GitHub runner. The protected predecessor E2E suite is not suppressed.
test.skip(process.env.CCP_SUCCESSOR_BROWSER_TEST!=="1","Requires isolated successor schema");
test("successor: native completed group and scheduled archived recovery are atomic across website and MCP",async({page,request,browser,baseURL})=>{
 test.setTimeout(720000);
 const origin=new URL(baseURL!).origin;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||!/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
  throw Error("Only run against a disposable GitHub Supabase stack");
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 async function fixture(label:string){
  const email="successor-browser-"+randomUUID()+"@example.invalid";
  const password=randomUUID()+"-Aa123!";
  const result=await admin.auth.admin.createUser({email,password,email_confirm:true});
  expect(result.error).toBeNull();
  const id=result.data.user!.id;
  expect((await admin.from("teachers").insert({id,email,display_name:label,onboarding_tour_completed_at:new Date().toISOString()})).error).toBeNull();
  return {id,email,password};
 }

 const teacher=await fixture("Synthetic capture coach"),neighbor=await fixture("Synthetic foreign coach");
 const workplaceId=randomUUID(),studentId=randomUUID();
 expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:teacher.id,name:"Synthetic venue",timezone:"UTC",currency:"USD"})).error).toBeNull();
 expect((await admin.from("teacher_settings").upsert({teacher_id:teacher.id,timezone:"UTC"})).error).toBeNull();
 expect((await admin.from("students").insert({id:studentId,teacher_id:teacher.id,name:"Synthetic first learner"})).error).toBeNull();
 const day=new Date(Date.now()-4*86400000).toISOString().slice(0,10);
 expect((await admin.from("workplace_enrollments").insert({teacher_id:teacher.id,workplace_id:workplaceId,student_id:studentId,starts_on:day,source:"manual"})).error).toBeNull();
 const call=await delegatedTool(page,request,"coach:read coach:write",teacher);
 const otherContext=await browser.newContext({baseURL});
 try{
  const foreign=await delegatedTool(await otherContext.newPage(),request,"coach:read coach:write",neighbor);
  const location={kind:"online",delivery_mode:"video",label:"Synthetic video",address:null,remote_platform:"Test",meeting_url:null};

  // Ordinary group capture is one native transaction, with no assumed
  // instructor or participant duration when the coach has not observed it.
  const extraLearner=randomUUID(),returningLearner=randomUUID();
  for(const [id,name] of [[extraLearner,"Synthetic second learner"],[returningLearner,"Synthetic returning learner"]]){
   expect((await admin.from("students").insert({id,teacher_id:teacher.id,name})).error).toBeNull();
   expect((await admin.from("workplace_enrollments").insert({teacher_id:teacher.id,workplace_id:workplaceId,student_id:id,starts_on:day,source:"manual"})).error).toBeNull();
  }
  const groupStart=new Date(Date.now()-86400000).toISOString();
  const groupCapture={workplaceId,studentIds:[studentId,extraLearner],title:"Native mixed capture",
   startsAt:groupStart,durationMinutes:60,lessonNote:"Synthetic group notes",
   location,observations:{actualDuration:55,actualDurationOrigin:"teacher_observed"},
   attendance:[
    {studentId,status:"present",note:"Synthetic video observation",actualMode:"video",attendedMinutes:50,
     deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"},
    {studentId:extraLearner,status:"late",note:"Synthetic physical observation",actualMode:"in_person",attendedMinutes:30,
     deliveryOrigin:"teacher_observed",durationOrigin:"teacher_observed"},
   ],requestId:randomUUID(),confirmed:true};
  const groupEndpoint="/api/coaching/lesson-capture/completed";
  // One invalid participant must roll back the entire creation and close.
  const invalidGroup={...groupCapture,requestId:randomUUID(),attendance:[groupCapture.attendance[0],
   {...groupCapture.attendance[1],attendedMinutes:70}]};
  const invalidGroupResponse=await page.request.post(groupEndpoint,{headers:{origin},data:invalidGroup});
  expect(invalidGroupResponse.status(),await invalidGroupResponse.text()).toBe(409);
  expect((await admin.from("teaching_sessions").select("id").eq("teacher_id",teacher.id).eq("title",groupCapture.title)).data).toEqual([]);
  const grouped=await page.request.post(groupEndpoint,{headers:{origin},data:groupCapture});
  expect(grouped.status(),await grouped.text()).toBe(200);
  const groupReceipt=await grouped.json();
  expect(groupReceipt).toMatchObject({status:"completed",participantCount:2,plannedDurationMinutes:60,instructorMinutes:55,
   oneTransaction:true,replayed:false,session:{lesson_note:groupCapture.lessonNote}});
  const groupReplay=await call("ccp_lessons_capture_completed",groupCapture);
  expect(groupReplay.error).toBeUndefined();
  expect(groupReplay.data).toEqual({...groupReceipt,replayed:true});
  const {requestId,...groupNativeFields}=groupCapture;
  const native={...groupNativeFields,idempotencyKey:requestId,
   attendance:groupCapture.attendance.map(row=>({...row,expectedUpdatedAt:null}))};
  const nativeWeb=await page.request.post("/api/coaching/session.captureCompletedGroup",{headers:{origin},data:native});
  expect(nativeWeb.status(),await nativeWeb.text()).toBe(200);
  const nativeResult=await nativeWeb.json();
  expect(nativeResult).toMatchObject({session:{id:groupReceipt.sessionId},replayed:true});
  expect((await call("ccp_coaching_capture_completed_group",native)).data).toEqual(nativeResult);

  expect((await call("ccp_lessons_capture_completed",{...groupCapture,lessonNote:"Changed approval"})).error?.code).toBe("CONFLICT");
  const groupRegister=await call("ccp_session_attendance_list",{sessionId:groupReceipt.sessionId});
  expect(groupRegister.error).toBeUndefined();
  expect(groupRegister.data).toEqual(expect.arrayContaining([
   expect.objectContaining({studentId,actualMode:"video",attendedMinutes:50}),
   expect.objectContaining({studentId:extraLearner,actualMode:"in_person",attendedMinutes:30}),
  ]));
  expect((await foreign("ccp_lessons_capture_completed",{...groupCapture,requestId:randomUUID()})).error?.code).toBe("NOT_FOUND");
  const lifecycle=await call("ccp_students_lifecycle_preview",{studentId:returningLearner});
  expect(lifecycle.error).toBeUndefined();
  const archive=await call("ccp_students_lifecycle_commit",{studentId:returningLearner,mode:"archive",
   expectedUpdatedAt:lifecycle.data.expectedUpdatedAt,selectedWorkplaceIds:[],requestId:randomUUID(),
   reason:"Synthetic teacher reviewed archive",confirmed:true});
  expect(archive.error).toBeUndefined();
  const recovery={workplaceId,studentIds:[returningLearner],title:"Synthetic returning lesson",
   startsAt:new Date(Date.now()+14*86400000).toISOString(),durationMinutes:45,lessonNote:"Preserve approved recovery note"};
  const recoveryPreview=await call("ccp_lessons_archived_recovery_preview",recovery);
  expect(recoveryPreview.error).toBeUndefined();
  expect(recoveryPreview.data.canCommit).toBe(true);
  expect((await call("ccp_students_lifecycle_preview",{studentId:returningLearner})).data.archived).toBe(true);
  const recoveryApproval={...recoveryPreview.data.proposedCommit,requestId:randomUUID(),
   reason:"Synthetic teacher reviewed this learner and exact lesson",confirmed:true};
  const recovered=await page.request.post("/api/coaching/lesson-capture/recovery/commit",{headers:{origin},data:recoveryApproval});
  expect(recovered.status(),await recovered.text()).toBe(200);
  const recoveryReceipt=await recovered.json();
  expect(recoveryReceipt).toMatchObject({student_id:returningLearner,status:"scheduled",lesson_note:recovery.lessonNote,
   reactivatedStudentIds:[returningLearner],reactivatedCount:1,replayed:false});
  expect((await call("ccp_lessons_archived_recovery_commit",recoveryApproval)).data).toEqual({...recoveryReceipt,replayed:true});
  expect((await call("ccp_students_lifecycle_preview",{studentId:returningLearner})).data.archived).toBe(false);
  const recoveryRead=await call("ccp_session_attendance_list",{sessionId:recoveryReceipt.id});
  expect(recoveryRead.data).toMatchObject([{studentId:returningLearner,status:"unmarked"}]);

 }finally{await otherContext.close();}
});
