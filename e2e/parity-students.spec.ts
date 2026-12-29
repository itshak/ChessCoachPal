import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

const unique=(name:string)=>name+" "+randomUUID().slice(0,9);
async function mcpStudent(callTool:(name:string,args:Record<string,unknown>)=>Promise<{
  data?:unknown;error?:{code:string;message:string};
}>, name:string){
 const made=await callTool("ccp_students_create",{
   name,idempotencyKey:randomUUID(),
 });
 expect(made.error).toBeUndefined();
 const id=(made.data as {entityId:string}).entityId;
 expect(id).toMatch(/^[0-9a-f-]{36}$/);
 return id;
}
async function browserProfile(page:import("@playwright/test").Page,id:string){
 const res=await page.request.get("/api/students/"+id);
 expect(res.status(),await res.text()).toBe(200);
 return (await res.json()) as Record<string,unknown>;
}
async function updateProfile(callTool:(name:string,args:Record<string,unknown>)=>Promise<{
 data?:unknown;error?:{code:string;message:string};
}>,page:import("@playwright/test").Page,id:string,changes:Record<string,unknown>){
 const before=await browserProfile(page,id);
 const updated=await callTool("ccp_students_profile_edit",{
   studentId:id,changes,expectedUpdatedAt:before.updated_at,confirmed:true,
 });
 expect(updated.error).toBeUndefined();
 return await browserProfile(page,id);
}

async function reviewedLifecycle(callTool:(name:string,args:Record<string,unknown>)=>Promise<{
 data?:unknown;error?:{code:string;message:string};
}>,studentId:string,mode:"archive"|"reactivate"){
 const preview=await callTool("ccp_students_lifecycle_preview",{studentId});
 expect(preview.error).toBeUndefined();
 const updated=await callTool("ccp_students_lifecycle_commit",{
  studentId,mode,expectedUpdatedAt:(preview.data as {expectedUpdatedAt:string}).expectedUpdatedAt,
  selectedWorkplaceIds:[],requestId:randomUUID(),confirmed:true,
  reason:"Teacher explicitly reviewed synthetic student lifecycle",
 });
 expect(updated.error).toBeUndefined();
 return updated.data;
}

test("PARITY:PARITY-students-roster pages complete and archived rosters consistently",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const website=await page.request.get("/api/students?limit=2&offset=0&activeOnly=true");
 expect(website.status()).toBe(200);
 const roster=await website.json() as {students:Record<string,unknown>[];nextOffset:number|null};
 const tool=(await callTool("ccp_students_roster",{
   limit:2,offset:0,includeArchived:false,
 })).data as {students:Record<string,unknown>[];nextOffset:number|null};
 expect(roster.nextOffset).toBe(tool.nextOffset);
 expect(roster.students.map(x=>x.id)).toEqual(tool.students.map(x=>x.id));
 expect(roster.students.length).toBe(2);
 const second=await page.request.get("/api/students?limit=2&offset=2&activeOnly=true");
 expect(second.status()).toBe(200);
 const other=(await callTool("ccp_students_roster",{
   limit:2,offset:2,includeArchived:false,
 })).data as {students:Array<{id:string}>};
 expect((await second.json()).students.map((x:{id:string})=>x.id))
   .toEqual(other.students.map(x=>x.id));
 const historic=await mcpStudent(callTool,unique("Historical learner"));
 await reviewedLifecycle(callTool,historic,"archive");
 const activeOnly=await page.request.get("/api/students?limit=50&query="+
   encodeURIComponent("Historical learner"));
 expect(activeOnly.status()).toBe(200);
 expect((await activeOnly.json()).students.some((x:{id:string})=>x.id===historic)).toBe(false);
 const mcpDefault=await callTool("ccp_students_roster",{
   query:"Historical learner",limit:50,
 });
 expect(mcpDefault.error).toBeUndefined();
 expect(((mcpDefault.data as {students:Array<{id:string}>}).students)
   .some(x=>x.id===historic)).toBe(false);
 const siteHistoric=await page.request.get("/api/students?limit=50&includeArchived=true&query="+
   encodeURIComponent("Historical learner"));
 expect(siteHistoric.status()).toBe(200);
 expect((await siteHistoric.json()).students.some((x:{id:string})=>x.id===historic)).toBe(true);
 const mcpHistoric=await callTool("ccp_students_roster",{
   query:"Historical learner",includeArchived:true,limit:50,
 });
 expect(((mcpHistoric.data as {students:Array<{id:string}>}).students)
   .some(x=>x.id===historic)).toBe(true);
 const onlyWebsite=await page.request.get("/api/students?limit=50&archivedOnly=true&query="+
   encodeURIComponent("Historical learner"));
 expect(onlyWebsite.status(),await onlyWebsite.text()).toBe(200);
 const onlyModel=await callTool("ccp_students_roster",{
   query:"Historical learner",archivedOnly:true,limit:50,
 });
 expect(onlyModel.error).toBeUndefined();
 expect((await onlyWebsite.json()).students.map((x:{id:string})=>x.id))
   .toEqual((onlyModel.data as {students:Array<{id:string}>}).students.map(x=>x.id));
 expect((await onlyWebsite.json()).students.some((x:{id:string})=>x.id===historic)).toBe(true);
});

