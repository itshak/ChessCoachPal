import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
test.skip(process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE!=="true","Inactive schema candidate");

test("PARITY: multiple materials and separate learner observations resume and commit atomically",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const previewTool="ccp_daily_lesson_complete_with_materials_preview",commitTool="ccp_daily_lesson_complete_with_materials_commit";
 const available=new Set((await call.listTools()).map(t=>t.name));
 expect(available.has(previewTool)).toBe(true);expect(available.has(commitTool)).toBe(true);
 const learner=await call("ccp_students_create",{name:"Synthetic material learner",idempotencyKey:randomUUID()});
 expect(learner.error).toBeUndefined();const studentId=learner.data.entityId;
 const made=await call("ccp_sessions_create",{workplaceId:null,studentId,groupId:null,adHocStudents:null,location:null,
  durationResolution:"specified",confirmed:true,title:"Synthetic two-material lesson",startsAt:"2024-03-01T10:00:00Z",durationMinutes:30,idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();const lesson=made.data.session;
 const selections=[];
 for(const [title,note] of [["Synthetic Lucena material","Understood the bridge"],["Synthetic Philidor material","Needs more defensive practice"]]){
  const result=await call("ccp_learning_materials_create",{kind:"external_link",title,sourceUrl:"https://example.invalid/"+randomUUID(),details:{},requestId:randomUUID()});
  expect(result.error).toBeUndefined();selections.push({title,materialId:result.data.material.id as string,learners:[{studentId,note}]});
 }
 const initial=await call("ccp_sessions_roster_preview",{sessionId:lesson.id});
 expect(initial.error).toBeUndefined();
 await page.goto("/coaching/lessons/"+lesson.id);
 await page.locator('a[href^="/coaching?recordSession='+lesson.id+'&"]').click();
 await expect(page).toHaveURL(u=>u.pathname==="/coaching"&&u.searchParams.get("recordSession")===lesson.id);
 const panel=page.getByRole("region",{name:"Complete coaching lesson"});
 await panel.getByRole("button",{name:"Present",exact:true}).click();
 await panel.getByRole("button",{name:"Review recording",exact:true}).click();
 for(const m of selections){
  await panel.getByRole("textbox",{name:"Search active materials by title"}).fill(m.title);
  await panel.getByRole("button",{name:"Find materials",exact:true}).click();
  await panel.getByRole("combobox",{name:"Existing material",exact:true}).selectOption(m.materialId);
  await panel.getByRole("button",{name:"Add material",exact:true}).click();
  const card=panel.locator('[data-recording-material="'+m.materialId+'"]');
  await card.getByRole("checkbox",{name:"Synthetic material learner"}).check();
  await card.getByRole("textbox",{name:"Observation for Synthetic material learner"}).fill(m.learners[0].note);
 }
 const draft=panel.getByRole("region",{name:"Saved recording draft"});
 await draft.getByRole("button",{name:"Save draft",exact:true}).click();
 await expect(panel.getByText("Draft saved. No lesson evidence has been committed.",{exact:true})).toBeVisible();
 const saved=await call("ccp_lesson_recording_draft_read",{sessionId:lesson.id,confirmedPrivate:true});
 expect(saved.error).toBeUndefined();
 expect(saved.data.privatePayload.materials).toEqual(selections.map(({materialId,learners})=>({materialId,learners})));
 expect((await call("ccp_sessions_roster_preview",{sessionId:lesson.id})).data).toEqual(initial.data);
 await page.reload();await draft.getByRole("button",{name:"Resume draft",exact:true}).click();
 for(const m of selections)await expect(panel.locator('[data-recording-material="'+m.materialId+'"]').getByRole("textbox")).toHaveValue(m.learners[0].note);
 const api="/api/coaching/lesson-completion/materials";
 const previewPromise=page.waitForResponse(res=>res.url().endsWith(api)&&res.request().postDataJSON()?.action==="previewMaterials");
 await panel.getByRole("button",{name:"Review lesson and taught materials",exact:true}).click();
 const preview=await previewPromise;expect(preview.status(),await preview.text()).toBe(200);
 const reviewed=await preview.json();
 const {workplaceId,occurredOn,materials,...common}=reviewed.proposed;
 const remote=await call(previewTool,{...common,materials:materials.map(({materialId,learners}:{materialId:string;learners:unknown})=>({materialId,learners}))});
 expect(remote.error).toBeUndefined();expect(remote.data).toEqual(reviewed);
 expect(reviewed.materials).toHaveLength(2);
 const stale=await call(commitTool,{...reviewed.proposed,materials:reviewed.proposed.materials.map((m:Record<string,unknown>,i:number)=>i?{...m,contentRevision:"999"}:m),requestId:randomUUID(),confirmed:true});
 expect(stale.error?.code).toBe("STALE_REVISION");
 expect((await call("ccp_sessions_roster_preview",{sessionId:lesson.id})).data).toEqual(initial.data);
 const submit=panel.getByRole("button",{name:"Complete lesson and save materials",exact:true});
 await expect(submit).toBeDisabled();
 await panel.getByRole("checkbox",{name:"I approve these exact attendance decisions, notes and selected taught materials."}).check();
 const receiptPromise=page.waitForResponse(res=>res.url().endsWith(api)&&res.request().postDataJSON()?.action==="commitMaterials");
 await submit.click();const response=await receiptPromise;expect(response.status(),await response.text()).toBe(200);
 const receipt=await response.json();expect(receipt).toMatchObject({sessionId:lesson.id,status:"completed",attendanceCount:1,oneTransaction:true,inferredMastery:false,replayed:false});
 const {action,...approved}=response.request().postDataJSON();
 expect(action).toBe("commitMaterials");
 const replay=await call(commitTool,approved);expect(replay.error).toBeUndefined();expect(replay.data).toEqual({...receipt,replayed:true});
 const backup=await page.request.get("/api/settings/export");expect(backup.status(),await backup.text()).toBe(200);
 const exact=await backup.json();
 const evidence=exact.tables.material_teaching_evidence.filter((e:{session_id:string})=>e.session_id===lesson.id);
 expect(evidence).toHaveLength(2);
 for(const m of selections)expect(evidence.find((e:{material_id:string})=>e.material_id===m.materialId)).toMatchObject({student_id:studentId,note:m.learners[0].note,stage:"taught",material_content_revision:1,content_revision_origin:"pinned"});
 expect(exact.tables.material_links.filter((e:{session_id:string})=>e.session_id===lesson.id)).toHaveLength(2);
 expect((await call("ccp_lesson_recording_draft_read",{sessionId:lesson.id,confirmedPrivate:true})).data).toMatchObject({state:"empty",privatePayload:null});
});
