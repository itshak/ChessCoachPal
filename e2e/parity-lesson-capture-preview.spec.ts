import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { delegatedTool, type TestMcpReply} from "./helpers/delegated-mcp";
import { isolatedTeacherTest } from "./helpers/isolated-teacher";

const suffix = () => randomUUID().slice(0, 8);
type Call = (name:string,args:Record<string,unknown>)=>Promise<TestMcpReply>;

async function teacherFixture(call:Call) {
  const tag=suffix();
  const workplace=await call("ccp_workplaces_create",{
    name:"Preview club "+tag,timezone:"Asia/Jerusalem",currency:"ILS",locale:"he",
    policy:{},idempotencyKey:randomUUID(),
  });
  expect(workplace.error).toBeUndefined();
  const workplaceId=workplace.data.entityId as string;
  const names=["שושנה לוי "+tag,"David synthetic "+tag,"Leah synthetic "+tag];
  const ids:string[]=[];
  for(const name of names){
    const result=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
    expect(result.error).toBeUndefined();
    const id=result.data.entityId as string;
    ids.push(id);
    const enrolled=await call("ccp_workplaces_enroll",{
      workplaceId,studentId:id,idempotencyKey:randomUUID(),
    });
    expect(enrolled.error).toBeUndefined();
  }
  return {tag,names,ids,workplaceId};
}

