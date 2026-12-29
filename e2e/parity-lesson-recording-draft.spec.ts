import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");

test("PARITY: candidate saved recording draft resumes after reload and is consumed only by confirmed completion",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const tools=new Set((await call.listTools()).map(t=>t.name));
 for(const name of ["ccp_lesson_recording_draft_read","ccp_lesson_recording_draft_save","ccp_lesson_recording_draft_discard"])expect(tools.has(name),name).toBe(true);
 const learner=await call("ccp_students_create",{name:"Synthetic draft learner",idempotencyKey:randomUUID()});
 expect(learner.error).toBeUndefined();const studentId=learner.data.entityId;
 const made=await call("ccp_sessions_create",{workplaceId:null,studentId,groupId:null,adHocStudents:null,location:null,
  durationResolution:"specified",confirmed:true,title:"Synthetic draft recording",startsAt:"2024-02-01T10:00:00Z",durationMinutes:30,idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();const lesson=made.data.session;
 const read=()=>call("ccp_lesson_recording_draft_read",{sessionId:lesson.id,confirmedPrivate:true});
 async function post(action:string,input:object){
  const res=await page.request.post("/api/coaching/lesson-recording-draft",{data:{action,input}});
  expect(res.status(),await res.text()).toBe(200);return res.json();
 }
 const initialRoster=await call("ccp_sessions_roster_preview",{sessionId:lesson.id});
 expect(initialRoster.error).toBeUndefined();
 await page.goto("/coaching/lessons/"+lesson.id);
 const record=page.locator('a[href^="/coaching?recordSession='+lesson.id+'&"]');
 await expect(record).toBeVisible();
 await record.click();
 await expect(page).toHaveURL(u=>u.pathname==="/coaching"&&u.searchParams.get("recordSession")===lesson.id);
 const panel=page.getByRole("region",{name:"Complete coaching lesson"});
 const draft=panel.getByRole("region",{name:"Saved recording draft"});
 const note=panel.locator('[data-roster-student-id="'+studentId+'"]').getByRole("textbox");
 await note.fill("Synthetic unfinished learner note");
 await draft.getByRole("button",{name:"Save draft",exact:true}).click();
 await expect(panel.getByText("Draft saved. No lesson evidence has been committed.",{exact:true})).toBeVisible();
 const saved=await read();expect(saved.error).toBeUndefined();
 expect(saved.data).toMatchObject({sessionId:lesson.id,revision:1,state:"ready",privatePayload:{attendance:[{studentId,status:"",note:"Synthetic unfinished learner note",expectedUpdatedAt:null}],guideIndex:0}});
 expect((await call("ccp_sessions_roster_preview",{sessionId:lesson.id})).data).toEqual(initialRoster.data);
 expect(await post("read",{sessionId:lesson.id,confirmedPrivate:true})).toEqual(saved.data);
 await page.reload();
 await draft.getByRole("button",{name:"Resume draft",exact:true}).click();
 await expect(note).toHaveValue("Synthetic unfinished learner note");
 await expect(panel.getByRole("button",{name:"Review recording",exact:true})).toBeDisabled();
 await panel.getByRole("button",{name:"Present",exact:true}).click();
 await panel.getByRole("button",{name:"Review recording",exact:true}).click();
 await expect(panel.getByRole("button",{name:"Complete lesson",exact:true})).toBeDisabled();
 await draft.getByRole("button",{name:"Save draft",exact:true}).click();
 await expect(panel.getByText("Draft saved. No lesson evidence has been committed.",{exact:true})).toBeVisible();
 const second=await read();expect(second.data).toMatchObject({revision:2,state:"ready",privatePayload:{attendance:[{studentId,status:"present"}],guideIndex:1}});
 const update={sessionId:lesson.id,expectedRevision:2,sourceUpdatedAt:lesson.updated_at,privatePayload:{...second.data.privatePayload,lessonNote:"Synthetic MCP checkpoint"},requestId:randomUUID(),confirmed:true};
 const model=await call("ccp_lesson_recording_draft_save",update);expect(model.error).toBeUndefined();
 expect(model.data).toMatchObject({revision:3,cleared:false,replayed:false});
 expect(await post("save",update)).toEqual({...model.data,replayed:true});
 const stale=await call("ccp_lesson_recording_draft_save",{...update,requestId:randomUUID()});expect(stale.error?.code).toBe("STALE_REVISION");
 const backup=await page.request.get("/api/settings/export");expect(backup.status(),await backup.text()).toBe(200);
 expect((await backup.json()).tables.lesson_recording_drafts[0].private_payload.lessonNote).toBe(update.privatePayload.lessonNote);
 const redacted=await call("ccp_settings_export",{confirmed:true});expect(redacted.error).toBeUndefined();
 expect(redacted.data.export.tables.lesson_recording_drafts[0]).not.toHaveProperty("private_payload");
 const discard={sessionId:lesson.id,expectedRevision:3,requestId:randomUUID(),confirmed:true};
 const discarded=await call("ccp_lesson_recording_draft_discard",discard);expect(discarded.error).toBeUndefined();
 expect(await post("discard",discard)).toEqual({...discarded.data,replayed:true});
 expect((await read()).data).toMatchObject({revision:4,state:"empty",privatePayload:null});
 const finalDraft=await call("ccp_lesson_recording_draft_save",{...update,expectedRevision:4,requestId:randomUUID()});
 expect(finalDraft.error).toBeUndefined();
 expect((await call("ccp_sessions_roster_preview",{sessionId:lesson.id})).data).toEqual(initialRoster.data);
 const complete=await call("ccp_sessions_complete",{sessionId:lesson.id,expectedUpdatedAt:lesson.updated_at,confirmed:true,
  attendance:[{studentId,status:"present",note:"Reviewed final observation",expectedUpdatedAt:null}],idempotencyKey:randomUUID()});
 expect(complete.error).toBeUndefined();
 expect((await read()).data).toMatchObject({revision:6,state:"empty",privatePayload:null});
});
