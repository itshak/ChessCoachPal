import {expect,test,type Page,type TestInfo,type APIRequestContext} from "@playwright/test";
import {signInAsTeacher,SEED_TEACHER} from "./helpers/auth";
import {delegatedTool} from "./helpers/delegated-mcp";
import {nativeInvoiceFixture} from "./helpers/native-invoice";
import {createScopedPortalAccess} from "./helpers/canonical-payer";
import {createClient} from "@supabase/supabase-js";
import {randomUUID} from "node:crypto";
import {calendarDateRangeLabel} from "../lib/calendar-display";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {mkdir,writeFile} from "node:fs/promises";
import axe from "axe-core";
import {performance as clock} from "node:perf_hooks";

// Skip at suite registration, before any isolated-teacher fixture is started.
test.skip(process.env.CCP_VISUAL_REVIEW!=="1","Dedicated synthetic screenshot workflow");
if(process.env.CCP_VISUAL_REVIEW==="1"){
 const urls=[process.env.PLAYWRIGHT_BASE_URL??"http://localhost:3000",process.env.NEXT_PUBLIC_SUPABASE_URL??""];
 if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||urls.some(value=>!value||!["localhost","127.0.0.1","[::1]"].includes(new URL(value).hostname)))
  throw new Error("Visual review requires a dedicated hosted runner and loopback-only app/database");
}
const routes=["dashboard","schedule","students","coaching","learning","settings","reports","contacts","events","billing","account","ai-connections","help"];
const main="#workspace-main";
const loaders=main+" [data-workspace-loading]:visible, "+main+" [aria-busy=true]:visible";
const profiles=[
 {name:"desktop-en-dark",locale:"en",theme:"dark",width:1440,height:900},
 {name:"desktop-ru-dark",locale:"ru",theme:"dark",width:1440,height:900},
 {name:"mobile-he-dark",locale:"he",theme:"dark",width:390,height:844},
 {name:"mobile-ru-dark",locale:"ru",theme:"dark",width:390,height:844},
 {name:"mobile-320-en-light",locale:"en",theme:"light",width:320,height:720},
 {name:"mobile-375-he-light",locale:"he",theme:"light",width:375,height:812},
 {name:"mobile-430-ru-light",locale:"ru",theme:"light",width:430,height:932},
 {name:"tablet-768-he-dark",locale:"he",theme:"dark",width:768,height:1024},
 {name:"tablet-en-dark",locale:"en",theme:"dark",width:1024,height:768},
 {name:"desktop-en-light",locale:"en",theme:"light",width:1440,height:900},
] as const;
type Profile={name:string;locale:"en"|"he"|"ru";width:number;height:number;theme:"light"|"dark"};
type Evidence={screen:string;path:string;ready:boolean;loading:boolean;words:number;overflowPx:number;pageHeight:number;viewport:string;heading:string;files:string[]};
function guard(baseURL:string|undefined){
 for(const value of [baseURL,process.env.NEXT_PUBLIC_SUPABASE_URL]){
  expect(value,"A disposable loopback app and DB are mandatory").toBeTruthy();
  expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(value!).hostname);
 }
 expect(process.env.CI).toBe("true");
 expect(process.env.GITHUB_ACTIONS).toBe("true");
}
async function configure(page:Page,profile:Profile){
 const saved=await page.request.put("/api/auth/update-profile",{data:{preferredLocale:profile.locale}});
 expect(saved.ok()).toBeTruthy();
 await page.evaluate(theme=>localStorage.setItem("chesscoachpal-teacher-theme",theme),profile.theme);
 await page.setViewportSize({width:profile.width,height:profile.height});
}
async function capture(page:Page,info:TestInfo,screen:string,path:string,profile:Profile,expectedHeading?:string):Promise<Evidence>{
 await page.goto(path,{waitUntil:"domcontentloaded"});
 await expect(page.locator(main)).toBeVisible();
 if(expectedHeading)await expect(page.locator(main).getByRole("heading",{level:1,name:expectedHeading,exact:true})).toBeVisible();
 await expect(page.locator("html")).toHaveAttribute("lang",profile.locale);
 await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",profile.theme);
 // Actual rendered content, never disable loading or hide defects in CSS.
 const ready=await page.locator(loaders).count()===0 || await expect(page.locator(loaders)).toHaveCount(0,{timeout:12000}).then(()=>true,()=>false);
 await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
 // Observe bounded DOM text stability for unmarked asynchronous widgets.
 let last="",stable=0;
 for(let i=0;i<15&&stable<3;i++){
  const text=await page.locator(main).innerText();
  stable=text===last?stable+1:0;last=text;
  await page.waitForTimeout(200);
 }
 const metrics=await page.locator(main).evaluate(el=>({
  words:((el as HTMLElement).innerText.match(/\S+/g)??[]).length,
  overflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),
  pageHeight:document.documentElement.scrollHeight,
  heading:el.querySelector("h1")?.textContent?.trim()??"",
 }));
 const files=[screen+"-viewport.png",screen+"-full.png"];
 await page.screenshot({path:info.outputPath(files[0]),animations:"disabled"});
 await page.screenshot({path:info.outputPath(files[1]),fullPage:true,animations:"disabled"});
 const url=new URL(page.url());
 expect(url.pathname).toBe(new URL(path,page.url()).pathname);
 return {screen,path:path.replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi,":synthetic-id"),ready,loading:await page.locator(loaders).count()>0,viewport:profile.width+"x"+profile.height,...metrics,files};
}
/** Synthetic-only diagnostics: record current review stage and an allowlisted
 * error signature, not URLs, identity, arbitrary React payload, or credentials. */