test("PARITY:PARITY-students-search matches Hebrew names and aliases and requires disambiguation",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const name=unique("אלוף שחמט");
 const alias=unique("Hebrew learner nickname");
 const id=await mcpStudent(callTool,name);
 await updateProfile(callTool,page,id,{nameAliases:[alias]});
 const website=await page.request.get("/api/students?limit=50&query="+encodeURIComponent(alias));
 expect(website.status()).toBe(200);
 expect((await website.json()).students.some((x:{id:string})=>x.id===id)).toBe(true);
 const tool=await callTool("ccp_students_search",{query:alias});
 expect(((tool.data as Array<{id:string}>)).some(x=>x.id===id)).toBe(true);
 const byHebrew=await callTool("ccp_students_search",{query:name});
 expect(((byHebrew.data as Array<{id:string}>)).some(x=>x.id===id)).toBe(true);
 // The redesigned directory must resolve the same alias using the canonical roster.
 const roster=await callTool("ccp_students_roster",{query:alias,limit:50,workplaceId:null});
 expect(roster.error).toBeUndefined();
 expect((roster.data as {students:Array<{id:string}>}).students.map(row=>row.id)).toContain(id);
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/students");
 const search=page.getByRole("searchbox");
 await search.fill(alias);
 await search.press("Enter");
 const row=page.locator('[data-student-directory-id="'+id+'"]');
 await expect(row).toBeVisible();
 await expect(page.locator("[data-student-directory-id]")).toHaveCount(1);
 await row.click();
 await expect(page.locator('[data-student-directory-id="'+id+'"][aria-current="page"]')).toBeVisible();
 await expect(page.getByRole("searchbox")).toHaveValue(alias);
 await expect(page.locator("article h1").filter({hasText:name})).toBeVisible();
 await page.getByRole("button",{name:"Hide details",exact:true}).click();
 await expect(page.locator("article")).toBeHidden();
 await page.getByRole("button",{name:"Show details",exact:true}).click();
 await expect(page.locator("article h1").filter({hasText:name})).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await expect(page.locator('[data-student-directory-id="'+id+'"]')).toBeHidden();
 await expect(page.locator("article h1").filter({hasText:name})).toBeVisible();
 await page.locator('article a[href^="/students?q="]').click();
 await expect(page.getByRole("searchbox")).toHaveValue(alias);
 await expect(row).toBeVisible();
 await page.setViewportSize({width:1280,height:720});
 const sameAlias=await mcpStudent(callTool,unique("Other Hebrew learner"));
 await updateProfile(callTool,page,sameAlias,{nameAliases:[alias]});
 const ambiguous=await callTool("ccp_students_search",{query:alias});
 expect(ambiguous.error?.code).toBe("NEEDS_RESOLUTION");
});