isolatedTeacherTest("PARITY:PARITY-conversational-preview-exact-hebrew-alias-and-confirmed-session",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const {tag,names,ids,workplaceId}=await teacherFixture(call);
  const alias="Shoshi "+tag;
  const patched=await page.request.put("/api/students/"+ids[0],{
    data:{nameAliases:[alias]},
  });
  expect(patched.status(),await patched.text()).toBe(200);
  // A name and its alias can both resolve successfully, but never count
  // as two learners in a proposed group roster. Explain the identity clearly.
  const duplicate=await call("ccp_students_resolve",{names:[alias,names[0]]});
  expect(duplicate.error).toBeUndefined();
  expect(duplicate.data.resolutions.map((r:{studentId:string})=>r.studentId))
    .toEqual([ids[0],ids[0]]);
  expect(duplicate.data.allResolved).toBe(false);
  expect(duplicate.data.studentIds).toEqual([]);
  expect(duplicate.data.matchedStudentIds).toEqual([ids[0]]);
  expect(duplicate.data.issues[0]).toMatchObject({
    code:"DUPLICATE_STUDENT",inputs:[alias,names[0]],
    candidates:[{id:ids[0],name:names[0]}],
  });
  expect(duplicate.data.issues[0].message).toContain("not duplicate student records");

  // Each fixture owns its calendar, so no random interval can overlap
  // another scenario or an existing projected recurrence.
  const day="2058-02-01T10:00:00.000Z";
  const payload={names:[alias,names[1],names[2]],workplaceId,
    title:"Chess endgames "+tag,startsAt:day,durationMinutes:90,
    lessonNote:"Lucena chapter — comprehension unknown"};
  const fromWeb=await page.request.post("/api/coaching/lesson-capture/preview",{
    data:payload,
  });
  expect(fromWeb.status(),await fromWeb.text()).toBe(200);
  const preview=await fromWeb.json();
  expect(preview.issues,JSON.stringify(preview.issues)).toEqual([]);
  expect(preview.canCommit).toBe(true);
  expect(preview.resolutions.map((r:{studentId:string})=>r.studentId))
    .toEqual(ids);
  expect(preview.proposedSession).toMatchObject({
    workplaceId,studentIds:ids,durationMinutes:90,
    lessonNote:payload.lessonNote,
  });
  expect(preview.review.writesPerformed).toBe(false);
  expect(preview.review.attendance).toBe("unmarked");
  const fromMcp=await call("ccp_lessons_capture_preview",payload);
  expect(fromMcp.error).toBeUndefined();
  expect(fromMcp.data).toEqual(preview);
  // The agent may omit a workplace only when the same three learners have
  // exactly one common current enrollment; both adapters must agree.
  const {workplaceId:omitted,...withoutWorkplace}=payload;
  void omitted;
  const inferredWeb=await page.request.post("/api/coaching/lesson-capture/preview",{
    data:withoutWorkplace,
  });
  expect(inferredWeb.status(),await inferredWeb.text()).toBe(200);
  const inferredMcp=await call("ccp_lessons_capture_preview",withoutWorkplace);
  expect(inferredMcp.error).toBeUndefined();
  expect(inferredMcp.data).toEqual(await inferredWeb.json());
  expect(inferredMcp.data.canCommit).toBe(true);
  expect(inferredMcp.data.workplace.id).toBe(workplaceId);
  const beforeCommit=await call("ccp_sessions_list",{query:payload.title,workplaceId});
  expect(beforeCommit.error).toBeUndefined();
  expect((beforeCommit.data as Array<{title:string}>)
    .filter(row=>row.title===payload.title)).toHaveLength(0);

  // Preview did not persist anything. Confirm through the existing one-session
  // transaction and read the frozen roster using the other transport.
  const idempotencyKey=randomUUID();
  const confirmed=await call("ccp_sessions_ad_hoc_create",{
    ...preview.proposedSession,idempotencyKey,confirmed:true,
  });
  expect(confirmed.error).toBeUndefined();
  const sessionId=confirmed.data.session.id as string;
  expect(sessionId).toBeTruthy();
  expect(confirmed.data.session.duration_minutes).toBe(90);
  expect(confirmed.data.session.status).toBe("scheduled");

  const roster=await page.request.post("/api/agent/v1",{
    data:{action:"sessions.participants",sessionId},
  });
  expect(roster.status(),await roster.text()).toBe(200);
  expect((await roster.json()).data.map((r:{student_id:string})=>r.student_id).sort())
    .toEqual([...ids].sort());

  const attendance=await call("ccp_attendance_preview",{sessionId});
  expect(attendance.error).toBeUndefined();
  expect(attendance.data.attendance).toHaveLength(3);
  expect(attendance.data.attendance.every((r:{status:string})=>r.status==="unmarked"))
    .toBe(true);

  const replay=await page.request.post("/api/agent/v1",{
    data:{action:"sessions.createAdHoc",
      ...preview.proposedSession,idempotencyKey,confirmed:true},
  });
  expect(replay.status(),await replay.text()).toBe(200);
  expect((await replay.json()).data.session.id).toBe(sessionId);
  const afterReplay=await call("ccp_sessions_details",{sessionId});
  expect(afterReplay.error).toBeUndefined();
  expect(afterReplay.data.id).toBe(sessionId);
  expect(afterReplay.data.duration_minutes).toBe(90);
  const changedReplay=await call("ccp_sessions_ad_hoc_create",{
    ...preview.proposedSession,title:"Different lesson",idempotencyKey,confirmed:true,
  });
  expect(changedReplay.error?.code).toBe("CONFLICT");
  // Isolation must not remove conflict coverage: the exact saved lesson
  // now occupies this interval and both previews must fail closed.
  const conflictWeb=await page.request.post("/api/coaching/lesson-capture/preview",{data:payload});
  expect(conflictWeb.status(),await conflictWeb.text()).toBe(200);
  const conflict=await conflictWeb.json();
  expect(conflict).toMatchObject({canCommit:false,proposedSession:null,review:{writesPerformed:false}});
  expect(conflict.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({code:"SCHEDULE_CONFLICT",candidates:expect.arrayContaining([
      {id:sessionId,name:payload.title},
    ])}),
  ]));
  const conflictMcp=await call("ccp_lessons_capture_preview",payload);
  expect(conflictMcp.error).toBeUndefined();
  expect(conflictMcp.data).toEqual(conflict);
  const preserved=await call("ccp_sessions_list",{query:payload.title,workplaceId});
  expect(preserved.error).toBeUndefined();
  expect(preserved.data.filter((r:{id:string;title:string})=>r.title===payload.title)).toEqual([
    expect.objectContaining({id:sessionId,title:payload.title}),
  ]);

});

