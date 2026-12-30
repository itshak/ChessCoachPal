import {expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test("Students keyboard journey preserves roster origin and nested Escape",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 for(const name of ["A Keyboard learner","B Keyboard learner","C Keyboard learner"]){
  const result=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
  expect(result.error).toBeUndefined();
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/students");
 const rows=page.locator("[data-student-directory-id]");
 await expect(rows).toHaveCount(3);
 await expect(rows.first()).toBeFocused();
 await page.keyboard.press("ArrowRight");await expect(rows.nth(1)).toBeFocused();
 await page.keyboard.press("ArrowLeft");await expect(rows.first()).toBeFocused();
 await page.keyboard.press("Tab");await expect(rows.nth(1)).toBeFocused();
 await page.keyboard.press("Shift+Tab");await expect(rows.first()).toBeFocused();
 const secondId=await rows.nth(1).getAttribute("data-student-directory-id");
 await page.keyboard.press("ArrowDown");
 await expect(page).toHaveURL(new RegExp("/students/"+secondId));
 const origin=page.locator('[data-student-directory-id="'+secondId+'"]');
 await expect(origin).toBeFocused();
 await page.keyboard.press("Enter");
 const dial=page.getByRole("slider",{name:"Coach strength"});
 await expect(dial).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.getByRole("button",{name:"Manual",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.getByRole("button",{name:"Auto",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.getByRole("link",{name:/Lichess/})).toBeFocused();
 await page.keyboard.press("Tab");await expect(page.getByRole("link",{name:/Chess.com/})).toBeFocused();
 await page.keyboard.press("Escape");await expect(origin).toBeFocused();
 await page.keyboard.press("Enter");await expect(dial).toBeFocused();
 await page.keyboard.press("Enter");await expect(dial).toHaveAttribute("data-editing","true");
 await page.keyboard.press("Escape");await expect(dial).toBeFocused();await expect(dial).toHaveAttribute("data-editing","false");
 await page.keyboard.press("Escape");await expect(origin).toBeFocused();
 const search=page.getByRole("search"),before=await search.boundingBox();
 await page.keyboard.press("Alt+Shift+N");await expect(page.getByTestId("inline-student-create").getByRole("textbox")).toBeFocused();
 const form=await page.getByTestId("inline-student-create").boundingBox(),first=await rows.first().boundingBox();
 expect(await search.boundingBox()).toEqual(before);
 expect(form!.y).toBeGreaterThanOrEqual(before!.y+before!.height-1);
 expect(first!.y).toBeGreaterThanOrEqual(form!.y+form!.height-1);

 await page.keyboard.press("Escape");await expect(page.getByTestId("add-student-open")).toBeFocused();
 await page.keyboard.press("Alt+Shift+F");await expect(page.getByRole("searchbox")).toBeFocused();
 await page.keyboard.press("Escape");await expect(origin).toBeFocused();
});

test("Student tools keep keyboard focus, private notes and localized widgets in the inspector",async({page,request,isolatedTeacher},info)=>{
 test.setTimeout(240000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const made=await call("ccp_students_create_full",{name:"Maya Green",teacherNotes:"Original private observation",confirmed:true,idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();
 const studentId=made.data.id as string;
 const path="/students/"+studentId;
 await page.goto(path+"#student-journal");
 const journal=page.locator("main .sp-private");
 const reveal=journal.locator("button[data-part=trigger]");
 const editor=journal.locator("[contenteditable=true]");
 await expect(reveal).toHaveAttribute("aria-expanded","false");
 await expect(editor).toHaveCount(0);
 await reveal.focus();
 await page.keyboard.press("Enter");
 await expect(editor).toContainText("Original private observation");
 await editor.focus();
 await page.keyboard.press("Escape");
 await expect(reveal).toBeFocused();
 await expect(editor).toHaveCount(0);
 await reveal.click();
 await editor.fill("Private tactical observation");
 const save=journal.locator('[data-action="save"]');
 await page.route("**/api/students/"+studentId,route=>route.request().method()==="PUT"
   ?route.fulfill({status:503,json:{error:"Unavailable"}}):route.continue(),{times:1});
 await save.click();
 await expect(save).toBeEnabled();
 await expect(editor).toContainText("Private tactical observation");
 const read=async()=>call("ccp_students_profile",{studentId,includePrivate:true,confirmed:true});
 expect((await read()).data.teacher_notes).toContain("Original private observation");
 await save.click();
 await expect(reveal).toBeFocused();
 await expect(editor).toHaveCount(0);
 expect((await read()).data.teacher_notes).toContain("Private tactical observation");
 expect((await call("ccp_students_profile",{studentId})).data.teacher_notes).toBeUndefined();
 await reveal.click();
 await editor.fill("Unsaved competing draft");
 const before=(await read()).data;
 const edit=await call("ccp_students_profile_edit",{studentId,expectedUpdatedAt:before.updated_at,
   changes:{teacherNotes:"New note from MCP"},confirmed:true});
 expect(edit.error).toBeUndefined();
 await save.click();
 await expect(journal.getByRole("alert")).toContainText("Your draft is still here");
 await expect(editor).toContainText("Unsaved competing draft");
 expect((await read()).data.teacher_notes).toBe("New note from MCP");
 await journal.getByRole("button",{name:"Load saved note"}).click();
 await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
 await expect(editor).toContainText("New note from MCP");
 await editor.press("Escape");
 await expect(reveal).toBeFocused();
 await page.goto(path+"#student-progress");
 const create=page.getByRole("button",{name:"New plan",exact:true});
 await create.click();
 await expect(page.getByLabel("Plan title",{exact:true})).toBeFocused();
 await page.keyboard.press("Escape");
 await expect(create).toBeFocused();
 for(const [locale,theme,width] of [["en","dark",1440],["he","light",390],["ru","dark",320]] as const){
  await page.setViewportSize({width,height:910});
  const profile=await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale},maxRetries:1});
  expect(profile.ok()).toBe(true);
  await page.evaluate(theme=>localStorage.setItem("chesscoachpal-teacher-theme",theme),theme);
  await page.goto(path);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  await page.addStyleTag({content:"html{font-size:125%!important}body{overflow-y:scroll}"});
  for(const view of ["overview","ratings","progress","journal","relationships","finance","reports"]){
   await page.goto(path+"#student-"+view);
   const panel=page.locator("main #student-"+view);
   await expect(panel).toBeVisible();
   await expect(panel.locator(".sd-stream")).toHaveCount(0);
   if(view==="ratings")await expect(panel.getByTestId("federation-rating-evidence")).toBeVisible();
   if(view==="reports")await panel.locator(".sp-report-actions [data-part=trigger]").click();
   if(view==="relationships")await panel.locator(".sp-tool > button").last().click();
   if(view==="finance")await panel.locator(".sp-tool > button").first().click();
   if(view==="journal")await expect(panel.locator(".ccp-student-journal [role=status]")).toHaveCount(0);
   await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
   const active=page.locator('main .ccp-view-nav [aria-current=page][data-view-id="student-'+view+'"]');
   await expect.poll(()=>active.evaluate(item=>{
    const nav=item.parentElement!;
    const bounds=nav.getBoundingClientRect(),tab=item.getBoundingClientRect();
    const more=nav.querySelector(".ccp-secondary-views")!.getBoundingClientRect();
    return tab.left>=bounds.left-1&&tab.right<=bounds.right+1&&(tab.right<=more.left+1||tab.left>=more.right-1);
   }),{message:locale+" "+view+" tab stays clear of More"}).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth),locale+" "+view).toBeLessThanOrEqual(width);
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:info.outputPath(locale+"-"+view+".png"),fullPage:true,animations:"disabled"});
  }
 }
});