test("PARITY:PARITY-students-create retains canonical Hebrew names across MCP and website",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const hebrew=unique("שחמטאי מתחיל");
 const id=await mcpStudent(callTool,hebrew);
 expect((await browserProfile(page,id)).name).toBe(hebrew);
 const websiteName=unique("מדריך צעיר");
 await page.goto("/students");
 await page.getByTestId("add-student-open").click();
 const inline=page.getByTestId("inline-student-create");
 await inline.getByLabel("Student name").fill(websiteName);
 await inline.getByLabel("Student name").press("Enter");
 await expect(page).toHaveURL(/\/students\/[^/?]+/);
 const webId=new URL(page.url()).pathname.split("/").pop()!;
 expect((await browserProfile(page,webId)).birthdate).toBeNull();
 expect((await callTool("ccp_students_profile",{
   studentId:webId,
 })).data).toMatchObject({id:webId,name:websiteName});
 const search=await page.request.get("/api/students?query="+encodeURIComponent(hebrew));
 expect(search.status()).toBe(200);
 expect((await search.json()).students.some((x:{id:string})=>x.id===id)).toBe(true);
});

test("PARITY:PARITY-students-profile-fields correctly updates name level and private chess details",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Full profile"));
 const alias=unique("שם קצר"),rename=unique("Renamed student");
 const after=await updateProfile(callTool,page,id,{
   name:rename,level:"Student-selected anchor",nameAliases:[alias],
   strength:8,birthdate:"2012-03-12",practiceStartDate:"2024-03-01",
   lichessUsername:"study_chess",chesscomUsername:"practiceChess",
   lichessRating:1700,chesscomRating:1820,
   teacherNotes:"Synthetic confidential instruction notes",
 });
 expect(after).toMatchObject({
   name:rename,level:"Student-selected anchor",name_aliases:[alias],
   strength:8,birthdate:"2012-03-12",practice_start_date:"2024-03-01",
   lichess_username:"study_chess",chesscom_username:"practiceChess",
   lichess_rating:1700,chesscom_rating:1820,
   teacher_notes:"Synthetic confidential instruction notes",
 });
 const redacted=(await callTool("ccp_students_profile",{studentId:id})).data as Record<string,unknown>;
 expect(redacted.teacher_notes).toBeUndefined();
 expect(redacted.default_rate_cents).toBeUndefined();
 expect(redacted.name).toBe(rename);
 const confirmed=(await callTool("ccp_students_profile",{
   studentId:id,includePrivate:true,confirmed:true,
 })).data as Record<string,unknown>;
 expect(confirmed.teacher_notes).toBe(after.teacher_notes);
 await page.goto("/students/"+id);
 const trigger=page.locator("[data-student-detail] h1 button");
 await expect(trigger).toContainText(rename);
 const field=page.getByRole("textbox",{name:"Edit student name",exact:true});
 await expect(trigger).toBeEnabled();
 await trigger.press("Enter");
 await expect(field).toBeFocused();
 await field.fill("Unsaved name");await page.keyboard.press("Escape");
 await expect(trigger).toBeFocused();
 expect((await browserProfile(page,id)).name).toBe(rename);
 const inlineName=unique("Inline name");
 await trigger.click();await field.fill(inlineName);await field.press("Enter");
 await expect(trigger).toContainText(inlineName);
 await expect(trigger).toBeFocused();
 expect((await callTool("ccp_students_profile",{studentId:id})).data).toMatchObject({name:inlineName,name_aliases:[alias]});
 await trigger.click();await field.fill("Keep this draft");
 const other=unique("Updated elsewhere");
 await updateProfile(callTool,page,id,{name:other});
 await field.press("Enter");
 await expect(page.locator(".ccp-inline-identity [role=alert]")).toBeVisible();
 await expect(field).toHaveValue("Keep this draft");
 expect((await browserProfile(page,id)).name).toBe(other);
 await field.press("Escape");
 const siteEdit=await page.request.put("/api/students/"+id,{data:{
   nameAliases:[],lichessRating:null,chesscomRating:null,
 }});
 expect(siteEdit.status()).toBe(200);
 const revised=(await callTool("ccp_students_profile",{studentId:id})).data as
  {name_aliases:string[];lichess_rating:number|null;chesscom_rating:number|null};
 expect(revised.name_aliases).toEqual([]);
 expect(revised.lichess_rating).toBeNull();
 expect(revised.chesscom_rating).toBeNull();
});