isolatedTeacherTest("PARITY:PARITY-conversational-preview-fails-closed-for-missing-duplicate-ambiguous-and-foreign-enrollment",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const {tag,names,ids,workplaceId}=await teacherFixture(call);
  const shared="Shared synthetic nickname "+tag;
  for(const id of ids.slice(0,2)){
    const response=await page.request.put("/api/students/"+id,{
      data:{nameAliases:[shared]},
    });
    expect(response.status(),await response.text()).toBe(200);
  }
  const common={
    workplaceId,title:"Identity review "+tag,
    startsAt:"2059-02-02T13:00:00+02:00",durationMinutes:75,lessonNote:"",
  };
  const invalidCases=[
    {names:[shared,names[2]],code:"AMBIGUOUS_STUDENT"},
    {names:[names[0],names[0]],code:"DUPLICATE_STUDENT"},
    {names:["Unknown synthetic "+tag,names[2]],code:"NOT_FOUND"},
  ];
  for(const testCase of invalidCases){
    const payload={...common,names:testCase.names};
    const web=await page.request.post("/api/coaching/lesson-capture/preview",{data:payload});
    expect(web.status(),await web.text()).toBe(200);
    const preview=await web.json();
    expect(preview.canCommit).toBe(false);
    expect(preview.proposedSession).toBeNull();
    expect(preview.issues.map((i:{code:string})=>i.code)).toContain(testCase.code);
    expect(preview.review).toMatchObject({
      captureState:"learner_review_required",previewOnly:true,
      unresolvedInputs:testCase.code==="DUPLICATE_STUDENT"?0:1,
      duplicateReference:testCase.code==="DUPLICATE_STUDENT",writesPerformed:false,
    });
    expect(preview.review.nextStep).toContain("Do not call a write tool");
    const mcp=await call("ccp_lessons_capture_preview",payload);
    expect(mcp.error).toBeUndefined();
    expect(mcp.data).toEqual(preview);
  }
  await page.setViewportSize({width:320,height:780});
  await page.goto("/coaching#lesson-capture");
  const capture=page.getByRole("region",{name:"Multi-student lesson capture"});
  const study=capture.getByRole("button",{name:/Lichess/});
  await expect(study).toHaveAttribute("aria-expanded","false");
  await study.focus();
  await page.keyboard.press("Enter");
  const studyId=capture.getByLabel("Lichess study ID (alternative to title)");
  await studyId.fill("test9876");
  await page.keyboard.press("Escape");
  await expect(study).toBeFocused();
  await expect(study).toContainText("test9876");
  await page.keyboard.press("Enter");
  await expect(studyId).toHaveValue("test9876");
  await studyId.clear();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await capture.getByLabel("Workplace / time zone").selectOption(workplaceId);
  await capture.getByLabel("Student names, one per line (1–50)").fill(shared+"\n"+names[2]);
  await capture.getByLabel("Lesson title").fill(common.title);
  await capture.getByLabel("Start time in workplace time zone").fill("2059-02-02T13:00");
  await capture.getByRole("button",{name:"Preview only"}).click();
  const review=capture.getByRole("region",{name:"Current capture review"});
  await expect(review.getByText("Learner details need review. Unresolved entries: 1.")).toBeVisible();
  await review.getByRole("button",{name:"Go to learner details"}).focus();
  await page.keyboard.press("Enter");
  const choice=capture.getByLabel("Choose learner for "+shared+" (entry 1)");
  await expect(choice).toBeFocused();
  await choice.selectOption(ids[0]);
  await capture.getByRole("button",{name:"Verify selected learners"}).click();
  await expect(review.getByText("This capture is waiting for your confirmation.")).toBeVisible();
  expect(((await call("ccp_sessions_list",{query:common.title,workplaceId})).data as Array<{title:string}>)
    .some(row=>row.title===common.title)).toBe(false);
  const foreignWorkplace=await call("ccp_lessons_capture_preview",{
    ...common,workplaceId:randomUUID(),names:[names[0],names[2]],
  });
  expect(foreignWorkplace.data.canCommit).toBe(false);
  expect(foreignWorkplace.data.issues.some((i:{code:string})=>
    i.code==="WORKPLACE_NOT_FOUND")).toBe(true);

  const second=await call("ccp_workplaces_create",{
    name:"Second club "+tag,timezone:"UTC",currency:"USD",
    locale:"en",policy:{},idempotencyKey:randomUUID(),
  });
  expect(second.error).toBeUndefined();
  const secondId=second.data.entityId as string;
  for(const studentId of [ids[0],ids[2]]){
    expect((await call("ccp_workplaces_enroll",{
      workplaceId:secondId,studentId,idempotencyKey:randomUUID(),
    })).error).toBeUndefined();
  }
  const ambiguous=await call("ccp_lessons_capture_preview",{
    names:[names[0],names[2]],title:common.title,
    startsAt:common.startsAt,durationMinutes:common.durationMinutes,lessonNote:"",
  });
  expect(ambiguous.error).toBeUndefined();
  expect(ambiguous.data.canCommit).toBe(false);
  expect(ambiguous.data.issues.some((i:{code:string})=>i.code==="AMBIGUOUS_WORKPLACE"))
    .toBe(true);
  const incorrectEnrollment=await call("ccp_lessons_capture_preview",{
    ...common,workplaceId:secondId,names:[names[0],names[1]],
  });
  expect(incorrectEnrollment.data.canCommit).toBe(false);
  expect(incorrectEnrollment.data.issues.some((i:{code:string})=>
    i.code==="STUDENT_NOT_ENROLLED")).toBe(true);
});