test("Student switches keep the roster and inspector on screen through a cold read and return",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const learners=[];
 for(const name of ["A Roster","B Roster","C Roster","D Roster"]){
  const made=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
  expect(made.error).toBeUndefined();
  learners.push({name,id:made.data.entityId as string});
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/students/"+learners[0].id);
 const title=page.locator("[data-student-detail] h1");
 await expect(title).toHaveText(learners[0].name);
 const roster=page.locator(".sd-directory");
 await expect(roster).toBeVisible();
 // Hold the final row's server response so the test also exercises a cache
 // miss on a fast runner. No fixture data or response is substituted.
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const path="/students/"+learners[3].id;
 await page.route(url=>url.pathname===path,async route=>{await gate;await route.continue();});
 const waiting=page.waitForRequest(req=>new URL(req.url()).pathname===path);
 try{
  await page.locator("#student-row-"+learners[3].id).click({noWaitAfter:true});
  await waiting;
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await expect(page.locator(".ccp-loading-shell:visible")).toHaveCount(0);
  await expect(roster).toBeVisible();
  const pending=page.locator('[data-opening-student="'+learners[3].id+'"]');
  await expect(pending.locator("h1")).toHaveText(learners[3].name);
  await expect(title).toHaveText(learners[3].name);
  await expect(pending.locator("button:enabled:not(.ccp-secondary-views), input, textarea, .ccp-student-journal")).toHaveCount(0);
  await expect(pending.locator('a[href$="#student-journal"]')).toHaveAttribute("href",path+"#student-journal");
  await expect(page.locator("#student-row-"+learners[3].id)).toHaveAttribute("aria-current","page");
 }finally{release();}
 await expect(title.getByRole("button")).toHaveText(learners[3].name);
 await expect(page.locator("[data-opening-student]")).toHaveCount(0);
 await expect(title).toHaveText(learners[3].name);
 await page.locator("#student-row-"+learners[0].id).click();
 await expect(title).toHaveText(learners[0].name);
 await expect(title.getByRole("button")).toHaveText(learners[0].name);
 await expect(page.locator('[data-student-directory-id][aria-current="page"]')).toHaveAttribute("data-student-directory-id",learners[0].id);
});