function diagnosticError(error:Error,stage:string){
 const reason=error.message.match(/ResizeObserver loop[^.]*|Minified React error #\d+|Load failed|AbortError|FetchEvent|cancelled|canceled|request was aborted|unhandled promise rejection|The operation was aborted|The Internet connection appears to be offline|access control checks|SyntaxError|ReferenceError|TypeError|InvalidStateError|SecurityError|hydration/i)?.[0]??error.name;
 const frames=Array.from(error.stack?.matchAll(/[a-zA-Z0-9._-]+\.js:\d+:\d+/g)??[],m=>m[0]).slice(0,4);
 return {stage,reason,frames};
}
async function report(info:TestInfo,rows:Evidence[],errors:number,extra:unknown={}){
 await mkdir(info.outputDir,{recursive:true});
 await writeFile(info.outputPath("review-manifest.json"),JSON.stringify({rows,pageErrors:errors,extra},null,2));
}
const deep=[
 ["calendar-recurring","/schedule#recurring-slots"],["calendar-makeup","/schedule#makeup"],
 ["lessons-management","/coaching#coaching-admin"],["lessons-completion","/coaching#lesson-completion"],["lessons-capture","/coaching?capture=1"],
 ["settings-calendar","/settings#scheduling-policy"],["settings-billing","/settings#billing-policy"],["settings-workplaces","/settings#workplace-policy"],["settings-compensation","/settings#compensation"],
 ["learning-lichess","/learning#lichess-library"],["learning-evidence","/learning#learning-evidence"],
 ["account-security","/account#security"],["account-connections","/account#connections"],["account-preferences","/account#preferences"],["account-data","/account#data-management"],["events-new","/events/new"],
 ["student-overview","/students/:studentId"],
 ["student-learning","/students/:studentId#student-learning"],
 ["student-ratings","/students/:studentId#student-ratings"],
 ["student-materials","/students/:studentId#student-materials"],
 ["student-progress","/students/:studentId#student-progress"],
 ["student-contacts","/students/:studentId#student-relationships"],
 ["student-finance","/students/:studentId#student-finance"],
 ["student-reports","/students/:studentId#student-reports"],
 ["lesson-detail","/coaching/lessons/:lessonId"],["event-detail","/events/:eventId"],["invoice-detail","/billing/:invoiceId"],
] as const;
const mobileDeep=deep.filter(([name])=>["calendar-recurring","lessons-management","lessons-completion","settings-billing","settings-compensation","learning-lichess","account-security","account-preferences","account-data","events-new","student-overview","student-materials","student-progress","student-contacts","student-finance","student-reports","lesson-detail","event-detail","invoice-detail"].includes(name));
type ReviewFixture={studentId:string;lessonId:string;eventId:string;invoiceId:string;portalToken:string};
const detailNames={student:"Synthetic visual detail learner",lesson:"Synthetic visual detail lesson",event:"Synthetic visual detail event",invoice:"Synthetic visual detail payer"};
/** Actual signed writes in the dedicated synthetic visual DB. No fake route IDs. */
async function provisionReviewDetails(page:Page,request:APIRequestContext):Promise<ReviewFixture>{
 const call=await delegatedTool(page,request);
 const run=async(name:string,args:Record<string,unknown>)=>{
  const reply=await call(name,args);expect(reply.error,name).toBeUndefined();return reply.data;
 };
 const studentId=(await run("ccp_students_create",{name:detailNames.student,idempotencyKey:randomUUID()})).entityId as string;
 const workplaceId=(await run("ccp_workplaces_create",{name:"Synthetic visual venue",timezone:"Asia/Jerusalem",currency:"ILS",locale:"en",policy:{},idempotencyKey:randomUUID()})).entityId as string;
 await run("ccp_workplaces_enroll",{studentId,workplaceId,idempotencyKey:randomUUID()});
 const lessonId=(await run("ccp_sessions_create",{
  groupId:null,adHocStudents:null,location:null,confirmed:true,durationResolution:"specified",
  studentId,workplaceId,title:detailNames.lesson,durationMinutes:45,startsAt:new Date(Date.now()+2*86400000).toISOString(),idempotencyKey:randomUUID()
 })).session.id as string;
 const eventId=(await run("ccp_events_create",{title:detailNames.event,workplaceId,studentIds:[studentId],location:"Synthetic tournament hall",description:"Review the rook ending plan",startsAt:new Date(Date.now()+8*86400000).toISOString(),repertoireByStudent:{[studentId]:"Rook endings"},idempotencyKey:randomUUID(),confirmed:true})).event.id as string;
 const portal=await createScopedPortalAccess(call,page,{studentId,workplaceId,permissions:["calendar","event_rsvp"]});
 await run("ccp_events_portal_invitations_create",{eventId,portalGrantId:portal.grantId,idempotencyKey:randomUUID(),confirmed:true});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 const signed=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 expect((await signed.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 const invoice=await nativeInvoiceFixture(admin,signed,{amounts:[9000],source:"period",currency:"ILS",name:detailNames.invoice,notes:"Synthetic reviewed teaching"});
 await run("ccp_student_billing_assignments_create",{studentId,workplaceId,billingAccountId:invoice.scope.billingAccountId,effectiveFrom:"2042-06-01",effectiveTo:null,idempotencyKey:randomUUID(),confirmed:true});
 return {studentId,lessonId,eventId,invoiceId:invoice.id,portalToken:portal.token};
}
function materializeReviewPath(path:string,fixture:ReviewFixture){
 return path.replace(":studentId",fixture.studentId).replace(":lessonId",fixture.lessonId).replace(":eventId",fixture.eventId).replace(":invoiceId",fixture.invoiceId);
}
function headingForPath(path:string){
 return path.includes(":studentId")?detailNames.student:path.includes(":lessonId")?detailNames.lesson:path.includes(":eventId")?detailNames.event:path.includes(":invoiceId")?detailNames.invoice:undefined;
}
/** The same actual owned historical records and scoped portal are required by
 * both the full review and bounded diagnosis; no late untested fixture. */
async function captureHistoricalAndGuest(page:Page,browser:import("@playwright/test").Browser,baseURL:string|undefined,info:TestInfo,fixture:ReviewFixture,rows:Evidence[],issues:ReturnType<typeof diagnosticError>[],setStage:(stage:string)=>void,guestProfiles:readonly Profile[]){
 let stage="legacy-owned-student";
 const mark=(value:string)=>{stage=value;setStage(value);};
  await configure(page,profiles[0]);
  mark("legacy-owned-student");rows.push(await capture(page,info,stage,"/students/10000000-0000-0000-0000-000000000001",profiles[0],"Emma"));
  mark("legacy-owned-lesson");rows.push(await capture(page,info,stage,"/coaching/lessons/70000000-0000-0000-0000-000000000001",profiles[0],"Private chess lesson"));
  await expect(page.getByText("Historical lesson, read-only.",{exact:true})).toBeVisible();
  await expect(page.locator(".ls-actions a")).toHaveCount(0);
  await expect(page.locator(".ls-attendance")).toContainText("Emma");
  await expect(page.locator(".ls-attendance")).toContainText("Present");
  const guestContext=await browser.newContext({baseURL});
  try{
   const guest=await guestContext.newPage();guest.on("pageerror",e=>issues.push(diagnosticError(e,stage)));
   for(const profile of guestProfiles){
    mark(profile.name+"-scoped-portal");
    await guest.setViewportSize({width:profile.width,height:profile.height});
    await guest.emulateMedia({colorScheme:profile.theme});
    expect((await guest.request.post("/api/preferences/locale",{data:{locale:profile.locale}})).status()).toBe(200);
    await guest.goto("/portal/"+fixture.portalToken);
    await expect(guest.locator(".ccp-portal-frame h1")).toBeVisible();
    expect(new URL(guest.url()).pathname).toBe("/portal/"+fixture.portalToken);
    await expect(guest.locator("html")).toHaveAttribute("lang",profile.locale);
    await expect(guest.locator("#portal-calendar")).toBeVisible();
    await expect(guest.locator("#portal-events")).toContainText(detailNames.event);
    await expect(guest.locator("#portal-finance,#portal-notes")).toHaveCount(0);
    const metrics=await guest.locator(".ccp-portal-frame main").evaluate(el=>({
     words:((el as HTMLElement).innerText.match(/\S+/g)??[]).length,overflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),
     pageHeight:document.documentElement.scrollHeight,heading:el.querySelector("h1")?.textContent?.trim()??""
    }));
    expect(metrics.overflowPx).toBe(0);
    const files=[stage+"-viewport.png",stage+"-full.png"];
    await guest.screenshot({path:info.outputPath(files[0]),animations:"disabled"});await guest.screenshot({path:info.outputPath(files[1]),fullPage:true,animations:"disabled"});
    rows.push({screen:stage,path:"/portal/:synthetic-token",ready:true,loading:false,viewport:profile.width+"x"+profile.height,...metrics,files});
   }
  }finally{await guestContext.close();}
}
test("visual review: actual populated workspaces and details",async({page,baseURL,request,browser},info)=>{
 test.skip(process.env.CCP_VISUAL_REVIEW!=="1","Dedicated synthetic screenshot workflow");
 guard(baseURL);test.setTimeout(1200000);
 let stage="sign-in";const issues:ReturnType<typeof diagnosticError>[]=[];page.on("pageerror",e=>issues.push(diagnosticError(e,stage)));
 const rows:Evidence[]=[];
 try{
  const fixture=await provisionReviewDetails(page,request);
  for(const profile of profiles){
   await configure(page,profile);
   for(const route of routes){stage=profile.name+"-"+route;rows.push(await capture(page,info,stage,"/"+route,profile));}
   if(profile.name==="desktop-en-dark"){
    for(const [name,path] of deep){stage=profile.name+"-"+name;rows.push(await capture(page,info,stage,materializeReviewPath(path,fixture),profile,headingForPath(path)));}
   }else if(profile.name==="mobile-ru-dark"||profile.name==="mobile-375-he-light"){
    for(const [name,path] of mobileDeep){stage=profile.name+"-"+name;rows.push(await capture(page,info,stage,materializeReviewPath(path,fixture),profile,headingForPath(path)));}
   }
  }
  await captureHistoricalAndGuest(page,browser,baseURL,info,fixture,rows,issues,next=>{stage=next;},[profiles[0],profiles[2],profiles[3],profiles[5]]);
 }finally{
  await report(info,rows,issues.length,{issues});
  const saved=await page.request.put("/api/auth/update-profile",{data:{preferredLocale:"en"}});
  expect(saved.ok()).toBeTruthy();
 }
 expect(rows.length).toBe(routes.length*profiles.length+deep.length+mobileDeep.length*2+6);
 expect(issues,"Uncaught browser errors during capture").toEqual([]);
});
isolatedTeacherTest("visual review: actual empty account",async({page,baseURL,isolatedTeacher},info)=>{
 test.skip(process.env.CCP_VISUAL_REVIEW!=="1","Dedicated synthetic screenshot workflow");
 guard(baseURL);test.setTimeout(180000);
 let stage="sign-in";const issues:ReturnType<typeof diagnosticError>[]=[];page.on("pageerror",e=>issues.push(diagnosticError(e,stage)));
 const rows:Evidence[]=[];
 try{
  await page.goto("/login");
  await page.locator('form input[type=email]').fill(isolatedTeacher.email);
  await page.locator('form input[type=password]').fill(isolatedTeacher.password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL("**/dashboard");
  // The legacy owner route is a read-only compatibility path, not a broad
  // validation/tenant bypass. These are foreign seed IDs under an isolated teacher.
  for(const path of ["/students/10000000-0000-0000-0000-000000000001","/coaching/lessons/70000000-0000-0000-0000-000000000001","/students/not-a-uuid","/coaching/lessons/not-a-uuid"]){
   stage="foreign-or-malformed-detail";
   await page.goto(path);
   await expect(page.locator(".ccp-system-panel")).toBeVisible();
   await expect(page.locator("[data-student-detail],.ccp-lesson-detail")).toHaveCount(0);
  }
  for(const profile of [profiles[1],profiles[2],profiles[3]]){
   await configure(page,profile);
   for(const route of ["dashboard","schedule","students","coaching","settings","learning"]){
    stage="empty-"+profile.name+"-"+route;rows.push(await capture(page,info,stage,"/"+route,profile));
   }
  }
 }finally{await report(info,rows,issues.length,{issues});}
 expect(rows.length).toBe(18);
 expect(issues).toEqual([]);
});
test("visual review: immediate Lessons and Settings navigation, without hover lead time",async({page,baseURL},info)=>{
 test.skip(process.env.CCP_VISUAL_REVIEW!=="1","Dedicated synthetic screenshot workflow");
 guard(baseURL);test.setTimeout(120000);
 await signInAsTeacher(page);
 await configure(page,profiles[0]);
 await page.goto("/dashboard");
 await expect(page.locator(main+" h1").first()).toBeVisible();
 const metrics=[];
 for(const dwell of [0,35000]){
  for(const route of ["coaching","settings","coaching","settings"]){
   if(dwell&&metrics.length===4)await page.waitForTimeout(dwell);
   await page.evaluate(()=>{
    const m={active:true,frames:0,ms:0,last:performance.now()};
    Object.assign(window,{__visualNav:m});
    const tick=(now:number)=>{
     if(!m.active)return;
     if(Array.from(document.querySelectorAll("#workspace-main [data-workspace-loading]")).some(el=>el.getClientRects().length>0)){
      m.frames++;m.ms+=now-m.last;
     }
     m.last=now;requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
   });
   let rsc=0,reads=0;
   const track=(r:import("@playwright/test").Request)=>{
    const url=new URL(r.url());
    if(r.headers().rsc==="1"||url.searchParams.has("_rsc"))rsc++;
    if(url.pathname.startsWith("/api/"))reads++;
   };
   page.on("request",track);
   const start=clock.now();
   try{
    // Focus-free activation via the real anchor, no artificial 1.5s hover.
    await page.locator('.ccp-shell-sidebar a[href="/'+route+'"]').evaluate((el:HTMLAnchorElement)=>el.click());
    await page.waitForURL(url=>url.pathname==="/"+route);
    await expect(page.locator(main+" h1").first()).toBeVisible();
    await expect(page.locator(loaders)).toHaveCount(0);
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const visual=await page.evaluate(()=>{
     const m=(window as unknown as {__visualNav?:{active:boolean;frames:number;ms:number}}).__visualNav;
     if(!m)return null;
     m.active=false;return {frames:m.frames,ms:m.ms};
    });
    metrics.push({route,dwellBeforeBatchMs:dwell,readyMs:clock.now()-start,rsc,reads,visual,documentReload:visual===null});
   }finally{page.off("request",track);}
  }
 }
 await writeFile(info.outputPath("immediate-navigation.json"),JSON.stringify(metrics,null,2));
 expect(metrics.length).toBe(8);
});

isolatedTeacherTest("visual review: inline name-only creation",async({page,baseURL,isolatedTeacher},info)=>{
 guard(baseURL);test.setTimeout(120000);
 await page.goto("/login");
 await page.locator('form input[type=email]').fill(isolatedTeacher.email);
 await page.locator('form input[type=password]').fill(isolatedTeacher.password);
 await page.locator('form button[type=submit]').click();
 await page.waitForURL("**/dashboard");
 await configure(page,profiles[0]);
 await page.goto("/students");
 const trigger=page.getByTestId("add-student-open");
 await expect(trigger).toBeVisible();
 await page.screenshot({path:info.outputPath("student-create-empty.png"),animations:"disabled"});
 const start=clock.now();
 await trigger.click();
 const field=page.getByTestId("inline-student-create").getByLabel("Student name");
 await expect(field).toBeFocused();
 await field.fill("Synthetic reference learner");
 await page.screenshot({path:info.outputPath("student-create-inline.png"),animations:"disabled"});
 const submit=clock.now();
 await field.press("Enter");
 await expect(page).toHaveURL(/\/students\/[^/?]+/);
 await expect(page.getByRole("heading",{name:"Synthetic reference learner",exact:true})).toBeVisible();
 await expect(page.locator('a[data-student-directory-id][aria-current="page"]')).toContainText("Synthetic reference learner");
 const elapsed=clock.now()-submit;
 await expect(page.locator(loaders)).toHaveCount(0);
 await page.screenshot({path:info.outputPath("student-create-selected.png"),animations:"disabled"});
 await writeFile(info.outputPath("student-create-interactions.json"),JSON.stringify({
  pointerActivations:1,fillActions:1,enterActivations:1,submitToSelectedMs:elapsed,
  totalMsIncludingScreenshot:clock.now()-start
 },null,2));
 await configure(page,profiles[2]);
 await page.goto("/students");
 await expect(trigger).toBeVisible();
 await trigger.click();
 await expect(page.getByTestId("inline-student-create").locator("input")).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 await page.screenshot({path:info.outputPath("student-create-mobile-he.png"),animations:"disabled"});
});

for(const engine of ["chromium","webkit"] as const){
 isolatedTeacherTest("settled learner and keyboard editor on "+engine,async({baseURL,isolatedTeacher},info)=>{
  guard(baseURL);
  info.setTimeout(240000);
  const browser=await (await import("@playwright/test"))[engine].launch();
  const rows:Evidence[]=[];
  const issues:string[]=[];
  let stage="sign-in";
  function observe(page:Page){
   page.on("pageerror",error=>{
    // Never include request content, URLs, identity or credentials in artifacts.
    const reason=error.message.match(/ResizeObserver loop|Minified React error #\d+|Load failed|AbortError|FetchEvent|cancelled|canceled|request was aborted|unhandled promise rejection|The operation was aborted|The Internet connection appears to be offline|access control checks|SyntaxError|ReferenceError|TypeError|InvalidStateError|SecurityError|hydration/i)?.[0]??"uncaught";
    const frames=Array.from(error.stack?.matchAll(/[a-zA-Z0-9._-]+\.js:\d+:\d+/g)??[],m=>m[0]).slice(0,4);
    issues.push([stage,reason,...frames].join(" "));
   });
  }
  try{
   const page=await browser.newPage({baseURL,reducedMotion:"reduce"});
   observe(page);
   await page.goto("/login");
   const language=page.locator("#compact-language");
   await expect(language).toBeVisible();
   const size=await language.boundingBox();
   expect(size?.width).toBeGreaterThanOrEqual(44);
   expect(size?.height).toBeGreaterThanOrEqual(44);
   await page.locator("form input[type=email]").fill(isolatedTeacher.email);
   await page.locator("form input[type=password]").fill(isolatedTeacher.password);
   await page.locator("form button[type=submit]").click();
   await page.waitForURL("**/dashboard");
   stage="directory";
   await page.goto("/students");
   await page.getByTestId("add-student-open").click();
   const name="Synthetic long learner · Александра · אלכסנדרה";
   const field=page.getByTestId("inline-student-create").getByRole("textbox").first();
   stage="create";
   await field.fill(name);
   await field.press("Enter");
   const edit=page.locator(".ccp-name-trigger").filter({hasText:name});
   await expect(edit).toBeEnabled();
   const path=new URL(page.url()).pathname;
   expect(path).toMatch(/^\/students\/[\da-f-]+$/);
   // Compare fresh browser caches and a repeat in the same document. Never
   // serialize storage state, owner identifiers, request URLs or response bodies.
   const measurements=[];
   for(let sample=1;sample<=5;sample++){
    const session=await browser.newContext({baseURL,storageState:await page.context().storageState(),
     viewport:engine==="webkit"?{width:390,height:844}:{width:1440,height:900},reducedMotion:"reduce"});
    try{
     const run=await session.newPage();
     stage="latency-"+sample;
     observe(run);
     await run.bringToFront();
     await run.goto("/students",{waitUntil:"networkidle"});
     for(const phase of ["fresh","repeat"]){
      const row=run.locator("[data-student-directory-id]").filter({hasText:name});
      await expect(row).toBeVisible();
      const metric=await row.evaluate(async(el,expected)=>{
       performance.clearResourceTimings();
       const start=performance.now();
       (el as HTMLElement).click();
       let identityMs:number|undefined,actionableMs:number|undefined,editorMs:number|undefined;
       let evidenceMs:number|undefined;
       while(performance.now()-start<15000){
        await new Promise(requestAnimationFrame);
        const time=performance.now()-start;
        const detail=document.querySelector("[data-student-detail]");
        if(detail?.querySelector("h1")?.textContent?.trim()!==expected)continue;
        identityMs??=time;
        const edit=detail.querySelector<HTMLButtonElement>(".ccp-name-trigger:enabled");
        if(edit&&actionableMs===undefined){actionableMs=time;edit.click();}
        const field=detail.querySelector<HTMLInputElement>(".ccp-inline-identity input");
        if(field&&field.value===expected&&field===document.activeElement)editorMs??=time;
        if(detail.querySelector("#learner-evidence h3"))evidenceMs??=time;
        if(editorMs!==undefined&&evidenceMs!==undefined)break;
       }
       const entries=performance.getEntriesByType("resource") as PerformanceResourceTiming[];
       return {identityMs,actionableMs,editorMs,evidenceMs,requests:entries.length,
        bytes:entries.reduce((sum,entry)=>sum+entry.transferSize,0)};
      },name);
      measurements.push({sample,phase,...metric});
      expect(metric.editorMs).toBeDefined();
      expect(metric.evidenceMs).toBeDefined();
      await expect(run.locator(".ccp-inline-identity input")).toBeFocused();
      await run.keyboard.press("Escape");
      await expect(run.locator(".ccp-name-trigger")).toBeFocused();
      if(phase==="fresh"){
       await run.goBack();
       await expect(run).toHaveURL(/\/students$/);
      }
     }
    }finally{await session.close()}
   }
   await writeFile(info.outputPath("learner-latency.json"),JSON.stringify(measurements,null,2));
   await page.addInitScript(()=>{
    document.addEventListener("DOMContentLoaded",()=>{
     document.documentElement.style.fontSize=sessionStorage.getItem("review-text-size")??"100%";
    },{once:true});
   });
   for(const [profile,scale] of [[profiles[0],100],[profiles[2],125],[{...profiles[1],name:"mobile-ru-light",width:320,height:800,theme:"light"},200]] as const){
    await configure(page,profile);
    await page.evaluate(size=>sessionStorage.setItem("review-text-size",size+"%"),scale);
    const key=engine+"-"+profile.name+"-"+scale;
    for(const [view,hash] of [["overview",""],["skills","#student-progress"]] as const){
     stage=key+"-"+view;
     const row=await capture(page,info,stage,path+hash,profile);
     rows.push(row);
     expect(row.loading).toBe(false);
     expect(row.ready).toBe(true);
     await expect(page.locator("html")).toHaveAttribute("dir",profile.locale==="he"?"rtl":"ltr");
     await expect(edit).toBeEnabled();
     expect.soft(row.overflowPx,key+" "+view).toBeLessThanOrEqual(1);
     if(view==="skills")await expect(page.locator(".ccp-skill-tiles [role=slider]").first()).toBeVisible();
     await edit.focus();
     await page.keyboard.press("Enter");
     const input=page.locator(".ccp-inline-identity input");
     await expect(input).toBeFocused();
     await expect(input).toHaveValue(name);
     await page.keyboard.press("Escape");
     await expect(edit).toBeFocused();
    }
   }
  }finally{
   await browser.close();
   await report(info,rows,issues.length,{issues});
  }
  expect(issues).toEqual([]);
 });
}

test("visual review: anonymous public and authentication surfaces",async({browser,baseURL},info)=>{
 guard(baseURL);test.setTimeout(240000);
 const rows:Evidence[]=[];let errors=0;const accessibility:unknown[]=[];
 for(const profile of [profiles[0],profiles[2],profiles[3],profiles[4],profiles[5],profiles[6],profiles[7]]){
  const context=await browser.newContext({baseURL,viewport:{width:profile.width,height:profile.height},colorScheme:profile.theme,locale:profile.locale});
  try{
   const page=await context.newPage();page.on("pageerror",()=>errors++);
   const pref=await context.request.post("/api/preferences/locale",{data:{locale:profile.locale}});expect(pref.ok()).toBeTruthy();
   for(const path of ["/","/login","/reset-password","/hosting","/try","/offline","/not-found-visual-proof"]){
    await page.goto(path,{waitUntil:"domcontentloaded"});await expect(page.locator("h1").first()).toBeVisible();
    await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
    const metrics=await page.evaluate(()=>({words:(document.body.innerText.match(/\S+/g)??[]).length,overflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),pageHeight:document.documentElement.scrollHeight,heading:document.querySelector("h1")?.textContent?.trim()??""}));
    expect(metrics.overflowPx,profile.name+path).toBeLessThanOrEqual(2);
    if(path==="/"||path==="/login"){
     await page.addScriptTag({content:axe.source});
     const violations=await page.evaluate(async()=>{const engine=(window as unknown as {axe:{run:(options:unknown)=>Promise<{violations:Array<{id:string;impact:string;nodes:Array<{target:unknown}>}>}>}}).axe;return (await engine.run({runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}})).violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)}));});
     accessibility.push({profile:profile.name,path,violations});
     if(profile.width<=430){await page.evaluate(()=>document.documentElement.style.fontSize="200%");expect(await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),"200% text reflow "+profile.name+path).toBeLessThanOrEqual(2);await page.evaluate(()=>document.documentElement.style.fontSize="");}
    }
    const screen=profile.name+"-public-"+(path.slice(1)||"landing"),files=[screen+"-viewport.png",screen+"-full.png"];
    await page.screenshot({path:info.outputPath(files[0]),animations:"disabled"});await page.screenshot({path:info.outputPath(files[1]),fullPage:true,animations:"disabled"});
    rows.push({screen,path,ready:true,loading:false,viewport:profile.width+"x"+profile.height,...metrics,files});
   }
  }finally{await context.close()}
 }
 await report(info,rows,errors,{accessibility});expect(rows).toHaveLength(49);expect(errors).toBe(0);
});