isolatedTeacherTest("PARITY:PARITY-archived-exact-lesson-candidate-is-clarification-not-not-found",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const {names,ids,workplaceId,tag}=await teacherFixture(call);
  const archivePreview=await call("ccp_students_lifecycle_preview",{studentId:ids[0]});
  expect(archivePreview.error).toBeUndefined();
  expect(archivePreview.data.canArchive).toBe(true);
  const archive=await call("ccp_students_lifecycle_commit",{
    studentId:ids[0],mode:"archive",
    expectedUpdatedAt:archivePreview.data.expectedUpdatedAt,
    selectedWorkplaceIds:[],requestId:randomUUID(),confirmed:true,
    reason:"Teacher reviewed learner archive before archived lesson recovery test",
  });
  expect(archive.error).toBeUndefined();
  expect(archive.data.archived).toBe(true);

  const payload={names:[names[0],names[1]],workplaceId,
    title:"Archived recovery preview "+tag,
    startsAt:"2059-03-05T13:00:00+02:00",durationMinutes:60,lessonNote:""};
  const web=await page.request.post("/api/coaching/lesson-capture/preview",{data:payload});
  expect(web.status(),await web.text()).toBe(200);
  const preview=await web.json();
  expect(preview.canCommit).toBe(false);
  expect(preview.proposedSession).toBeNull();
  expect(preview.resolutions[0]).toMatchObject({
    input:names[0],studentId:ids[0],status:"archived",archived:true,
  });
  expect(preview.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({
      code:"ARCHIVED_STUDENT_CONFIRMATION_REQUIRED",input:names[0],
      candidates:[{id:ids[0],name:names[0],archived:true}],
    }),
  ]));
  expect(preview.issues.some((issue:{code:string})=>issue.code==="NOT_FOUND"))
    .toBe(false);
  expect(preview.review.writesPerformed).toBe(false);
  const mcp=await call("ccp_lessons_capture_preview",payload);
  expect(mcp.error).toBeUndefined();
  expect(mcp.data).toEqual(preview);
  // The ordinary active-roster resolver deliberately remains active-only.
  const activeOnly=await call("ccp_students_resolve",{names:[names[0]]});
  expect(activeOnly.error).toBeUndefined();
  expect(activeOnly.data.issues[0].code).toBe("NOT_FOUND");
  const lookup={names:[names[0]],includeArchived:true};
  const archivedLookup=await call("ccp_students_resolve",lookup);
  expect(archivedLookup.error).toBeUndefined();
  const lookupResponse=await page.request.post("/api/students/resolve",{data:lookup});
  expect(lookupResponse.status()).toBe(200);
  expect(await lookupResponse.json()).toEqual(archivedLookup.data);
  expect(archivedLookup.data.resolutions[0]).toMatchObject({studentId:ids[0],status:"archived",archived:true});
  const after=await call("ccp_students_lifecycle_preview",{studentId:ids[0]});
  expect(after.error).toBeUndefined();
  expect(after.data.archived).toBe(true);
  const sessions=await call("ccp_sessions_list",{query:payload.title,workplaceId});
  expect(sessions.error).toBeUndefined();
  expect(sessions.data.filter((s:{title:string})=>s.title===payload.title)).toHaveLength(0);
});