test("A delayed first profile cannot replace a newer selection",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const ids:string[]=[];
 for(const name of ["A First","B Latest"]){
  const made=await call("ccp_students_create",{name,idempotencyKey:randomUUID()});
  expect(made.error).toBeUndefined();
  ids.push(made.data.entityId);
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/students");
 const path="/students/"+ids[0];
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 let settled!:()=>void;
 const delivered=new Promise<void>(resolve=>{settled=resolve;});
 // Keep interception installed until both requests finish. Tearing down
 // interception as A completes can interrupt Chromium while B is streaming.
 let intercepted=false;
 await page.route(url=>url.pathname===path,async route=>{
  if(intercepted)return route.continue();
  intercepted=true;
  const response=await route.fetch();
  expect(response.ok()).toBe(true);
  await gate;
  await route.fulfill({response});
  settled();
 });
 const waiting=page.waitForRequest(req=>new URL(req.url()).pathname===path);
 const title=page.locator("[data-student-detail] h1");
 try{
  await page.locator("#student-row-"+ids[0]).click({noWaitAfter:true});
  await waiting;
  await expect(title).toHaveText("A First");
  await page.locator("#student-row-"+ids[1]).click({noWaitAfter:true});
  await expect(title).toHaveText("B Latest");
  await expect(page.locator("#student-row-"+ids[1])).toHaveAttribute("aria-current","page");
 }finally{release();}
 await delivered;
 await expect(title.getByRole("button")).toHaveText("B Latest");
 await expect(page).toHaveURL(new RegExp("/students/"+ids[1]+"$"));
 await expect(page.locator("[data-opening-student]")).toHaveCount(0);
});