test("visual review: hosted public consent, legal and no-write authentication modes",async({browser,baseURL},info)=>{
 guard(baseURL);test.skip(process.env.CHESSCOACHPAL_DEPLOYMENT!=="hosted","Separate disposable hosted-mode server");test.setTimeout(180000);
 const rows:Evidence[]=[];let errors=0;
 for(const profile of [profiles[0],profiles[2],profiles[3],profiles[4]]){
  const context=await browser.newContext({baseURL,viewport:{width:profile.width,height:profile.height},colorScheme:profile.theme,locale:profile.locale});
  try{
   const page=await context.newPage();page.on("pageerror",()=>errors++);
   expect((await context.request.post("/api/preferences/locale",{data:{locale:profile.locale}})).ok()).toBeTruthy();
   async function record(name:string,path:string){
    await expect(page.locator("h1").first()).toBeVisible();await page.evaluate(async()=>document.fonts.ready);
    const metrics=await page.evaluate(()=>({words:(document.body.innerText.match(/\S+/g)??[]).length,overflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),pageHeight:document.documentElement.scrollHeight,heading:document.querySelector("h1")?.textContent?.trim()??""}));
    expect(metrics.overflowPx,profile.name+name).toBeLessThanOrEqual(2);
    const screen=profile.name+"-hosted-"+name,files=[screen+"-viewport.png",screen+"-full.png"];
    await page.screenshot({path:info.outputPath(files[0]),animations:"disabled"});await page.screenshot({path:info.outputPath(files[1]),fullPage:true,animations:"disabled"});rows.push({screen,path,ready:true,loading:false,viewport:profile.width+"x"+profile.height,...metrics,files});
   }
   for(const path of ["/privacy","/terms"]){const res=await page.goto(path);expect(res?.status()).toBe(200);await record(path.slice(1),path);}
   await page.goto("/login");await record("signin","/login");
   // Exact UI mode transitions only; no form submission or contact with provider.
   await page.locator(".ccp-auth-panel form+p button").click();await expect(page.locator('form input[type="text"]')).toHaveCount(2);await record("signup","/login");
   await page.locator(".ccp-auth-panel form div button[type=button]").click();await expect(page.locator('form input[type="password"]')).toHaveCount(0);await record("waitlist","/login");
   await page.locator(".ccp-auth-panel form+p button").click();await page.locator(".ccp-auth-panel form p button").last().click();await expect(page.locator('form input[type="password"]')).toHaveCount(0);await record("forgot","/login");
  }finally{await context.close()}
 }
 await report(info,rows,errors);expect(rows).toHaveLength(24);expect(errors).toBe(0);
});


