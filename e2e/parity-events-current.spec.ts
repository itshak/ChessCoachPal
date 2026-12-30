import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";
// Explicit browser timezone, intentionally different from the teacher policy in the list/create case.
isolatedTeacherTest.use({timezoneId:"UTC"});

test("PARITY:PARITY-events-crud schedules event roster and synchronizes changes without auto-email",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const student=(await call("ccp_students_create",{
   name:"Event participant "+randomUUID(),idempotencyKey:randomUUID(),
 })).data as {entityId:string};
 const title="Class tournament "+randomUUID();
 const created=await call("ccp_events_create",{
   title,startsAt:"2027-01-23T11:00:00+02:00",
   endsAt:"2027-01-23T13:00:00+02:00",
   studentIds:[student.entityId],location:"Training hall",confirmed:true,
 });
 expect(created.error).toBeUndefined();
 const eventId=created.data.event.id as string;
 const website=await page.request.get("/api/events/"+eventId);
 expect(website.status(),await website.text()).toBe(200);
 const event=(await website.json()).event;
 expect(event.title).toBe(title);
 expect(event.students.map((x:{studentId:string})=>x.studentId))
   .toContain(student.entityId);
 const websiteEdit=await page.request.put("/api/events/"+eventId,{data:{
   location:"Updated training venue",
 }});
 expect(websiteEdit.status(),await websiteEdit.text()).toBe(200);
 const mcpRead=await call("ccp_events_detail",{eventId});
 expect(mcpRead.error).toBeUndefined();
 expect(mcpRead.data.event.location).toBe("Updated training venue");
 const changed=await call("ccp_events_update",{
   eventId,title:title+" revised",confirmed:true,
 });
 expect(changed.error).toBeUndefined();
 const browser=await page.request.get("/api/events/"+eventId);
 expect(browser.status()).toBe(200);
 expect((await browser.json()).event.title).toBe(title+" revised");
 const impact=await call("ccp_events_delete_impact",{eventId});
 expect(impact.error).toBeUndefined();
 const deleted=await call("ccp_events_delete",{eventId,confirmed:true});
 expect(deleted.error).toBeUndefined();
 const gone=await page.request.get("/api/events/"+eventId);
 expect(gone.status()).toBe(404);
});

isolatedTeacherTest("PARITY:PARITY-events-list-create shares exact event summaries from website and MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const zone="Asia/Jerusalem";
 expect((await call("ccp_teacher_settings_update",{changes:{timezone:zone},confirmed:true})).error).toBeUndefined();
 expect(await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("UTC");
 const title="Browser chess event "+randomUUID();
 const browser=await page.request.post("/api/events",{data:{
   title,startsAt:"2045-01-23T11:00:37+02:00",
   endsAt:"2045-01-23T13:00:47+02:00",studentIds:[],
 }});
 expect(browser.status(),await browser.text()).toBe(201);
 const eventId=(await browser.json()).event.id as string;
 const model=await call("ccp_events_list",{});
 expect(model.error).toBeUndefined();
 const site=await page.request.get("/api/events");
 expect(site.status(),await site.text()).toBe(200);
 expect(model.data).toEqual(await site.json());
 expect(model.data.events.some((x:{id:string;title:string})=>
   x.id===eventId&&x.title===title)).toBe(true);
 await page.goto("/events");
 await expect(page.getByRole("link").filter({hasText:title})).toBeVisible();
 await expect(page.getByRole("link",{name:"Create Event"})).toBeVisible();
 await expect(page.getByText("Events unavailable. Try again.",{exact:true})).toHaveCount(0);
 const original=await call("ccp_events_detail",{eventId});
 expect(original.error).toBeUndefined();
 await page.goto("/events/"+eventId);
 await page.getByRole("button",{name:"Edit",exact:true}).click();
 await expect(page.getByLabel("Starts",{exact:true})).toHaveValue("2045-01-23T11:00");
 await page.getByLabel("Title",{exact:true}).fill(title+" revised");
 await page.getByRole("button",{name:"Save changes",exact:true}).click();
 await expect(page.getByRole("heading",{name:title+" revised",exact:true})).toBeVisible();
 const saved=await call("ccp_events_detail",{eventId});
 expect(saved.data.event.startsAt).toBe(original.data.event.startsAt);
 expect(saved.data.event.endsAt).toBe(original.data.event.endsAt);
 // Real browser creation under UTC browser and Israel teacher policy.
 await page.goto("/events/new?date=2045-01-25");
 const start=page.getByLabel("Starts",{exact:true});
 await expect(start).toHaveValue("2045-01-25T15:00");
 await page.getByLabel("Title",{exact:true}).fill("Timezone browser "+randomUUID());
 for(const invalid of ["2027-03-26T02:30","2027-10-31T01:30"]){
  await start.fill(invalid);await page.getByRole("button",{name:"Create Event",exact:true}).click();
  await expect(page.locator("main#workspace-main form").getByRole("alert")).toContainText("Choose a valid, unambiguous local time.");
  await expect(page).toHaveURL(/\/events\/new/);
 }
 await start.fill("2045-01-25T14:30");
 await page.getByRole("button",{name:"Create Event",exact:true}).click();
 await expect(page).toHaveURL(/\/events\/[0-9a-f-]+$/);
 const newId=new URL(page.url()).pathname.split("/").pop()!;
 const created=await call("ccp_events_detail",{eventId:newId});
 expect(Date.parse(created.data.event.startsAt)).toBe(Date.parse("2045-01-25T12:30:00Z"));

 const other=await call("ccp_events_create",{
   title:"Model chess event "+randomUUID(),
   startsAt:"2045-01-24T14:00:00+02:00",studentIds:[],confirmed:true,
 });
 expect(other.error).toBeUndefined();
 const detail=await page.request.get("/api/events/"+other.data.event.id);
 expect(detail.status(),await detail.text()).toBe(200);
 expect((await detail.json()).event.title).toBe(other.data.event.title);
});