test("PARITY:PARITY-students-archive shares blocker preflight and preserves archived profile",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Archive parity"));
 const preview=(await callTool("ccp_students_archive_preview",{
   studentId:id,
 })).data as {studentId:string;canArchive:boolean;updatedAt:string};
 const website=await page.request.get("/api/students/"+id+"?archivePreview=true");
 expect(website.status()).toBe(200);
 expect(await website.json()).toEqual(preview);
 expect(preview.canArchive).toBe(true);
 const rejected=await callTool("ccp_students_profile_edit",{
   studentId:id,changes:{archived:true},expectedUpdatedAt:preview.updatedAt,
   confirmed:true,
 });
 expect(rejected.error).toBeDefined();
 const archived=await reviewedLifecycle(callTool,id,"archive");
 expect(archived).toMatchObject({archived:true});
 expect((await browserProfile(page,id)).archived_at).toBeTruthy();
 const legacyRestore=await page.request.put("/api/students/"+id,{data:{archived:false}});
 expect(legacyRestore.status()).toBe(400);
 const beforeRestore=(await callTool("ccp_students_lifecycle_preview",{
   studentId:id,
 })).data as {expectedUpdatedAt:string};
 const restored=await page.request.post("/api/agent/v1",{data:{
   action:"students.lifecycleCommit",studentId:id,mode:"reactivate",
   expectedUpdatedAt:beforeRestore.expectedUpdatedAt,selectedWorkplaceIds:[],
   requestId:randomUUID(),reason:"Teacher confirmed return through website lifecycle",
   confirmed:true,
 }});
 expect(restored.status(),await restored.text()).toBe(200);
 expect((await callTool("ccp_students_profile",{studentId:id})).data)
   .toMatchObject({id,archived_at:null});
});

test("PARITY:PARITY-students-delete requires impact preview and revision on both surfaces",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Empty removal"));
 const impact=(await callTool("ccp_students_delete_impact",{
   studentId:id,
 })).data as {canDelete:boolean;updatedAt:string};
 expect(impact.canDelete).toBe(true);
 const sitePreview=await page.request.get("/api/students/"+id+"?deletePreview=true");
 expect(sitePreview.status()).toBe(200);
 expect(await sitePreview.json()).toEqual(impact);
 const refused=await page.request.delete("/api/students/"+id);
 expect(refused.status()).toBe(400);
 const removed=await callTool("ccp_students_delete",{
   studentId:id,expectedUpdatedAt:impact.updatedAt,confirmed:true,
 });
 expect(removed.error).toBeUndefined();
 expect((removed.data as {deleted:boolean}).deleted).toBe(true);
 const siteAfter=await page.request.get("/api/students/"+id);
 expect(siteAfter.status()).toBe(404);
});

test("PARITY:PARITY-students-skills preserves 1–5 append-only assessment history",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Skill history"));
 const madeDimension=await callTool("ccp_skill_dimensions_create",{
   name:unique("Synthetic history skill"),confirmed:true,
 });
 expect(madeDimension.error).toBeUndefined();
 const dimensions=[madeDimension.data as {id:string}];
 expect(dimensions[0].id).toMatch(/^[0-9a-f-]{36}$/);
 const first=await callTool("ccp_student_skill_assessments_record",{
   studentId:id,ratings:[{dimensionId:dimensions[0].id,rating:3,note:"First review"}],
   confirmed:true,
 });
 expect(first.error).toBeUndefined();
 const browser=await page.request.get("/api/students/"+id+"/skills");
 expect(browser.status()).toBe(200);
 expect((await browser.json())).toEqual((await callTool(
   "ccp_student_skill_assessments_list",{studentId:id})).data);
 const later=await page.request.post("/api/students/"+id+"/skills",{data:{
   ratings:[{dimensionId:dimensions[0].id,rating:4,note:"Second review"}],
 }});
 expect(later.status()).toBe(200);
 const history=(await callTool("ccp_student_skill_assessments_list",{
   studentId:id,
 })).data as Array<{rating:number;note:string;assessed_on:string}>;
 expect(history).toHaveLength(2);
 expect(history.map(x=>x.rating)).toEqual([3,4]);
 for(const row of history) expect(row.assessed_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});