isolatedTeacherTest("visual review: mobile shared section menu is accessible and reachable",async({page,baseURL,isolatedTeacher},info)=>{
 guard(baseURL);
 await page.goto("/login");
 await page.locator('form input[type=email]').fill(isolatedTeacher.email);
 await page.locator('form input[type=password]').fill(isolatedTeacher.password);
 await page.locator('form button[type=submit]').click();
 await page.waitForURL("**/dashboard");
 const profile={name:"account-overflow",locale:"en",theme:"dark",width:320,height:720} as const;
 await configure(page,profile);await page.goto("/account");
 const more=page.getByRole("button",{name:"More sections",exact:true});
 await expect(more).toBeVisible();await more.click();
 await expect(page.getByRole("menuitem",{name:"Data management",exact:true})).toBeVisible();
 await page.screenshot({path:info.outputPath("account-overflow-menu.png"),animations:"disabled"});
 await page.getByRole("menuitem",{name:"Data management",exact:true}).click();
 await expect(page).toHaveURL(/#data-management$/);
 const selected=page.locator('.ccp-view-nav [data-view-id="data-management"]');
 await expect(selected).toHaveAttribute("aria-current","page");
 await expect.poll(()=>selected.evaluate(item=>{
  const nav=item.parentElement!,bounds=nav.getBoundingClientRect(),tab=item.getBoundingClientRect();
  const control=nav.querySelector(".ccp-secondary-views")!.getBoundingClientRect();
  return tab.left>=bounds.left-1&&tab.right<=bounds.right+1&&(tab.right<=control.left+1||tab.left>=control.right-1);
 })).toBe(true);
 await page.screenshot({path:info.outputPath("account-overflow-selected.png"),animations:"disabled"});
});


test("visual review: bounded browser error reproduction",async({page,baseURL,request,browser},info)=>{
 test.skip(process.env.CCP_VISUAL_DIAGNOSTIC!=="1","Diagnostic-only hosted run");
 guard(baseURL);test.setTimeout(360000);
 let stage="sign-in";const issues:ReturnType<typeof diagnosticError>[]=[];
 page.on("pageerror",e=>issues.push(diagnosticError(e,stage)));
 const rows:Evidence[]=[];
 const rangeComparisons:unknown[]=[];
 try{
  const fixture=await provisionReviewDetails(page,request);
  for(const profile of [profiles[0],profiles[2],profiles[3]]){
   await configure(page,profile);
   for(const route of routes){
    stage=profile.name+"-"+route;rows.push(await capture(page,info,stage,"/"+route,profile));
    if(route==="coaching"){
     const inputs=page.locator(".ls-dates input[type=date]");
     await expect(inputs).toHaveCount(2);
     const from=await inputs.nth(0).inputValue(),to=await inputs.nth(1).inputValue();
     const node=calendarDateRangeLabel(profile.locale,from,to);
     const browser=await page.evaluate(({locale,from,to})=>{
      const a=new Date(from+"T12:00:00Z"),b=new Date(to+"T12:00:00Z");
      const full=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}).formatRange(a,b);
      const f=new Intl.DateTimeFormat(locale,{month:"short",day:"numeric",timeZone:"UTC"});
      return {full,short:a.getUTCFullYear()===b.getUTCFullYear()?f.formatRange(a,b):f.format(a)+" – "+f.format(b)};
     },{locale:profile.locale,from,to});
     const control=page.locator(".ls-dates .ls-range");
     await expect(control.locator("bdi[aria-hidden=true]")).toHaveText(node.short);
     const fullName=await control.locator(".sr-only").innerText();
     expect(fullName.replace(/\s+/g," ")).toContain(node.full.replace(/\s+/g," "));
     // Synthetic dates only; retain exact code points to prove ICU variance.
     rangeComparisons.push({profile:profile.name,from,to,node,browser,differs:JSON.stringify(node)!==JSON.stringify(browser)});
    }
   }
   for(const [name,path] of deep.filter(([name])=>["student-learning","student-overview","lesson-detail","events-new","account-preferences","event-detail","invoice-detail"].includes(name))){
    stage=profile.name+"-"+name;rows.push(await capture(page,info,stage,materializeReviewPath(path,fixture),profile,headingForPath(path)));
   }
  }
  await captureHistoricalAndGuest(page,browser,baseURL,info,fixture,rows,issues,next=>{stage=next;},[profiles[0],profiles[2],profiles[3],profiles[5]]);
 }finally{await report(info,rows,issues.length,{issues,rangeComparisons});}
 expect(rows).toHaveLength(66);
 expect(rows.filter(r=>!r.ready||r.loading||r.overflowPx!==0)).toEqual([]);
 expect(issues,"Uncaught browser errors during bounded reproduction").toEqual([]);
});
