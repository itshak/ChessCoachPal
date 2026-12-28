import {expect,type Page,type TestInfo,test as publicTest} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {createScopedPortalAccess} from "./helpers/canonical-payer";
import {nativeInvoiceFixture} from "./helpers/native-invoice";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";

test("production workspaces mount focused views and fit three viewport widths",async({page,isolatedTeacher},testInfo)=>{
 test.setTimeout(240000);
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
 await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
 await page.goto("/students");
 await expect(page.getByPlaceholder("Student name")).toHaveCount(0);
 await page.getByTestId("add-student-open").click();
 await expect(page.getByPlaceholder("Student name")).toBeVisible();
 await page.goto("/learning");
 await expect(page.locator("#material-library")).toBeVisible();
 await expect(page.locator(".ccp-material-workspace .ccp-master")).toBeVisible();
 await expect(page.getByRole("button",{name:"Library root",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(page.locator(".ccp-material-workspace .ccp-inspector")).toHaveCount(0);
 await expect(page.locator(".ccp-material-workspace .ccp-material-replay")).toHaveCount(0);
 await expect(page.getByRole("region",{name:"Student chess homework"})).toHaveCount(0);
 await page.goto("/learning#assignments");
 await expect(page.getByRole("region",{name:"Student chess homework"})).toBeVisible();
 await expect(page.locator("#material-library")).toHaveCount(0);
 await page.goto("/coaching");
 await expect(page.locator("#lesson-history")).toBeVisible();
 await expect(page.getByRole("region",{name:"Multi-student lesson capture"})).toHaveCount(0);
 await page.locator('a[href="#lesson-capture"]').click();
 await expect(page.getByRole("region",{name:"Multi-student lesson capture"})).toBeVisible();
 await page.goBack();
 await expect(page.locator("#lesson-history")).toBeVisible();
 const routes=["dashboard","students","learning","coaching","schedule","contacts","events","billing","reports","settings","account","ai-connections","help"];
 for(const [width,height] of [[1440,900],[1024,768],[390,844]]){
  await page.setViewportSize({width,height});
  for(const route of routes){
   await page.goto("/"+route);
   await expect(page.locator("#workspace-main")).toBeVisible();
   await expect(page.locator("#global-workplace-switch")).toBeVisible();
   await expect(page.locator("[data-workspace-loading]:visible")).toHaveCount(0);
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
   await page.screenshot({path:testInfo.outputPath("shell-"+route+"-"+width+".png"),animations:"disabled"});
  }
 }
});


const teacherRoutes=["dashboard","students","learning","coaching","schedule","contacts","events","billing","reports","settings","account","ai-connections","help"];
const matrix=(["en","he","ru"] as const).flatMap(locale=>(["dark","light"] as const).flatMap(theme=>([[1440,900],[1024,768],[390,844]] as const).map(([width,height])=>[locale,theme,width,height] as const)));
async function capture(page:Page,testInfo:TestInfo,name:string){
 await expect(page.locator("[data-workspace-loading]:visible")).toHaveCount(0);
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:name}).toBeLessThanOrEqual(1);
 await page.screenshot({path:testInfo.outputPath("shell-"+name+".png"),animations:"disabled"});
}
async function login(page:Page,credentials:{email:string;password:string}){
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(credentials.email);
 await page.locator('form input[type="password"]').fill(credentials.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
}
async function setPresentation(page:Page,locale:"en"|"he"|"ru",theme:"dark"|"light",width:number,height:number){
 await page.setViewportSize({width,height});
 const updated=await page.request.put("/api/auth/update-profile",{maxRetries:1,data:{preferredLocale:locale}});
 expect(updated.status()).toBe(200);
 await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
}
test("empty teacher workspace locale and light-mode evidence",async({page,isolatedTeacher},testInfo)=>{
 test.setTimeout(600000);
 await login(page,isolatedTeacher);
 for(const [locale,theme,width,height] of matrix.filter(([locale,theme])=>locale!=="en"||theme!=="dark")){
  await setPresentation(page,locale,theme,width,height);
  for(const route of teacherRoutes){
   await page.goto("/"+route);
   await expect(page.locator("html")).toHaveAttribute("lang",locale);
   await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
   await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
   await expect(page.locator("#workspace-main")).toBeVisible();
   await capture(page,testInfo,["empty",route,locale,theme,width].join("-"));
  }
 }
});
test("populated student, upcoming lesson and library evidence uses real delegated records",async({page,request,isolatedTeacher},testInfo)=>{
 test.setTimeout(600000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const made=await call("ccp_students_create",{name:"Synthetic learner",idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();
 const studentId=made.data.entityId as string;
 const scope=await call("ccp_workplace_context_get",{});
 expect(scope.error).toBeUndefined();
 const workplaceId=scope.data.workplaces[0].id as string;
 expect((await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();
 const lesson=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", workplaceId,studentId,title:"Synthetic rook ending lesson",durationMinutes:45,startsAt:new Date(Date.now()+86400000).toISOString(),idempotencyKey:randomUUID()});
 expect(lesson.error).toBeUndefined();
 const material=await call("ccp_learning_materials_create",{kind:"puzzle",title:"Synthetic rook ending resource",description:"Training fixture",sourceUrl:null,details:{fen:"8/5pk1/6p1/8/8/5K2/5R2/8 w - - 0 1",solution:null,themes:["endgame"]},requestId:randomUUID()});
 expect(material.error).toBeUndefined();
 const materialId=material.data.material.id as string;
 await page.goto("/dashboard");
 for(const [locale,theme,width,height] of matrix){
  const suffix=[locale,theme,width].join("-");
  await setPresentation(page,locale,theme,width,height);
  await page.goto("/dashboard");
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  const agenda=page.locator("#workspace-main [data-home-agenda]:visible");
  await expect(agenda).toHaveCount(1);
  await expect(agenda).toBeVisible();
  await expect(agenda.locator(`[data-session-id="${lesson.data.session.id}"]`)).toBeVisible();
  await expect(agenda.locator(`[data-session-id="${lesson.data.session.id}"]`)).toContainText("Synthetic rook ending lesson");
  await capture(page,testInfo,"populated-dashboard-"+suffix);
  await page.goto("/students");
  const studentRow=page.locator('#workspace-main [data-student-directory-id="'+studentId+'"]:visible');
  await expect(studentRow).toHaveCount(1);
  await expect(studentRow).toBeVisible();
  await capture(page,testInfo,"populated-students-"+suffix);
  await studentRow.click();
  await expect(page.locator("#workspace-main article h1:visible")).toHaveCount(1);
  const profileHeading=page.locator("#workspace-main article h1:visible");
  await expect(profileHeading).toContainText("Synthetic learner");
  if(width<800){
   await expect.poll(async()=>{
    const heading=await profileHeading.boundingBox();
    const toolbar=await page.locator(".ccp-shell-topbar").boundingBox();
    return heading&&toolbar?heading.y-toolbar.y-toolbar.height:-1000;
   },{message:"Mobile student heading must not be obscured by sticky toolbar"}).toBeGreaterThanOrEqual(-1);
  }
  await capture(page,testInfo,"populated-student-detail-"+suffix);
  await page.goto("/learning");
  const row=page.locator('#workspace-main [data-material-id="'+materialId+'"] button:visible');
  await expect(row).toBeVisible();
  await capture(page,testInfo,"populated-materials-"+suffix);
  await row.click();
  await expect(page.locator(".ccp-material-workspace .ccp-inspector")).toBeVisible();
  await expect(page.locator(".ccp-material-workspace .ccp-inspector").getByRole("heading",{name:"Synthetic rook ending resource",exact:true})).toBeVisible();
  const board=page.locator(".ccp-material-replay-board:visible");
  await expect(board).toHaveCount(1);
  await expect(board.getByRole("gridcell")).toHaveCount(64);
  const rect=await board.boundingBox();expect(rect).not.toBeNull();
  expect(Math.abs(rect!.width-rect!.height)).toBeLessThanOrEqual(1);
  await capture(page,testInfo,"populated-material-detail-"+suffix);
  await page.goto("/schedule");
  const calendar=page.locator("#workspace-main .ccp-calendar-list:visible");
  await expect(calendar).toHaveCount(1);
  await expect(calendar).toBeVisible();
  await capture(page,testInfo,"populated-calendar-"+suffix);
  await page.goto("/coaching");
  await expect(page.locator(`[data-history-session-id="${lesson.data.session.id}"]`).getByRole("link")).toContainText("Synthetic rook ending lesson");
  await capture(page,testInfo,"populated-lesson-register-"+suffix);
 }
 for(const width of [320,360,800,1279,1280,1920]){
  await setPresentation(page,"en","dark",width,900);
  for(const route of ["dashboard","students","learning","schedule"]){
   await page.goto("/"+route);
   await expect(page.locator("#workspace-main")).toBeVisible();
   const trigger=page.locator("#global-workplace-switch:visible");
   await expect(trigger).toHaveCount(1);
   const box=await trigger.boundingBox();expect(box).not.toBeNull();expect(box!.height).toBeGreaterThanOrEqual(44);
   if(width>=1280){const main=await page.locator("#workspace-main").boundingBox();expect(main).not.toBeNull();expect(Math.abs(box!.x+box!.width/2-main!.x-main!.width/2)).toBeLessThanOrEqual(16);}
   await capture(page,testInfo,"boundary-"+route+"-"+width);
  }
 }
});
publicTest("signed-out production public routes and unavailable states",async({page},testInfo)=>{
 publicTest.setTimeout(240000);
 const routes=[["landing","/"],["login","/login"],["recovery","/reset-password"],["try","/try"],["hosting","/hosting"],["offline","/offline"],["not-found","/synthetic-unavailable-route"],["selfhost-privacy","/privacy"],["selfhost-terms","/terms"],["gated-design-lab","/design-lab"]] as const;
 for(const [locale,width,height] of [["en",1440,900],["en",1024,768],["en",390,844],["he",390,844],["ru",1440,900]] as const){
  await page.setViewportSize({width,height});
  const result=await page.request.post("/api/preferences/locale",{data:{locale}});
  expect(result.status()).toBe(200);
  for(const [name,path] of routes){
   const response=await page.goto(path);
   const unavailable=["not-found","selfhost-privacy","selfhost-terms","gated-design-lab"].includes(name);
   const unavailableSurface=page.locator("[data-public-not-found]:visible");
   if(unavailable){
    // Next App Router may stream a notFound response after headers are sent.
    // A streamed 200 must still render the unavailable UI and carry noindex;
    // an ordinary successful feature page must never satisfy this assertion.
    expect([404,200],name).toContain(response?.status());
    await expect(unavailableSurface).toHaveCount(1);
    await expect(unavailableSurface.getByRole("heading",{level:1})).toBeVisible();
    await expect.poll(()=>page.locator('meta[name="robots"]').evaluateAll(nodes=>nodes.some(node=>(node.getAttribute("content")??"").includes("noindex"))),{message:name}).toBe(true);
   }else{
    expect(response?.status(),name).toBe(200);
    await expect(unavailableSurface).toHaveCount(0);
   }
   await expect(page.locator("html")).toHaveAttribute("lang",locale);
   await expect(page.locator("h1:visible").first()).toBeVisible();
   await capture(page,testInfo,"public-"+name+"-"+locale+"-"+width);
  }
 }
});


test("secondary event, invoice, lesson and guest detail screens preserve signed operations",async({page,request,browser,isolatedTeacher},testInfo)=>{
 test.setTimeout(600000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const run=async(name:string,args:Record<string,unknown>)=>{
  const result=await call(name,args);
  expect(result.error,name).toBeUndefined();
  return result.data;
 };
 const learner=await run("ccp_students_create",{name:"Synthetic secondary learner",idempotencyKey:randomUUID()});
 const studentId=learner.entityId as string;
 const scope=await run("ccp_workplace_context_get",{});
 const workplaceId=scope.workplaces[0].id as string;
 await run("ccp_workplaces_enroll",{studentId,workplaceId,idempotencyKey:randomUUID()});
 const lesson=await run("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", studentId,workplaceId,title:"Synthetic detail lesson",durationMinutes:45,startsAt:new Date(Date.now()+86400000).toISOString(),idempotencyKey:randomUUID()});
 const event=await run("ccp_events_create",{title:"Synthetic event detail",workplaceId,studentIds:[studentId],location:"Synthetic hall",description:"Read the tournament plan",startsAt:new Date(Date.now()+8*86400000).toISOString(),repertoireByStudent:{[studentId]:"Rook endings"},idempotencyKey:randomUUID(),confirmed:true});
 const eventId=event.event.id as string;
 const portal=await createScopedPortalAccess(call,page,{studentId,workplaceId,permissions:["calendar","event_rsvp"]});
 await run("ccp_events_portal_invitations_create",{eventId,portalGrantId:portal.grantId,idempotencyKey:randomUUID(),confirmed:true});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const signed=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 expect((await signed.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const invoice=await nativeInvoiceFixture(db,signed,{amounts:[9000],source:"period",currency:"ILS",name:"Synthetic invoice payer",notes:"Synthetic teaching"});
 const invoiceId=invoice.id;
 const billingAccountId=invoice.scope.billingAccountId;
 // Review the relocated student relationship and payer surfaces with actual
 // owner-scoped records, not a seeded fake card. The contact and payer retain
 // distinct identities and the portal grant does not imply finance permission.
 await run("ccp_student_billing_assignments_create",{studentId,workplaceId,billingAccountId:billingAccountId,effectiveFrom:"2042-06-01",effectiveTo:null,idempotencyKey:randomUUID(),confirmed:true});
 const linkedContacts=await run("ccp_student_contacts_list",{studentId});
 expect(linkedContacts.some((x:{contactId:string})=>x.contactId===portal.contactId)).toBe(true);
 const assignments=await run("ccp_student_billing_assignments_list",{studentId});
 expect(assignments.assignments.some((x:{billingAccountId:string})=>x.billingAccountId===billingAccountId)).toBe(true);
 await page.goto("/students/"+studentId+"#student-relationships");
 const relations=page.locator("#student-relationships:visible");
 await expect(relations).toHaveCount(1);
 await expect(relations.getByRole("list",{name:"Payer assignment history"}).getByText("Synthetic invoice payer",{exact:true})).toBeVisible();
 await expect(relations.getByTestId("payer-workplace")).toHaveValue(workplaceId);
 await capture(page,testInfo,"student-relationships-populated");
 await page.goto("/students/"+studentId+"#student-finance");
 await expect(page.locator("#student-finance:visible")).toHaveCount(1);
 await expect(page.locator("#student-relationships")).toHaveCount(0);
 await capture(page,testInfo,"student-finance-populated");
 const archivedStudent=await run("ccp_students_create",{name:"Synthetic archived learner",idempotencyKey:randomUUID()});
 const archivedId=archivedStudent.entityId as string;
 const preview=await run("ccp_students_lifecycle_preview",{studentId:archivedId});
 expect(preview.canArchive).toBe(true);
 await run("ccp_students_lifecycle_commit",{studentId:archivedId,mode:"archive",expectedUpdatedAt:preview.expectedUpdatedAt,selectedWorkplaceIds:[],requestId:randomUUID(),confirmed:true,reason:"Synthetic archived directory and profile review"});
 expect((await run("ccp_students_lifecycle_preview",{studentId:archivedId})).archived).toBe(true);
 await page.goto("/students?show=archived&q=Synthetic%20archived%20learner");
 const archivedRow=page.locator('#workspace-main [data-student-directory-id="'+archivedId+'"]:visible');
 await expect(archivedRow).toHaveCount(1);
 await capture(page,testInfo,"student-archived-directory");
 await archivedRow.click();
 await expect(page.locator("#workspace-main article h1:visible")).toContainText("Synthetic archived learner");
 await page.locator(".ccp-student-manage").getByRole("button",{name:"Manage student",exact:true}).click();
 await expect(page.getByRole("button",{name:"Restore",exact:true})).toBeVisible();
 await capture(page,testInfo,"student-archived-profile");
 await page.getByRole("button",{name:"Restore",exact:true}).click();
 await expect(page.getByText("Review return from archive",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Confirm reactivation and selected workplaces"})).toBeDisabled();
 await capture(page,testInfo,"student-archived-reactivation-review");
 await page.getByRole("button",{name:"Cancel review",exact:true}).click();
 expect((await run("ccp_students_lifecycle_preview",{studentId:archivedId})).archived).toBe(true);

 await page.goto("/events/"+eventId);
 const record=page.locator("#workspace-main [data-event-record]:visible");
 await expect(record).toHaveCount(1);
 await expect(record.getByRole("heading",{name:"Synthetic event detail",exact:true})).toBeVisible();
 await expect(record.getByLabel("Title",{exact:true})).toHaveCount(0);
 await record.getByRole("button",{name:"Edit",exact:true}).click();
 await record.getByLabel("Title",{exact:true}).fill("Synthetic cancelled edit");
 await record.getByRole("button",{name:"Cancel",exact:true}).click();
 expect((await run("ccp_events_detail",{eventId})).event.title).toBe("Synthetic event detail");
 await record.getByRole("button",{name:"Edit",exact:true}).click();
 await record.getByLabel("Title",{exact:true}).fill("Synthetic reviewed event");
 await record.getByRole("button",{name:"Save changes",exact:true}).click();
 await expect(record.getByRole("heading",{name:"Synthetic reviewed event",exact:true})).toBeVisible();
 expect((await run("ccp_events_detail",{eventId})).event.title).toBe("Synthetic reviewed event");
 const deleteAction=record.getByRole("button",{name:"Delete",exact:true});
 await deleteAction.focus();await deleteAction.press("Enter");
 const confirmation=page.getByRole("alertdialog");
 await expect(confirmation).toBeVisible();
 await expect(confirmation.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
 await page.keyboard.press("Shift+Tab");
 await expect(confirmation.getByRole("button",{name:"Delete",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");
 await expect(confirmation.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
 await capture(page,testInfo,"event-delete-review");
 await page.keyboard.press("Escape");
 await expect(confirmation).toBeHidden();
 await expect(deleteAction).toBeFocused();
 expect((await run("ccp_events_detail",{eventId})).event.title).toBe("Synthetic reviewed event");
 await page.goto("/billing/"+invoiceId);
 const bill=page.locator("#workspace-main [data-invoice-record]:visible");
 await expect(bill).toHaveCount(1);
 const original=await run("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true});
 expect(original).toMatchObject({status:"draft",previewTotalMinor:9000,notes:"Synthetic teaching"});
 const edit=()=>bill.getByRole("region",{name:"Edit draft",exact:true});
 await bill.getByRole("button",{name:"Edit draft",exact:true}).click();
 await expect(edit().getByLabel("Notes",{exact:true})).toHaveValue("Synthetic teaching");
 await expect(edit()).toContainText("ILS");
 await expect(edit().getByLabel("Line description")).toHaveCount(0);
 await edit().getByLabel("Notes",{exact:true}).fill("Discarded edit");
 await edit().getByRole("button",{name:"Cancel",exact:true}).click();
 expect(await run("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true})).toEqual(original);
 await bill.getByRole("button",{name:"Edit draft",exact:true}).click();
 await edit().getByLabel("Notes",{exact:true}).fill("Reviewed synthetic teaching");
 await edit().getByRole("button",{name:"Save reviewed draft",exact:true}).click();
 const draftSaved=page.waitForResponse(r=>r.url().endsWith("/api/coaching/invoice.saveDraft")&&r.request().method()==="POST");
 await page.getByRole("alertdialog").getByRole("button",{name:"Confirm",exact:true}).click();
 const draftResponse=await draftSaved;
 expect(draftResponse.status(),await draftResponse.text()).toBe(200);
 expect(await draftResponse.json()).toMatchObject({invoiceId,revision:original.revision+1});
 await expect(edit()).toHaveCount(0);
 await expect(bill.getByText("Reviewed synthetic teaching",{exact:true})).toBeVisible();
 const invoiceRead=await page.request.get("/api/billing/invoices/"+invoiceId);
 expect(invoiceRead.status()).toBe(200);
 const saved=await invoiceRead.json();
 expect(saved).toMatchObject({notes:"Reviewed synthetic teaching",revision:original.revision+1,previewTotalMinor:9000});
 // A reviewed document revision releases old line identities but retains
 // the exact underlying obligation, amount and allocation.
 expect(saved.items).toEqual(original.items.map((item:Record<string,unknown>)=>({...item,lineId:expect.any(String)})));
 expect(saved.items[0].lineId).not.toBe(original.items[0].lineId);
 const history=await db.from("invoice_items").select("id,obligation_id,released_at,display_amount_minor").eq("invoice_id",invoiceId);
 expect(history.error).toBeNull();
 expect(history.data).toHaveLength(2);
 expect(history.data).toEqual(expect.arrayContaining([
  {id:original.items[0].lineId,obligation_id:original.items[0].obligationId,released_at:expect.any(String),display_amount_minor:9000},
  {id:saved.items[0].lineId,obligation_id:original.items[0].obligationId,released_at:null,display_amount_minor:9000},
 ]));
 expect(await run("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true})).toEqual(saved);
 const guestContext=await browser.newContext();
 try{
  const guest=await guestContext.newPage();
  for(const [locale,theme,width,height] of matrix){
   const suffix=[locale,theme,width].join("-");
   await setPresentation(page,locale,theme,width,height);
   const details=[["event","/events/"+eventId,"Synthetic reviewed event"],["invoice","/billing/"+invoiceId,"Synthetic invoice payer"],["lesson","/coaching/lessons/"+lesson.session.id,"Synthetic detail lesson"]] as const;
   for(const [name,path,title] of details){
    await page.goto(path);
    await expect(page.locator("#workspace-main h1:visible")).toHaveCount(1);
    await expect(page.locator("#workspace-main h1:visible")).toContainText(title);
    await capture(page,testInfo,"detail-"+name+"-"+suffix);
   }
   await page.goto("/events/new");
   await expect(page.locator("#workspace-main form:visible").first()).toBeVisible();
   await capture(page,testInfo,"event-create-"+suffix);
   // The teacher-only light preference is not a public portal theme.
   if(theme==="light")continue;
   await guest.setViewportSize({width,height});
   const pref=await guest.request.post("/api/preferences/locale",{data:{locale}});expect(pref.status()).toBe(200);
   // The guest capability itself is never part of the screenshot name or manifest.
   const result=await guest.goto("http://localhost:3000/portal/"+portal.token);
   expect(result?.status()).toBe(200);
   await expect(guest.locator(".ccp-portal-frame h1:visible")).toBeVisible();
   await expect(guest.locator("#portal-calendar")).toBeVisible();
   await expect(guest.locator("#portal-events")).toBeVisible();
   await expect(guest.locator("#portal-finance")).toHaveCount(0);
   await expect(guest.locator("#portal-notes")).toHaveCount(0);
   await expect(guest.locator("html")).toHaveAttribute("lang",locale);
   await capture(guest,testInfo,"portal-scope-"+locale+"-public-"+width);
  }
  const calendarUrl="http://localhost:3000/api/portal/"+encodeURIComponent(portal.token)+"/calendar";
  const beforeRevocation=await guest.request.get(calendarUrl);
  expect(beforeRevocation.status()).toBe(200);
  expect(await beforeRevocation.text()).toContain("BEGIN:VCALENDAR");
  await run("ccp_portal_grants_revoke",{grantId:portal.grantId,expectedRevision:2,idempotencyKey:randomUUID(),confirmed:true});
  // Unlike streamed HTML, this non-streaming capability endpoint must return a hard 404.
  const denied=await guest.request.get(calendarUrl);
  expect(denied.status()).toBe(404);
  expect(denied.headers()["cache-control"]).toContain("no-store");
  expect(await denied.json()).toEqual({error:"Not found"});
  const revokedPage=await guest.reload();
  expect([404,200]).toContain(revokedPage?.status());
  await expect(guest.locator("[data-public-not-found]:visible")).toHaveCount(1);
  await expect(guest.locator(".ccp-portal-frame")).toHaveCount(0);
  await expect(guest.locator("#portal-calendar, #portal-events, #portal-finance, #portal-notes")).toHaveCount(0);
  expect(await revokedPage?.text()).not.toContain("Synthetic secondary learner");
  expect(await revokedPage?.text()).not.toContain("Synthetic reviewed event");
  await expect.poll(()=>guest.locator('meta[name="robots"]').evaluateAll(nodes=>nodes.some(node=>(node.getAttribute("content")??"").includes("noindex")))).toBe(true);
  await capture(guest,testInfo,"portal-revoked");
 }finally{await guestContext.close();}
});

test("inline student creation preserves the directory and selects the saved record",async({page,isolatedTeacher})=>{
 await login(page,isolatedTeacher);
 await page.goto("/students");
 const trigger=page.getByTestId("add-student-open");
 await expect(trigger).toHaveCount(1);
 await expect(trigger).toBeVisible();
 await expect(page.getByText("No students yet",{exact:true})).toBeVisible();
 await expect(page.getByText("Select Add Student to create your first student.")).toHaveCount(0);
 await trigger.click();
 const dialog=page.getByTestId("inline-student-create");
 await expect(page.getByRole("dialog",{name:"Add Student"})).toHaveCount(0);
 await expect(dialog).toBeVisible();
 await expect(page).toHaveURL(/\/students$/);
 await expect(dialog.getByLabel("Student name")).toBeFocused();
 await expect(dialog.getByLabel("Email")).not.toBeVisible();
 await page.keyboard.press("Escape");
 await expect(dialog).toHaveCount(0);
 await expect(trigger).toBeFocused();
 await page.setViewportSize({width:360,height:812});
 await trigger.click();
 await expect(dialog).toBeVisible();
 await dialog.getByLabel("Student name").fill("Overlay learner");
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 await dialog.getByLabel("Student name").press("Enter");
 await expect(page).toHaveURL(/\/students\/[^/?]+/);
 await expect(page.getByRole("heading",{name:"Overlay learner",exact:true})).toBeVisible();
 await page.setViewportSize({width:1440,height:900});
 await expect(page.locator('a[data-student-directory-id][aria-current="page"]')).toContainText("Overlay learner");
 await expect(trigger).toBeVisible();
 await trigger.click();
 await expect(dialog.getByLabel("Student name")).toBeFocused();
 await page.keyboard.press("Escape");
 await page.goto("/students");
 await expect(page.getByTestId("add-student-open")).toBeVisible();
 await expect(page.getByRole("link",{name:/^Overlay learner/})).toBeVisible();
 await page.goto("/students?q=not-matching");
 await expect(page.getByTestId("add-student-open")).toBeVisible();
 await page.getByTestId("add-student-open").click();
 await expect(dialog).toBeVisible();
 await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
 await expect(page).toHaveURL(/\/students\?q=not-matching$/);
});

test("Materials directory keeps keyboard focus, board and controls together",async({page,request,isolatedTeacher},info)=>{
 test.setTimeout(120000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 for(const title of ["King walk","Rook lift"]){
  const item=await call("ccp_learning_materials_create",{kind:"game",title,description:"",sourceUrl:null,
   details:{pgn:"1. e4 e5 2. Nf3 Nc6 *",result:"*"},requestId:randomUUID()});
  expect(item.error).toBeUndefined();
 }
 await page.setViewportSize({width:1728,height:989});
 await page.goto("/learning");
 const rows=page.locator("[data-material-id] button");
 await expect(rows).toHaveCount(2);
 const first=rows.first(),last=rows.last();
 // Streaming can insert both rows into a hidden document fragment before
 // the browser can focus them. Verify the real tab origin as well as the target.
 await expect(first).toBeVisible();
 await expect(last).toBeVisible();
 await first.focus();
 await expect(first).toBeFocused();
 await page.keyboard.press("Tab");
 await expect(last).toBeFocused();
 await page.keyboard.press("ArrowDown");
 await expect(last).toBeFocused();
 await page.keyboard.press("Home");
 await expect(first).toBeFocused();
 await page.keyboard.press("Enter");
 const next=page.getByRole("button",{name:"Next move",exact:true});
 await expect(next).toBeFocused();
 await expect(page.locator(".ccp-material-replay-moves button")).toHaveText(["1. e4","e5","2. Nf3","Nc6"]);
 await expect(page.locator('[data-use="students"]')).toHaveText("0");
 await page.keyboard.press("ArrowRight");
 await expect(page.locator(".ccp-material-replay")).toHaveAttribute("data-ply","1");
 await expect(next).toBeInViewport({ratio:1});
 const studentMetric=page.getByRole("button",{name:"Students 0",exact:true});
 await studentMetric.click();
 await expect(page.locator(".ml-use-list")).toBeVisible();
 await expect(page.locator(".ml-placements")).toBeHidden();
 await page.locator(".ml-use-list header button").click();
 await expect(studentMetric).toBeFocused();
 await expect(page.locator(".ccp-material-replay")).toHaveAttribute("data-ply","1");
 await next.focus();
 const board=page.locator(".ccp-material-replay-board");
 expect((await board.boundingBox())!.width).toBeGreaterThan(500);
 await page.keyboard.press("Escape");
 await expect(first).toBeFocused();
 await last.click();
 await expect(page.locator(".ml-use")).toBeVisible();
 const duplicateReads:string[]=[];
 const watch=(req:import("@playwright/test").Request)=>{if(new URL(req.url()).pathname.includes("/materials"))duplicateReads.push(req.url());};
 page.on("request",watch);
 await first.click();
 await expect(page.locator(".ml-preview h2")).toHaveText(await first.locator("bdi").innerText());
 await expect(page.locator(".ml-use")).toBeVisible();
 await expect(page.locator(".ml-placements")).toBeVisible();
 page.off("request",watch);
 expect(duplicateReads).toEqual([]);
 const search=page.getByRole("searchbox",{name:"Search learning materials"});
 await search.fill("Rook lift");
 await expect(rows).toHaveCount(1);
 await expect(rows).toContainText("Rook lift");
 await search.clear();
 await expect(rows).toHaveCount(2);
 for(const [locale,width,theme] of [["he",1440,"light"],["ru",900,"dark"],["en",320,"light"]] as const){
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
  await page.setViewportSize({width,height:900});
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("dir",locale==="he"?"rtl":"ltr");
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  await page.addStyleTag({content:"html{font-size:125%!important}body{overflow-y:scroll}"});
  await expect(first).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await first.click();
  await expect(board.getByRole("gridcell")).toHaveCount(64);
  await expect(board).toHaveAttribute("dir","ltr");
  const rect=(await board.boundingBox())!;
  expect(Math.abs(rect.width-rect.height)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await expect(page.locator(".ml-info .ccp-record-section")).toBeVisible();
  await expect(page.locator(".ml-info .ccp-record-section [role=status]")).toHaveCount(0);
  await page.screenshot({path:info.outputPath("materials-"+locale+".png"),animations:"disabled"});
 }
});


test("Home opens real records before the first sidebar responses and honors a direct student click",async({page,request,isolatedTeacher},info)=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const made=await call("ccp_students_create",{name:"Synthetic learner",idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();
 const studentId=made.data.entityId as string;
 const scope=await call("ccp_workplace_context_get",{});
 expect(scope.error).toBeUndefined();
 const workplaceId=scope.data.workplaces[0].id as string;
 expect((await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();
 const startsAt=new Date(Date.now()+86400000).toISOString();
 const lesson=await call("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified", workplaceId,studentId,title:"Synthetic rook ending lesson",durationMinutes:45,startsAt,idempotencyKey:randomUUID()});
 expect(lesson.error).toBeUndefined();
 const material=await call("ccp_learning_materials_create",{kind:"puzzle",title:"Synthetic rook ending resource",description:"Training fixture",sourceUrl:null,details:{fen:"8/5pk1/6p1/8/8/5K2/5R2/8 w - - 0 1",solution:null,themes:["endgame"]},requestId:randomUUID()});
 expect(material.error).toBeUndefined();
 const materialId=material.data.material.id as string;
 await page.setViewportSize({width:1440,height:900});
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const primary=(url:URL)=>["/students","/coaching","/schedule","/learning","/settings"].includes(url.pathname);
 await page.route(primary,async route=>{
  await gate;
  await route.continue();
 });
 const rail=page.locator(".ccp-shell-sidebar nav");
 const start=page.locator("[data-workspace-start]");
 const open=async(path:string)=>{
  await rail.locator('a[href="'+path+'"]').click({noWaitAfter:true});
  await expect(start).toHaveAttribute("data-workspace-start",path);
  await expect(page.locator(".ccp-home-page")).toBeHidden();
  await expect(start.locator("input,textarea")).toHaveCount(0);
 };
 try{
  await page.goto("/dashboard");
  await open("/schedule");
  await expect(start.locator(".ws-slot").filter({hasText:"Synthetic rook ending lesson"})).toBeVisible();
  await open("/coaching");
  await expect(start.locator(".ws-slot").filter({hasText:"Synthetic rook ending lesson"})).toHaveAttribute("href","/coaching/lessons/"+lesson.data.session.id);
  await open("/learning");
  await expect(start.getByRole("link",{name:"Synthetic rook ending resource"})).toHaveAttribute("href","/learning?material="+materialId+"#material-library");
  await capture(page,info,"instant-materials");
  await open("/settings");
  await expect(start.locator('a[href="/settings#scheduling-policy"]')).toBeVisible();
  await open("/students");
  const learner=start.getByRole("link",{name:"Synthetic learner"});
  await expect(learner).toHaveAttribute("href","/students/"+studentId);
  await capture(page,info,"instant-students");
  await learner.press("Enter");
 }finally{release();}
 await expect(page.locator("[data-student-detail] h1 button")).toHaveText("Synthetic learner");
 await expect(page).toHaveURL(new RegExp("/students/"+studentId+"$"));
 await expect(start).toHaveCount(0);
 await page.unroute(primary);
 // A fresh document rules out a warmed destination taking the shortcut.
 for(const [source,target] of [["/schedule","/students"],["/coaching","/schedule"]]){
  let resume!:()=>void;
  const hold=new Promise<void>(resolve=>{resume=resolve;});
  const matches=(url:URL)=>url.pathname===target;
  await page.route(matches,async route=>{await hold;await route.continue();});
  try{
   const day=startsAt.slice(0,10);
   await page.goto(source==="/schedule"?source+"?week="+day:source);
   await rail.locator('a[href="'+target+'"]').click({noWaitAfter:true});
   await expect(start).toHaveAttribute("data-workspace-start",target);
   if(target==="/students")await expect(start.getByRole("link",{name:"Synthetic learner"})).toBeVisible();
   else await expect(start.locator(".ws-slot").filter({hasText:"Synthetic rook ending lesson"})).toHaveAttribute("href",new RegExp("#calendar-detail-"+lesson.data.session.id+"$"));
  }finally{resume();}
  await expect(page).toHaveURL(new RegExp(target+"$"));
  await expect(start).toHaveCount(0);
  await page.unroute(matches);
 }
});
