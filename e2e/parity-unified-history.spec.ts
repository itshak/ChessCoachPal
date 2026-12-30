import {createNativeLesson,reviewedPlannedTeaching} from "./helpers/native-lesson";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";

test("PARITY:PARITY-unified-lessons-reconcile counts canonical teaching time only once",async({page,request,isolatedTeacher})=>{
 test.setTimeout(150000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const day="2042-06-12",startsAt=day+"T14:00:00.000Z";
 const workplace=await call("ccp_workplaces_create",{
   name:"Unified history "+randomUUID(),timezone:"UTC",
   currency:"USD",locale:"en",policy:{},idempotencyKey:randomUUID(),
 });
 expect(workplace.error).toBeUndefined();
 const wp=workplace.data.entityId as string;
 const student=await call("ccp_students_create",{
   name:"Historic learner "+randomUUID(),idempotencyKey:randomUUID(),
 });
 expect(student.error).toBeUndefined();
 const id=student.data.entityId as string;
 expect((await call("ccp_workplaces_enroll",{
   workplaceId:wp,studentId:id,idempotencyKey:randomUUID(),
 })).error).toBeUndefined();
 const modern=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
   workplaceId:wp,studentId:id,title:"Duplicate lesson evidence",
   startsAt,durationMinutes:60,lessonNote:"Modern record",
   idempotencyKey:randomUUID(),
 });
 expect(modern.error).toBeUndefined();
 const sessionId=modern.data.session.id as string;
 const material=await call("ccp_learning_materials_create",{kind:"drill",title:"Opposition exercise",details:{instructions:"Play both sides",mode:"endgame"},requestId:randomUUID()});
 expect(material.error).toBeUndefined();
 const materialId=material.data.material.id;
 expect((await call("ccp_material_links_create",{sessionId,materialId,requestId:randomUUID(),confirmed:true})).error).toBeUndefined();
 const attended=await page.request.post("/api/agent/v1",{data:{
   action:"sessions.complete",sessionId,expectedUpdatedAt:modern.data.session.updated_at,
   observations:reviewedPlannedTeaching(modern.data.session),
   attendance:[{studentId:id,status:"present",note:"Recorded actual lesson",expectedUpdatedAt:null}],
   idempotencyKey:randomUUID(),confirmed:true,
 }});
 expect(attended.status(),await attended.text()).toBe(200);
 const query={from:day,to:day,studentId:id};
 const browser=await page.request.get("/api/coaching/unified-lessons?"+new URLSearchParams(query));
 expect(browser.status(),await browser.text()).toBe(200);
 const site=await browser.json();
 const tool=await call("ccp_lessons_history_unified",query);
 expect(tool.error).toBeUndefined();
 expect(tool.data).toEqual(site);
 expect(site.total).toBe(1);
 expect(site.summary.canonicalSessionCount).toBe(1);
 expect(site.summary.bookedInstructorMinutes).toBe(60);
 expect(site.summary.evidencedInstructorMinutes).toBe(60);
 expect(site.entries).toHaveLength(1);
 expect(site.entries[0]).toMatchObject({id:sessionId,kind:"coaching",title:"Duplicate lesson evidence",timeZone:"UTC"});
 const focused=await call("ccp_lessons_history_unified",{
   from:day,to:day,workplaceId:wp,
 });
 expect(focused.error).toBeUndefined();
 expect(focused.data.summary.canonicalSessionCount).toBe(1);
 const missingId="00000000-0000-4000-8000-000000000001";
 const rejected=await call("ccp_lessons_history_unified",{
   from:day,to:day,studentId:missingId,
 });
 expect(rejected.error?.code).toBe("NOT_FOUND");
 const websiteDenied=await page.request.get("/api/coaching/unified-lessons?"+
   new URLSearchParams({from:day,to:day,studentId:missingId}));
 expect(websiteDenied.status()).toBe(404);
 await page.goto("/coaching");
 const register=page.getByRole("region",{name:"Canonical teaching session history"});
 await expect(register).toBeVisible();
 await register.getByRole("button",{name:/^Date range and workplace: .+$/}).click();
 await register.getByLabel("From",{exact:true}).fill(day);
 await register.getByLabel("To",{exact:true}).fill(day);
 await register.getByRole("button",{name:"Show history",exact:true}).click();
 const lesson=register.locator(`[data-history-session-id="${sessionId}"]`).getByRole("link");
 await expect(lesson).toContainText("Duplicate lesson evidence");
 await expect(lesson).toHaveAttribute("href","/coaching/lessons/"+sessionId);
 const roster=await call("ccp_sessions_roster_preview",{sessionId});
 expect(roster.error).toBeUndefined();
 const links=await call("ccp_material_links_list",{sessionId,limit:10,offset:0});
 expect(links.error).toBeUndefined();
 expect(links.data.links[0].material_id).toBe(materialId);
 const row=register.locator("[data-lesson-row]");
 const overview=register.locator(".ls-overview");
 await expect(overview.locator('a[href="/students/'+id+'"]')).toHaveText(new RegExp(roster.data.participants[0].name));
 await expect(overview.locator(".ls-plan a")).toHaveAttribute("href","/learning?material="+materialId+"#material-library");
 await expect(overview.locator(".ls-plan a")).toContainText(links.data.links[0].learning_materials.title);
 await row.focus();
 await page.keyboard.press("ArrowDown");
 await expect(row).toBeFocused();
 await page.keyboard.press("Enter");
 await expect(overview.locator(".ls-primary")).toBeFocused();
 await page.keyboard.press("Escape");
 await expect(row).toBeFocused();
 await page.setViewportSize({width:390,height:844});
 await row.click();
 await expect(register.locator(".ccp-master")).toBeHidden();
 await expect(overview).toBeVisible();
 await register.getByRole("button",{name:"Back",exact:true}).click();
 await expect(row).toBeFocused();
 await page.setViewportSize({width:1440,height:900});
 await lesson.click();
 await expect(page.locator("#workspace-main h1:visible")).toContainText("Duplicate lesson evidence");
 await expect(page.locator(".ls-plan a")).toContainText("Opposition exercise");
 await expect(page.getByRole("region",{name:"Session attendance"}).getByText("Present",{exact:true})).toBeVisible();
 await page.goto("/students/"+id+"#student-learning");
 const history=page.locator("main#workspace-main .sd-history");
 await history.getByRole("button",{name:/^Date range and workplace: .+$/}).click();
 await history.getByLabel("From",{exact:true}).fill(day);
 await history.getByLabel("To",{exact:true}).fill(day);
 await history.getByRole("button",{name:"Show history",exact:true}).click();
 const item=history.locator('[data-history-session-id="'+sessionId+'"]');
 await expect(item.getByRole("link")).toHaveAttribute("href","/coaching/lessons/"+sessionId);
 await expect(item.getByRole("link")).toContainText("Duplicate lesson evidence");
 const details=item.getByRole("button");
 await details.focus();
 await page.keyboard.press("Enter");
 await expect(details).toHaveAttribute("aria-expanded","true");
 const zone=item.locator('.ccp-ark-disclosure-content bdi[title="UTC"]');
 const offset=await page.evaluate(()=>new Intl.DateTimeFormat(document.documentElement.lang,{timeZone:"UTC",timeZoneName:"shortOffset",hour:"numeric"}).formatToParts(new Date()).find(p=>p.type==="timeZoneName")!.value);
 await expect(zone).toHaveText(offset);await expect(zone).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(details).toHaveAttribute("aria-expanded","false");
 await expect(details).toBeFocused();
});

