import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {reviewedJoin} from "./helpers/native-membership";
import {randomUUID} from "node:crypto";
import {expect,test,type Page} from "@playwright/test";
import {delegatedTool, type TestMcpReply} from "./helpers/delegated-mcp";

type Tool=(name:string,args:Record<string,unknown>)=>Promise<{
 data?:TestMcpReply["data"];error?:{code:string;message:string};
}>;
async function fixture(call:Tool,hour:number){
 const suffix=randomUUID().slice(0,8);
 const w=await call("ccp_workplaces_create",{
   name:"Coverage "+suffix,timezone:"Asia/Jerusalem",currency:"ILS",locale:"he",
   policy:{},idempotencyKey:randomUUID(),
 });
 expect(w.error).toBeUndefined();
 const workplaceId=w.data.entityId as string;
 const group=await call("ccp_groups_create",{
   workplaceId,name:"Coverage group "+suffix,idempotencyKey:randomUUID(),
 });
 expect(group.error).toBeUndefined();
 const studentIds:string[]=[];
 for(let i=0;i<2;i++){
   const m=await call("ccp_students_create",{
     name:"Coverage תלמיד "+i+" "+suffix,idempotencyKey:randomUUID(),
   });
   expect(m.error).toBeUndefined();
   const studentId=m.data.entityId as string;
   studentIds.push(studentId);
   const enrolled=await call("ccp_groups_enroll",await reviewedJoin(call,workplaceId,group.data.entityId,studentId));
   expect(enrolled.error).toBeUndefined();
 }
 const made=await call("ccp_sessions_create",{
   workplaceId,groupId:group.data.entityId,studentId:null,adHocStudents:null,location:null,durationResolution:"specified",confirmed:true,
   title:"Endgame coverage "+suffix,startsAt:"2041-03-01T"+String(hour).padStart(2,"0")+":00:00+02:00",
   durationMinutes:60,lessonNote:"Two pupils, one instructor session",
   idempotencyKey:randomUUID(),
 });
 expect(made.error).toBeUndefined();
 const sessionId=made.data.session.id as string;
 const material=await call("ccp_learning_materials_create",{
   kind:"study_chapter",title:"King and pawn "+suffix,
   description:"",sourceUrl:"https://lichess.org/study/AbCd1234",
   details:{provider:"lichess",studyId:"AbCd1234",chapterId:null},
   requestId:randomUUID(),
 });
 expect(material.error).toBeUndefined();
 return {workplaceId,groupId:group.data.entityId as string,studentIds,
   sessionId,materialId:material.data.material.id as string};
}
async function claim(call:Tool,ctx:Awaited<ReturnType<typeof fixture>>,
 studentId:string,stage:"assigned"|"taught"|"completed"){
 const result=await call("ccp_materials_history_record",{
   studentId,materialId:ctx.materialId,sessionId:ctx.sessionId,
   workplaceId:ctx.workplaceId,stage,occurredOn:"2041-03-01",
   note:"Teacher-confirmed "+stage,requestId:randomUUID(),confirmed:true,
 });
 expect(result.error).toBeUndefined();
 return result.data;
}
async function webMaterials(page:Page,opts:Record<string,string>){
 const result=await page.request.get("/api/coaching/materials?"+new URLSearchParams(opts));
 expect(result.status(),await result.text()).toBe(200);
 return await result.json();
}

test("PARITY:PARITY-chess-game-pgn-rules-validation rejects illegal game on website and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const base={kind:"game",title:"GigaChess reviewed game",description:"",sourceUrl:null,
   details:{pgn:"1. e4 e5 2. Nf3 Nc6 *",whitePlayer:"White",
     blackPlayer:"Black",result:"*"},requestId:randomUUID()};
 const illegal={...base,details:{...base.details,pgn:"1. e4 e5 2. Nf6 *"}};
 const web=await page.request.post("/api/training/materials",{data:illegal});
 expect(web.status(),await web.text()).toBe(400);
 const tool=await call("ccp_learning_materials_create",illegal);
 expect(tool.error?.code).toBe("VALIDATION_ERROR");
 const good=await call("ccp_learning_materials_create",base);
 expect(good.error).toBeUndefined();
 const read=await page.request.get("/api/training/materials?id="+good.data.material.id);
 expect(read.status(),await read.text()).toBe(200);
 expect((await read.json()).chess_games.pgn).toBe(base.details.pgn);
});