isolatedTeacherTest("PARITY: exact student resolution localizes human hints without changing owned IDs or outcomes",async({
 page,request,isolatedTeacher,
})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const {tag,names,ids}=await teacherFixture(call);
 const shared="Общий псевдоним "+tag,first="Шошана "+tag;
 for(const [index,aliases] of [[0,[shared,first]],[1,[shared]]] as const){
  const adjusted=await page.request.put("/api/students/"+ids[index],{data:{nameAliases:aliases}});
  expect(adjusted.status()).toBe(200);
 }
 const payload={names:[shared,first,names[0],"לא רשום "+tag]};
 const endpoint="/api/students/resolve";
 const defaultWeb=await page.request.post(endpoint,{data:payload});
 expect(defaultWeb.status()).toBe(200);
 expect(defaultWeb.headers()["cache-control"]).toBe("no-store");
 const defaultResult=await defaultWeb.json();
 const defaultMcp=await call("ccp_students_resolve",payload);
 expect(defaultMcp.error).toBeUndefined();
 expect(defaultMcp.data).toEqual(defaultResult);
 expect(defaultResult).toMatchObject({allResolved:false,studentIds:[],matchedStudentIds:[ids[0]]});
 expect(defaultResult.issues.map((i:{code:string})=>i.code).sort()).toEqual(
  ["AMBIGUOUS_STUDENT","DUPLICATE_STUDENT","NOT_FOUND"]);
 expect(defaultResult.issues.find((i:{code:string})=>i.code==="AMBIGUOUS_STUDENT").candidates)
  .toEqual(expect.arrayContaining([{id:ids[0],name:names[0]},{id:ids[1],name:names[1]}]));
 const hints={
  en:["More than one learner","same learner","No active learner"],
  he:["יותר מתלמיד אחד","לאותו תלמיד","לא נמצא תלמיד פעיל"],
  ru:["несколько учеников","одному ученику","Нет активных учеников"],
 } as const;
 for(const outputLocale of ["en","he","ru"] as const){
  const input={...payload,outputLocale};
  const response=await page.request.post(endpoint,{data:input});
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const result=await response.json();
  const fromMcp=await call("ccp_students_resolve",input);
  expect(fromMcp.error).toBeUndefined();
  expect(fromMcp.data).toEqual(result);
  const hintsByCode=new Map<string,string>(result.issues.map((i:{code:string;displayMessage:string})=>[i.code,i.displayMessage]));
  for(const [i,code] of ["AMBIGUOUS_STUDENT","DUPLICATE_STUDENT","NOT_FOUND"].entries())
   expect(hintsByCode.get(code)).toContain(hints[outputLocale][i]);
  const issues=result.issues.map(({displayMessage,...issue}:{[key:string]:unknown})=>{
   expect(typeof displayMessage).toBe("string");
   return issue;
  });
  expect({...result,issues}).toEqual(defaultResult);
 }
 const invalid={...payload,outputLocale:"es"};
 const invalidWeb=await page.request.post(endpoint,{data:invalid});
 expect(invalidWeb.status()).toBe(400);
 expect(await invalidWeb.json()).toMatchObject({code:"VALIDATION_ERROR"});
 expect((await call("ccp_students_resolve",invalid)).error?.code).toBe("VALIDATION_ERROR");
 expect((await call("ccp_students_resolve",payload)).data).toEqual(defaultResult);
 const resolved=await call("ccp_students_resolve",{names:[first],outputLocale:"ru"});
 expect(resolved.data).toMatchObject({allResolved:true,studentIds:[ids[0]],issues:[]});
});