test("Lessons timeline preserves selection, keyboard focus and directions across screen sizes",async({page,request,isolatedTeacher},info)=>{
 test.setTimeout(160000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const learner=await call("ccp_students_create",{name:"Ada Knight",idempotencyKey:randomUUID()});
 expect(learner.error).toBeUndefined();
 const studentId=learner.data.entityId;
 async function lesson(days:number,title:string){
  return createNativeLesson(call,{workplaceId:null,studentId,title,startsAt:new Date(Date.now()+days*86400000).toISOString(),durationMinutes:60});
 }
 const earlier=await lesson(-1,"Opposition");
 const next=await lesson(1,"Rook endgames · סיומי צריח");
 const later=await lesson(3,"Мат и атака");
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/coaching");
 // React's page stream may stage a hidden copy of the workspace outside <main>.
 // Check the live timeline without allowing duplicate actionable rows within it.
 const workspace=page.locator("main#workspace-main");
 const timeline=workspace.locator("#lesson-history");
 const row=(id:string)=>timeline.locator('[data-history-session-id="'+id+'"] [data-lesson-row]');
 const primary=timeline.locator(".ls-overview .ls-primary");
 await expect(workspace.locator(".ls-workspace .ccp-secondary-views")).toHaveAccessibleName("More · Lessons");
 await expect(row(next.id)).toHaveAttribute("aria-pressed","true");
 await expect(primary).toHaveAttribute("href","/dashboard?prepareSession="+next.id+"#lesson-preparation");
 // A pointer or keyboard pause warms only the roster and material list.
 const reads:string[]=[];
 const rosterPath="/api/coaching/sessions/"+earlier.id+"/roster";
 page.on("request",req=>{
  const path=new URL(req.url()).pathname;
  if(path===rosterPath)reads.push("roster");
  if(path==="/api/agent/v1"&&req.method()==="POST"){
   const body=req.postDataJSON();
   if(body?.action==="materials.links.list"&&body.sessionId===earlier.id)reads.push("materials");
  }
 });
 await row(later.id).focus();
 await page.keyboard.press("End");
 await expect(row(earlier.id)).toBeFocused();
 await expect.poll(()=>[...reads].sort()).toEqual(["materials","roster"]);
 await page.keyboard.press("Enter");
 await expect(primary).toBeFocused();
 await expect(primary).toHaveAttribute("href",new RegExp("recordSession="+earlier.id+"&recordWorkplace=all&guided=1"));
 await page.keyboard.press("Escape");
 await expect(row(earlier.id)).toBeFocused();
 await page.keyboard.press("ArrowUp");
 await expect(row(next.id)).toBeFocused();
 await page.keyboard.press("Enter");
 await expect(primary).toBeFocused();
 await expect(timeline.locator('.ls-overview a[href="/students/'+studentId+'"]')).toBeVisible();
 await timeline.getByRole("searchbox",{name:"Search loaded lessons"}).fill("Opposition");
 await expect(timeline.locator("[data-lesson-row]")).toHaveCount(1);
 await expect(primary).toHaveAttribute("href",new RegExp("recordSession="+earlier.id));
 await expect(timeline.locator(".ls-overview .ls-person").first()).toContainText("Ada Knight");
 expect([...reads].sort()).toEqual(["materials","roster"]);
 await timeline.getByRole("searchbox",{name:"Search loaded lessons"}).clear();
 await timeline.getByLabel("Status",{exact:true}).selectOption("awaiting_recording");
 await expect(timeline.locator("[data-lesson-row]")).toHaveCount(1);
 await expect(row(earlier.id)).toBeVisible();
 await timeline.locator(".ls-clear").click();
 await expect(timeline.locator("[data-lesson-row]")).toHaveCount(3);
 for(const [locale,width,theme] of [["he",1440,"light"],["ru",840,"dark"],["en",320,"light"]] as const){
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
  await page.setViewportSize({width,height:900});
  await page.goto("/coaching");
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  await page.addStyleTag({content:"html{font-size:125%!important}body{overflow-y:scroll}"});
  await expect(row(next.id)).toHaveCount(1);
  await expect(row(next.id)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  if(width===320){
   const focusedInspector=timeline.locator(".ccp-inspector:is(:focus,:focus-within)");
   await row(next.id).focus();
   await page.keyboard.press("ArrowDown");
   await expect(row(earlier.id)).toBeFocused();
   await page.keyboard.press("ArrowUp");
   await expect(row(next.id)).toBeFocused();
   await page.keyboard.press("Enter");
   await expect(focusedInspector).toBeVisible();
   await expect(timeline.locator(".ccp-master")).toBeHidden();
   await page.keyboard.press("Escape");
   await expect(row(next.id)).toBeFocused();
  }
  await row(next.id).click();
  await expect(primary).toBeVisible();
  await expect(timeline.locator(".ls-overview .ls-person").first()).toContainText("Ada Knight");
  await expect(timeline.locator(".ls-loading")).toHaveCount(0);
  await expect(timeline.locator(".ls-metrics strong").first()).toHaveCSS("white-space","nowrap");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:info.outputPath("timeline-"+locale+".png"),animations:"disabled"});
  await timeline.locator(".ls-identity .ls-icon").click();
  await expect(workspace.locator(".ls-record h1")).toContainText("Rook endgames");
  await page.addStyleTag({content:"html{font-size:125%!important}"});
  await expect(workspace.locator(".ls-record .ls-loading")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:info.outputPath("record-"+locale+".png"),animations:"disabled"});
 }
 expect((await call("ccp_sessions_details",{sessionId:earlier.id})).data.status).toBe("scheduled");
});
