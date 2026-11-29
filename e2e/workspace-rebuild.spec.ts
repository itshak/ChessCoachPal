import {expect,type Page,type TestInfo,test as publicTest} from "@playwright/test";
import {randomUUID} from "node:crypto";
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
 await expect(page.locator(".ccp-material-workspace .ccp-inspector")).toHaveCount(0);
 await expect(page.locator(".ccp-material-workspace .ccp-inspector-toggle")).toHaveCount(0);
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
const matrix=[
 ["en","dark",1440,900],["en","dark",1024,768],["en","dark",390,844],
 ["ru","dark",1440,900],["he","dark",1440,900],["he","dark",390,844],
 ["en","light",1440,900]
] as const;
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
 const updated=await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}});
 expect(updated.status()).toBe(200);
 await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
}
test("empty teacher workspace locale and light-mode evidence",async({page,isolatedTeacher},testInfo)=>{
 test.setTimeout(360000);
 await login(page,isolatedTeacher);
 for(const [locale,theme,width,height] of matrix.slice(3)){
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
 test.setTimeout(360000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const made=await call("ccp_students_create",{name:"Synthetic learner",idempotencyKey:randomUUID()});
 expect(made.error).toBeUndefined();
 const studentId=made.data.entityId as string;
 const scope=await call("ccp_workplace_context_get",{});
 expect(scope.error).toBeUndefined();
 const workplaceId=scope.data.workplaces[0].id as string;
 expect((await call("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();
 const lesson=await call("ccp_sessions_create",{workplaceId,studentId,title:"Synthetic rook ending lesson",durationMinutes:45,startsAt:new Date(Date.now()+86400000).toISOString(),idempotencyKey:randomUUID()});
 expect(lesson.error).toBeUndefined();
 const material=await call("ccp_learning_materials_create",{kind:"external_link",title:"Synthetic rook ending resource",description:"Training fixture",sourceUrl:"https://example.invalid/rook-ending",details:{},requestId:randomUUID()});
 expect(material.error).toBeUndefined();
 const materialId=material.data.material.id as string;
 await page.goto("/dashboard");
 for(const [locale,theme,width,height] of matrix){
  const suffix=[locale,theme,width].join("-");
  await setPresentation(page,locale,theme,width,height);
  await page.goto("/dashboard");
  await expect(page.locator("[data-home-agenda]")).toBeVisible();
  await expect(page.getByText("Synthetic rook ending lesson",{exact:true}).first()).toBeVisible();
  await capture(page,testInfo,"populated-dashboard-"+suffix);
  await page.goto("/students");
  await expect(page.locator('[data-student-directory-id="'+studentId+'"]')).toBeVisible();
  await capture(page,testInfo,"populated-students-"+suffix);
  await page.locator('[data-student-directory-id="'+studentId+'"]').click();
  await expect(page.locator("article h1")).toContainText("Synthetic learner");
  await capture(page,testInfo,"populated-student-detail-"+suffix);
  await page.goto("/learning");
  const row=page.locator('[data-material-id="'+materialId+'"] button');
  await expect(row).toBeVisible();
  await capture(page,testInfo,"populated-materials-"+suffix);
  await row.click();
  await expect(page.locator(".ccp-material-workspace .ccp-inspector")).toBeVisible();
  await expect(page.locator(".ccp-material-workspace .ccp-inspector").getByRole("heading",{name:"Synthetic rook ending resource",exact:true})).toBeVisible();
  await capture(page,testInfo,"populated-material-detail-"+suffix);
  await page.goto("/schedule");
  const calendar=page.locator("#workspace-main .ccp-calendar-list:visible");
  await expect(calendar).toHaveCount(1);
  await expect(calendar).toBeVisible();
  await capture(page,testInfo,"populated-calendar-"+suffix);
 }
});
publicTest("signed-out production public routes and unavailable states",async({page},testInfo)=>{
 publicTest.setTimeout(240000);
 const routes=[["landing","/"],["login","/login"],["recovery","/reset-password"],["try","/try"],["hosting","/hosting"],["offline","/offline"],["not-found","/synthetic-unavailable-route"]] as const;
 for(const [locale,width,height] of [["en",1440,900],["en",1024,768],["en",390,844],["he",390,844],["ru",1440,900]] as const){
  await page.setViewportSize({width,height});
  const result=await page.request.post("/api/preferences/locale",{data:{locale}});
  expect(result.status()).toBe(200);
  for(const [name,path] of routes){
   const response=await page.goto(path);
   expect(response?.status()).toBe(name==="not-found"?404:200);
   await expect(page.locator("html")).toHaveAttribute("lang",locale);
   await expect(page.locator("h1").first()).toBeVisible();
   await capture(page,testInfo,"public-"+name+"-"+locale+"-"+width);
  }
 }
});