test("PARITY:PARITY-students-archived-on-create-website-MCP-no-active-roster",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const name=unique("Previously taught chess student");
 const key=randomUUID();
 const payload={name,archived:true,idempotencyKey:key};
 const created=await callTool("ccp_students_create_full",{...payload,confirmed:true});
 expect(created.error).toBeUndefined();
 const id=(created.data as {id:string}).id;
 expect((await browserProfile(page,id)).archived_at).toBeTruthy();
 const replay=await page.request.post("/api/students",{data:payload});
 expect(replay.status(),await replay.text()).toBe(201);
 expect((await replay.json()).id).toBe(id);
 const altered=await page.request.post("/api/students",{
   data:{...payload,archived:false},
 });
 expect(altered.status(),await altered.text()).toBe(409);
 const activeRoster=await page.request.get("/api/students?query="+encodeURIComponent(name));
 expect(activeRoster.status()).toBe(200);
 expect((await activeRoster.json()).students.some((s:{id:string})=>s.id===id)).toBe(false);
 const archiveRoster=await page.request.get("/api/students?archivedOnly=true&query="+encodeURIComponent(name));
 expect(archiveRoster.status()).toBe(200);
 expect((await archiveRoster.json()).students.some((s:{id:string})=>s.id===id)).toBe(true);

 const websiteName=unique("Archived website learner");
 const websiteKey=randomUUID();
 const websiteCreate=await page.request.post("/api/students",{
   data:{name:websiteName,archived:true,idempotencyKey:websiteKey},
 });
 expect(websiteCreate.status(),await websiteCreate.text()).toBe(201);
 const browserId=(await websiteCreate.json()).id;
 const mcpRead=await callTool("ccp_students_profile",{studentId:browserId});
 expect(mcpRead.error).toBeUndefined();
 expect(mcpRead.data).toMatchObject({id:browserId,name:websiteName});
 const mcpReplay=await callTool("ccp_students_create_full",{
   name:websiteName,archived:true,idempotencyKey:websiteKey,confirmed:true,
 });
 expect(mcpReplay.error).toBeUndefined();
 expect((mcpReplay.data as {id:string}).id).toBe(browserId);
 expect((await browserProfile(page,browserId)).archived_at).toBeTruthy();
});