isolatedTeacherTest("PARITY:PARITY-materials-student-history enumerates explicitly taught student lessons by date",async({page,request,isolatedTeacher})=>{
 isolatedTeacherTest.setTimeout(150000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call,8);
 await claim(call,ctx,ctx.studentIds[0],"assigned");
 const taught=await claim(call,ctx,ctx.studentIds[0],"taught");
 const filters={studentId:ctx.studentIds[0],from:"2041-03-01",to:"2041-03-01"};
 const browserResponse=await page.request.get("/api/coaching/materials?"+
   new URLSearchParams(filters));
 expect(browserResponse.status(),await browserResponse.text()).toBe(200);
 const browser=await browserResponse.json();
 const mcp=await call("ccp_materials_history_list",filters);
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(browser);
 expect(browser.total).toBe(2);
 expect(browser.entries.map((e:{id:string})=>e.id)).toContain(taught.id);
 expect(browser.entries.map((e:{stage:string})=>e.stage).sort())
   .toEqual(["assigned","taught"]);
 expect(browser.truthBasis).toBe("explicit_teacher_record_only");
 const summary=await call("ccp_materials_aggregate",{studentId:ctx.studentIds[0]});
 expect(summary.error).toBeUndefined();
 expect(summary.data.stages).toEqual({assigned:1,taught:1,completed:0});
 await page.setViewportSize({width:390,height:844});
 const requests:string[]=[];
 page.on("request",request=>requests.push(new URL(request.url()).pathname));
 await page.goto("/students/"+ctx.studentIds[0]+"#student-materials");
 const panel=page.locator("#workspace-main #student-materials");
 await expect(panel.locator(".sm-metrics strong")).toHaveText(["1","1","0"]);
 await expect(panel.locator(".sm-item")).toHaveCount(2);
 expect(requests).not.toContain("/api/training/materials");
 const entry=panel.locator(".sm-item").filter({has:page.locator('[data-stage="taught"]')});
 const trigger=entry.getByRole("button").first();
 await trigger.focus();
 await page.keyboard.press("Enter");
 await expect(entry.getByText("Teacher-confirmed taught",{exact:true})).toBeVisible();
 await expect(entry.locator('a[href^="/coaching/lessons/"]')).toHaveAttribute("href","/coaching/lessons/"+ctx.sessionId);
 await expect(entry.locator('a[href^="/learning?"]')).toHaveAttribute("href","/learning?material="+ctx.materialId+"#material-library");
 await page.keyboard.press("Escape");
 await expect(trigger).toBeFocused();
 await expect(trigger).toHaveAttribute("aria-expanded","false");
 const assign=panel.getByRole("button",{name:"Assign material",exact:true});
 await assign.click();
 await expect(panel.locator('.sm-homework option[value="'+ctx.materialId+'"]')).toHaveCount(1);
 expect(requests).toContain("/api/training/materials");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

isolatedTeacherTest("PARITY:PARITY-materials-workplace deduplicates group lesson studies in full aggregates",async({page,request,isolatedTeacher})=>{
 isolatedTeacherTest.setTimeout(150000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call,10);
 for(const studentId of ctx.studentIds)await claim(call,ctx,studentId,"taught");
 const query={workplaceId:ctx.workplaceId,from:"2041-03-01",to:"2041-03-01"};
 const browserResponse=await page.request.get("/api/coaching/materials?"+
   new URLSearchParams({...query,aggregate:"true"}));
 expect(browserResponse.status(),await browserResponse.text()).toBe(200);
 const browser=await browserResponse.json();
 const mcp=await call("ccp_materials_aggregate",query);
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(browser);
 expect(browser.evidenceClaims).toBe(2);
 expect(browser.studentCount).toBe(2);
 expect(browser.sessionCount).toBe(1);
 expect(browser.uniqueSessionMaterialStageCount).toBe(1);
 const scope={materialId:ctx.materialId,workplaceId:ctx.workplaceId};
 const usage=await call("ccp_materials_aggregate",{...scope,usage:true,limit:1,offset:0});
 expect(usage.error).toBeUndefined();
 expect(usage.data).toEqual(await webMaterials(page,{...scope,aggregate:"true",usage:"true",limit:"1",offset:"0"}));
 expect(usage.data.usage).toMatchObject({students:2,lessons:1,taught:2,completed:0,nextOffset:1});
 expect(JSON.stringify(usage.data)).not.toContain("Teacher-confirmed");
 const next=await call("ccp_materials_aggregate",{...scope,usage:true,limit:1,offset:1});
 expect(next.data.usage.people[0].studentId).not.toBe(usage.data.usage.people[0].studentId);
 expect(next.data.usage.nextOffset).toBeNull();
 expect((await page.request.get("/api/coaching/materials?materialId="+ctx.materialId)).status()).toBe(400);
 expect((await call("ccp_materials_history_list",{materialId:ctx.materialId})).error).toBeDefined();
 expect((await call("ccp_materials_aggregate",{materialId:ctx.materialId,usage:true,includeVoided:true})).error).toBeDefined();
 const unavailable=/\/api\/coaching\/materials\?.*usage=true/;
 await page.route(unavailable,route=>route.fulfill({status:503,json:{}}));
 await page.goto("/learning");
 await page.locator('[data-material-id="'+ctx.materialId+'"] button').click();
 await expect(page.locator('[data-use="students"]')).toHaveCount(0);
 await expect(page.locator(".ml-retry")).toBeVisible();
 await page.unroute(unavailable);
 await page.locator(".ml-retry").click();
 const activity=page.getByRole("region",{name:"Student activity"});
 await expect(activity.locator('[data-use="students"]')).toHaveText("2");
 await expect(activity.locator('[data-use="lessons"]')).toHaveText("1");
 const students=activity.getByRole("button",{name:"Students 2"});
 await students.press("Enter");
 const studentsList=page.getByRole("region",{name:"Students",exact:true});
 await expect(activity).toBeHidden();
 await expect(studentsList.getByRole("button",{name:"Back"})).toBeFocused();
 await expect(studentsList.locator("time")).toHaveCount(2);
 for(const id of ctx.studentIds)await expect(studentsList.locator('a[href="/students/'+id+'"]')).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(students).toBeFocused();
 const lessons=activity.getByRole("button",{name:"Lessons 1"});
 await lessons.click();
 const lessonsList=page.getByRole("region",{name:"Lessons",exact:true});
 await expect(lessonsList.getByRole("link")).toHaveAttribute("href","/coaching/lessons/"+ctx.sessionId);
 await expect(lessonsList.getByRole("link")).toContainText("Endgame coverage");
 await expect(lessonsList.locator("time")).toContainText("2041");
 await lessonsList.getByRole("button",{name:"Back"}).click();
 await expect(lessons).toBeFocused();
 await activity.getByRole("button",{name:"Student activity"}).click();
 await expect(activity.getByRole("link")).toHaveCount(2);
 for(const id of ctx.studentIds)await expect(activity.locator('a[href="/students/'+id+'"]')).toBeVisible();
 expect(browser.stages).toEqual({assigned:0,taught:2,completed:0});
 const record={...scope,sessionId:ctx.sessionId,studentId:ctx.studentIds[0],stage:"completed",
  occurredOn:"2041-03-01",note:"Private correction fixture",requestId:randomUUID(),confirmed:true};
 const saved=await page.request.post("/api/coaching/materials",{data:record});
 expect(saved.status()).toBe(201);
 const entry=await saved.json();
 const replay=await call("ccp_materials_history_record",record);
 expect(replay.data).toMatchObject({id:entry.id,replayed:true});
 const updated=await call("ccp_materials_aggregate",{...scope,usage:true});
 expect(updated.data.usage).toMatchObject({students:2,lessons:1,completed:1});
 expect(JSON.stringify(updated.data)).not.toContain(record.note);
 const correction={entryId:entry.id,expectedUpdatedAt:entry.updated_at,reason:"Duplicate completion evidence",confirmed:true};
 const stale=await call("ccp_materials_history_void",{...correction,expectedUpdatedAt:"2001-01-01T00:00:00Z"});
 expect(stale.error?.code).toBe("CONFLICT");
 expect((await call("ccp_materials_history_void",correction)).error).toBeUndefined();
 const corrected=await webMaterials(page,{...scope,aggregate:"true",usage:"true"});
 expect(corrected.usage).toMatchObject({students:2,lessons:1,completed:0});
});

isolatedTeacherTest("PARITY:PARITY-materials-stage-reconciliation never invents learned or completed status",async({page,request,isolatedTeacher})=>{
 isolatedTeacherTest.setTimeout(150000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ctx=await fixture(call,12);
 const studentId=ctx.studentIds[0];
 await claim(call,ctx,studentId,"assigned");
 const filters={studentId,workplaceId:ctx.workplaceId,
   from:"2041-03-01",to:"2041-03-01"};
 const assignedResponse=await page.request.get("/api/coaching/materials?"+
   new URLSearchParams({...filters,aggregate:"true"}));
 expect(assignedResponse.status(),await assignedResponse.text()).toBe(200);
 const assigned=await assignedResponse.json();
 expect(assigned.stages).toEqual({assigned:1,taught:0,completed:0});
 const mcpAssigned=await call("ccp_materials_aggregate",filters);
 expect(mcpAssigned.data).toEqual(assigned);
 await claim(call,ctx,studentId,"taught");
 const afterTeaching=await webMaterials(page,{...filters,aggregate:"true"});
 expect(afterTeaching.stages).toEqual({assigned:1,taught:1,completed:0});
 await claim(call,ctx,studentId,"completed");
 const all=await call("ccp_materials_aggregate",filters);
 const browser=await webMaterials(page,{...filters,aggregate:"true"});
 expect(all.data).toEqual(browser);
 expect(browser.stages).toEqual({assigned:1,taught:1,completed:1});
});

test("PARITY:PARITY-materials-workplace-student-report distinguishes individual from whole-class claims",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const ctx=await fixture(call,14);
 await claim(call,ctx,ctx.studentIds[0],"taught");
 await claim(call,ctx,ctx.studentIds[1],"assigned");
 const wp={workplaceId:ctx.workplaceId,from:"2041-03-01",to:"2041-03-01"};
 const websiteResponse=await page.request.get("/api/coaching/materials?"+
   new URLSearchParams({...wp,aggregate:"true"}));
 expect(websiteResponse.status(),await websiteResponse.text()).toBe(200);
 const website=await websiteResponse.json();
 const mcp=await call("ccp_materials_aggregate",wp);
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(website);
 expect(website.stages).toEqual({assigned:1,taught:1,completed:0});
 for(const [studentId,stage] of [[ctx.studentIds[0],"taught"],[ctx.studentIds[1],"assigned"]]){
   const filters={studentId,workplaceId:ctx.workplaceId,
     from:"2041-03-01",to:"2041-03-01"};
   const childSite=await webMaterials(page,{...filters,aggregate:"true"});
   const childMcp=await call("ccp_materials_aggregate",filters);
   expect(childMcp.error).toBeUndefined();
   expect(childMcp.data).toEqual(childSite);
   expect(childSite.evidenceClaims).toBe(1);
   expect(childSite.stages[stage]).toBe(1);
 }
});

test("PARITY:material evidence rejects a nonexistent canonical material from both interfaces",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const ctx=await fixture(call,16);
 const payload={studentId:ctx.studentIds[0],materialId:randomUUID(),
   sessionId:ctx.sessionId,workplaceId:ctx.workplaceId,
   stage:"taught",occurredOn:"2041-03-01",note:"Must not be recorded",
   requestId:randomUUID(),confirmed:true};
 const website=await page.request.post("/api/coaching/materials",{data:payload});
 expect(website.status(),await website.text()).toBe(404);
 const mcp=await call("ccp_materials_history_record",payload);
 expect(mcp.error?.code).toBe("NOT_FOUND");
 const history=await call("ccp_materials_history_list",{studentId:ctx.studentIds[0]});
 expect(history.error).toBeUndefined();
 expect(history.data.total).toBe(0);
});

test("PARITY:material student and session links read back independently",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const ctx=await fixture(call,18);
 const studentId=ctx.studentIds[0];
 const student=await call("ccp_material_links_create",{
   materialId:ctx.materialId,studentId,
   requestId:randomUUID(),confirmed:true,
 });
 expect(student.error).toBeUndefined();
 expect(student.data.replayed).toBe(false);
 const session=await call("ccp_material_links_create",{
   materialId:ctx.materialId,sessionId:ctx.sessionId,
   requestId:randomUUID(),confirmed:true,
 });
 expect(session.error).toBeUndefined();
 expect(session.data.replayed).toBe(false);
 const studentLinks=await call("ccp_material_links_list",{studentId});
 expect(studentLinks.error).toBeUndefined();
 expect(studentLinks.data.links).toEqual(expect.arrayContaining([
   expect.objectContaining({
     id:student.data.link.id,student_id:studentId,
     material_id:ctx.materialId,session_id:null,
   }),
 ]));
 const sessionLinks=await call("ccp_material_links_list",{sessionId:ctx.sessionId});
 expect(sessionLinks.error).toBeUndefined();
 expect(sessionLinks.data.links).toEqual(expect.arrayContaining([
   expect.objectContaining({
     id:session.data.link.id,session_id:ctx.sessionId,
     material_id:ctx.materialId,student_id:null,
   }),
 ]));
});