test("PARITY:PARITY-students-full-atomic-contact-create shares durable website and MCP receipts",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const name=unique("Full family student");
 const contactEmail="parity-"+randomUUID()+"@example.com";
 const key=randomUUID();
 const payload={
   name,level:"Beginner",teacherNotes:"Private first lesson planning",
   birthdate:"2014-03-04",contactName:"Family "+randomUUID(),
   contactEmail,idempotencyKey:key,
 };
 const model=await callTool("ccp_students_create_full",{
   ...payload,confirmed:true,
 });
 expect(model.error).toBeUndefined();
 const id=(model.data as {id:string}).id;
 expect((model.data as Record<string,unknown>).teacher_notes).toBeUndefined();
 expect((model.data as Record<string,unknown>).contactEmail).toBeUndefined();
 const browser=await browserProfile(page,id);
 expect(browser.name).toBe(name);
 expect(browser.teacher_notes).toBe(payload.teacherNotes);
 expect(browser).not.toHaveProperty("guardian_id");
 const createdContactId=(model.data as {createdContactId:string}).createdContactId;
 expect(createdContactId).toBeTruthy();
 const webContact=await page.request.get("/api/contacts/"+createdContactId);
 expect(webContact.status(),await webContact.text()).toBe(200);
 expect((await webContact.json()).email).toBe(contactEmail);
 const links=await page.request.get("/api/students/"+id+"/contacts");
 expect(links.status(),await links.text()).toBe(200);
 expect(await links.json()).toEqual(expect.arrayContaining([
   expect.objectContaining({contactId:createdContactId,
     isLegalGuardian:false,mayReceiveMessages:false}),
 ]));
 const impact=await page.request.get("/api/students/"+id+"?deletePreview=true");
 expect(impact.status(),await impact.text()).toBe(200);
 expect((await impact.json()).blockers.studentContactLinks).toBeGreaterThan(0);
 const mcpImpact=await callTool("ccp_students_delete_impact",{studentId:id});
 expect(mcpImpact.error).toBeUndefined();
 expect(mcpImpact.data.blockers.studentContactLinks).toBeGreaterThan(0);
 const replay=await page.request.post("/api/students",{data:payload});
 expect(replay.status(),await replay.text()).toBe(201);
 expect((await replay.json()).id).toBe(id);
 expect((await replay.json()).createdContactId).toBe(createdContactId);

 const changed=await page.request.post("/api/students",{data:{
   ...payload,name:name+" conflicting",
 }});
 expect(changed.status(),await changed.text()).toBe(409);

 const websiteKey=randomUUID();
 const another={
   name:unique("Browser family student"),contactEmail:"other-"+randomUUID()+"@example.com",
   contactName:"Another guardian",adultSelf:false,idempotencyKey:websiteKey,
 };
 const websiteCreate=await page.request.post("/api/students",{data:another});
 expect(websiteCreate.status(),await websiteCreate.text()).toBe(201);
 const siteStudent=await websiteCreate.json();
 expect(siteStudent.createdContactId).toBeTruthy();
 expect(siteStudent).not.toHaveProperty("guardian_id");
 const mcpReplay=await callTool("ccp_students_create_full",{
   ...another,confirmed:true,
 });
 expect(mcpReplay.error).toBeUndefined();
 expect((mcpReplay.data as {id:string}).id).toBe(siteStudent.id);
 expect((mcpReplay.data as {createdContactId:string}).createdContactId)
   .toBe(siteStudent.createdContactId);
 const independentContact=await callTool("ccp_contacts_detail",{
   contactId:siteStudent.createdContactId,includeDetails:true,confirmed:true,
 });
 expect(independentContact.error).toBeUndefined();
 expect(independentContact.data.email).toBe(another.contactEmail);

 // New person-only relationships are valid without a channel, and do not
 // create an implied legal guardianship, debtor identity or portal family.
 const namedOnly=await page.request.post("/api/students",{data:{
   name:unique("Name-only independent contact student"),
   contactName:"Teacher assistant",idempotencyKey:randomUUID(),
 }});
 expect(namedOnly.status(),await namedOnly.text()).toBe(201);
 const namedOnlyStudent=await namedOnly.json();
 expect(namedOnlyStudent).not.toHaveProperty("guardian_id");
 expect(namedOnlyStudent.createdContactId).toBeTruthy();
 const namedOnlyLinks=await callTool("ccp_student_contacts_list",{
   studentId:namedOnlyStudent.id,
 });
 expect(namedOnlyLinks.error).toBeUndefined();
 expect(namedOnlyLinks.data).toEqual(expect.arrayContaining([
   expect.objectContaining({contactId:namedOnlyStudent.createdContactId,
     isLegalGuardian:false,mayReceiveMessages:false}),
 ]));

 const foreignGuardian=await callTool("ccp_students_create_full",{
   name:unique("Foreign family denied"),guardianId:randomUUID(),
   idempotencyKey:randomUUID(),confirmed:true,
 });
 // Legacy guardianId is an unsupported pre-v1 field, not a valid contact link.
 expect(foreignGuardian.error?.code).toBe("VALIDATION_ERROR");
});

/** Route-family audit companion: students/[id] also exposes historical chess
 * changes and an idempotent revision-based basic update through delegated MCP.
 * These tests exercise both paths instead of merely mentioning tool names. */
test("PARITY:PARITY-students-route-chess-history-current-schema matches browser and MCP historical entries",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Student route chess history"));
 const changed=await page.request.put("/api/students/"+id,{data:{
   strength:5,chessGoals:"Review elementary mating nets",
 }});
 expect(changed.status(),await changed.text()).toBe(200);
 const website=await page.request.get("/api/students/"+id+"?chessHistory=true");
 expect(website.status(),await website.text()).toBe(200);
 const browserHistory=await website.json();
 expect(browserHistory.entries.some((e:{field_name:string;next_value:unknown})=>
   e.field_name==="strength"&&e.next_value===5)).toBe(true);
 const model=await callTool("ccp_students_chess_history",{studentId:id});
 expect(model.error).toBeUndefined();
 expect(model.data).toEqual(browserHistory);
 const before=await browserProfile(page,id);
 const revised=await callTool("ccp_students_profile_edit",{
   studentId:id,expectedUpdatedAt:before.updated_at,
   changes:{strength:8},confirmed:true,
 });
 expect(revised.error).toBeUndefined();
 const historyAgain=await page.request.get("/api/students/"+id+"?chessHistory=true");
 expect(historyAgain.status(),await historyAgain.text()).toBe(200);
 expect((await callTool("ccp_students_chess_history",{studentId:id})).data)
   .toEqual(await historyAgain.json());
});

test("PARITY:PARITY-students-route-basic-revision-update shares website and MCP receipt",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Student route basic update"));
 const before=await browserProfile(page,id);
 const idempotencyKey=randomUUID();
 const args={
   studentId:id,level:"Synthetic chess endgame course",
   expectedUpdatedAt:before.updated_at,idempotencyKey,
 };
 const model=await callTool("ccp_students_update",args);
 expect(model.error).toBeUndefined();
 expect(model.data).toMatchObject({operation:"students.update",entityId:id,idempotencyKey});
 const website=await page.request.post("/api/agent/v1",{data:{
   action:"students.update",...args,
 }});
 expect(website.status(),await website.text()).toBe(200);
 expect((await website.json()).data).toEqual(model.data);
 expect((await browserProfile(page,id)).level).toBe(args.level);
 const conflicting=await callTool("ccp_students_update",{
   ...args,level:"Should not overwrite existing receipt",
 });
 expect(conflicting.error?.code).toBe("CONFLICT");
 expect((await browserProfile(page,id)).level).toBe(args.level);
});

test("PARITY: inline strength instrument saves through canonical revision guard",async({page,request})=>{
 const callTool=await delegatedTool(page,request);
 const id=await mcpStudent(callTool,unique("Strength instrument"));
 await page.goto("/students/"+id);
 const trigger=page.getByRole("slider",{name:"Coach strength"});
 await expect(trigger).toBeVisible();
 const initial=await browserProfile(page,id);
 const box=await trigger.boundingBox();
 expect(box).not.toBeNull();
 const dialPoint=(value:number)=>{const a=(135+(value-.5)*27)*Math.PI/180;return {x:box!.x+box!.width/2+Math.cos(a)*box!.width*46/120,y:box!.y+box!.height/2+Math.sin(a)*box!.height*46/120}};
 const start=dialPoint(2),end=dialPoint(7);
 await page.mouse.move(start.x,start.y);
 await expect(trigger).toHaveAttribute("data-editing","false");
 await expect(trigger.locator(".ccp-dial-number")).toHaveText(initial.strength===null?"+":String(initial.strength));
 if(initial.strength===null)await expect(trigger).toHaveAttribute("aria-valuetext","Not assessed");
 await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:12});
 await expect(trigger).toHaveAttribute("aria-valuenow","7");
 expect((await browserProfile(page,id)).strength).toBe(initial.strength);
 const saved=page.waitForResponse(r=>r.request().method()==="PUT"&&r.url().endsWith("/api/students/"+id));
 await page.mouse.up();
 expect((await saved).status()).toBe(200);
 await expect(trigger).toHaveAttribute("aria-valuenow","7");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 const current=await browserProfile(page,id);
 expect(current.strength).toBe(7);
 expect((await callTool("ccp_students_profile",{studentId:id})).data).toMatchObject({id,strength:7});
 const stale=await page.request.put("/api/students/"+id,{headers:{"If-Match":JSON.stringify(initial.updated_at)},data:{strength:3}});
 expect(stale.status()).toBe(409);
 expect((await browserProfile(page,id)).strength).toBe(7);
 const mcp=await callTool("ccp_students_profile_edit",{studentId:id,expectedUpdatedAt:current.updated_at,changes:{strength:8},confirmed:true});
 expect(mcp.error).toBeUndefined();
 await page.reload();
 await expect(trigger).toHaveAttribute("aria-valuenow","8");
});
