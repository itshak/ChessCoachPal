import {expect} from "@playwright/test";
import {isolatedTeacherTest} from "./helpers/isolated-teacher";
isolatedTeacherTest("authenticated responsive shell, page finder and screenshots",async({page,isolatedTeacher},testInfo)=>{
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
 await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
 await page.goto("/settings");
 const main=page.locator("#workspace-main");
 await expect(main).toBeVisible();
 for(const [name,width,height] of [["desktop",1440,900],["tablet",1024,768],["mobile",390,844]] as const){
  await page.setViewportSize({width,height});
  await expect(page.locator(".ccp-shell-sidebar")).toHaveCSS("display",name==="desktop"?"flex":"none");
  await expect(page.locator(".ccp-tablet-nav")).toHaveCSS("display",name==="tablet"?"flex":"none");
  await expect(page.locator(".ccp-mobile-nav")).toHaveCSS("display",name==="mobile"?"grid":"none");
  if(name==="mobile"){
   await expect(page.locator(".ccp-mobile-nav > *")).toHaveCount(5);
   const rect=await page.locator(".ccp-mobile-nav > *").first().boundingBox();
   expect(rect!.height).toBeGreaterThanOrEqual(44);
  }
  const scope=page.locator("#global-workplace-switch");
  await expect(scope).toBeVisible();
  await expect(scope.locator(".ccp-workplace-icon")).toBeVisible();
  await expect(scope).toHaveAccessibleName(/Active workplace context/);
  await expect(scope.locator("bdi")).toHaveText("All workplaces");
  expect(await scope.locator(".sr-only").evaluate(node=>node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  for(const control of [page.locator(".ccp-search-trigger"),page.locator(".ccp-bell"),page.locator(".ccp-account-trigger")]){
   const size=await control.boundingBox();
   expect(size?.height).toBeGreaterThanOrEqual(44);
   expect(size?.width).toBeGreaterThanOrEqual(44);
  }
  const rect=await scope.boundingBox();
  expect(rect!.height).toBeGreaterThanOrEqual(44);
  if(name==="desktop"){
   const top=await page.locator(".ccp-shell-topbar").boundingBox();
   expect(Math.abs(rect!.x+rect!.width/2-top!.x-top!.width/2)).toBeLessThanOrEqual(16);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:testInfo.outputPath(`shell-${name}.png`),animations:"disabled"});
 }
 await page.locator(".ccp-mobile-nav").getByRole("link",{name:"Capture",exact:true}).click();
 await expect(page).toHaveURL(/capture=1/);
 await expect(page.locator("[data-capture-workspace]")).toBeVisible();
 await page.screenshot({path:testInfo.outputPath("shell-mobile-capture.png"),animations:"disabled"});
 await page.setViewportSize({width:1440,height:900});
 const sidebar=page.locator(".ccp-shell-sidebar");
 const toggle=page.locator(".ccp-rail-toggle");
 const links=sidebar.getByRole("link").filter({has:page.locator("svg")});
 await expect(links).toHaveText(["Home","Calendar","Students","Lessons","Materials","Settings","Capture"]);
 await expect(sidebar.locator('[aria-current=page]')).toHaveCount(1);
 await expect(sidebar.locator('[aria-current=page]')).toHaveAccessibleName("Capture");
 const width=(await main.boundingBox())!.width;
 await toggle.focus();
 await page.keyboard.press("Space");
 await expect(toggle).toBeFocused();
 await expect(toggle).toHaveAccessibleName("Expand sidebar");
 await expect(toggle).toHaveAttribute("aria-expanded","false");
 await expect(sidebar).toHaveCSS("width","80px");
 expect((await main.boundingBox())!.width).toBeGreaterThan(width+100);
 await page.reload();
 await expect(sidebar).toHaveCSS("width","80px");
 const home=sidebar.getByRole("link",{name:"Home",exact:true});
 await home.focus();
 await expect(page.getByRole("tooltip")).toHaveText("Home");
 await page.keyboard.press("ArrowDown");
 await expect(sidebar.getByRole("link",{name:"Calendar",exact:true})).toBeFocused();
 await sidebar.getByRole("button",{name:"More coaching options"}).click();
 await expect(page.getByRole("dialog").getByRole("link",{name:"Reports"})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(sidebar.getByRole("button")).toBeFocused();
 await page.emulateMedia({reducedMotion:"reduce"});
 await toggle.click();
 await expect(toggle).toHaveAttribute("aria-expanded","true");
 await expect(page.locator(".ccp-shell")).toHaveCSS("transition-duration","0s");
 const search=page.locator(".ccp-search-trigger");
 await search.focus();
 await page.keyboard.press("Control+k");
 const dialog=page.locator(".ccp-dialog");
 await expect(dialog).toBeVisible();
 await dialog.locator("input").fill("Students");
 await expect(dialog.getByRole("link",{name:"Students",exact:true})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(dialog).toBeHidden();
 await expect(search).toBeFocused();
 for(const [locale,dir] of [["he","rtl"],["ru","ltr"]] as const){
  const saved=await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}});
  expect(saved.status()).toBe(200);
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("dir",dir);
  await page.setViewportSize({width:1440,height:900});
  await page.addStyleTag({content:"html{font-size:125% !important}"});
  await expect(links).toHaveCount(7);
  for(const label of await sidebar.locator("nav a span").all()){
   await expect(label).toHaveCSS("white-space","nowrap");
   expect(await label.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await toggle.click();
  await expect(sidebar).toHaveCSS("width","80px");
  await toggle.click();
  await page.setViewportSize({width:390,height:844});
  await expect(toggle).toBeHidden();
  await expect(page.locator(".ccp-mobile-nav > *")).toHaveCount(5);
  await page.screenshot({path:testInfo.outputPath(`shell-mobile-${locale}.png`),animations:"disabled"});
 }
 await page.evaluate(()=>localStorage.setItem("chesscoachpal-teacher-theme","light"));
 await page.reload();
 await expect(page.locator("html")).toHaveAttribute("data-teacher-theme","light");
 await page.setViewportSize({width:1440,height:900});
 await page.screenshot({path:testInfo.outputPath("shell-desktop-ru-light.png"),animations:"disabled"});
});

isolatedTeacherTest("cold navigation retains the active workspace and date picker uses the existing shell",async({page,isolatedTeacher})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
 await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
 // Route interception precedes the document load and idle warming.
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route(url=>url.pathname==="/schedule",async route=>{await gate;await route.continue();});
 const started=page.waitForRequest(req=>new URL(req.url()).pathname==="/schedule");
 try{
  await page.goto("/settings");
  const field=page.locator(".coach-business input").first();
  await expect(field).toBeVisible();
  await page.locator('.ccp-shell-sidebar a[href="/schedule"]').click({noWaitAfter:true});
  await started;
  await expect(page.locator('.ccp-shell-sidebar [aria-current="page"]')).toHaveAttribute("href","/schedule");
  await expect(page.locator("#workspace-main")).toHaveAttribute("aria-busy","true");
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await expect(field).toBeVisible();
  await expect(page.locator("#workspace-main [data-workspace-loading]:visible")).toHaveCount(0);
 }finally{release();}
 await expect(page.locator(".ccp-calendar-list")).toBeVisible();
 await expect(page.locator("#workspace-main")).not.toHaveAttribute("aria-busy","true");
 const picker=page.locator(".coach-pick");
 await picker.focus();
 await page.keyboard.press("Enter");
 const date=page.locator('.coach-day-picker input[type="date"]');
 await expect(date).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(picker).toBeFocused();
 await expect(date).toBeHidden();
 await picker.click();
 await date.focus();
 await page.keyboard.press("Escape");
 await expect(date).toBeHidden();
 await expect(picker).toBeFocused();
 await picker.click();
 await date.fill("2031-03-17");
 await page.locator(".coach-day-picker button[type=submit]").click();
 await expect(page.locator('[data-calendar-date="2031-03-17"]')).toBeVisible();
 await expect(page).toHaveURL(/week=2031-03-17/);
 const day=page.locator('[data-calendar-date="2031-03-17"]');
 await expect.poll(()=>day.evaluate(el=>Math.abs(el.clientWidth-el.querySelector("a")!.clientWidth))).toBeLessThanOrEqual(1);
 let releaseAgenda!:()=>void;
 const hold=new Promise<void>(resolve=>{releaseAgenda=resolve;});
 await page.route(url=>url.pathname==="/schedule"&&url.searchParams.get("view")==="agenda",async route=>{await hold;await route.continue();});
 try{
  await page.locator('[data-view-choice="agenda"]').click({noWaitAfter:true});
  await expect(page.locator(".ccp-calendar-list")).toHaveAttribute("data-view","agenda");
  await expect(page.locator(".ccp-loading-shell:visible")).toHaveCount(0);
 }finally{releaseAgenda();}
 await expect(page).toHaveURL(/view=agenda/);
});

isolatedTeacherTest("Calendar primary action contrast and fit at enlarged text",async({page,isolatedTeacher},info)=>{
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
 await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
 for(const [locale,theme,width] of [["en","dark",1440],["he","light",390],["ru","dark",320]] as const){
  await page.setViewportSize({width,height:900});
  expect((await page.request.put("/api/auth/update-profile",{data:{preferredLocale:locale}})).ok()).toBe(true);
  await page.evaluate(value=>localStorage.setItem("chesscoachpal-teacher-theme",value),theme);
  await page.goto("/schedule");
  await expect(page.locator("html")).toHaveAttribute("lang",locale);
  await expect(page.locator("html")).toHaveAttribute("data-teacher-theme",theme);
  await page.addStyleTag({content:"html{font-size:125%!important}"});
  const toggle=page.locator(".ccp-calendar .coach-create");
  await toggle.focus();await page.keyboard.press("Enter");
  const action=page.locator(".cal-compose .cal-action");
  await expect(action).toBeVisible();
  const ratio=await action.evaluate(el=>{
   function luminance(css:string){
    const [r,g,b]=css.match(/[0-9.]+/g)!.slice(0,3).map(Number).map(channel=>channel/255)
     .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b;
   }
   const style=getComputedStyle(el);
   const a=luminance(style.color),b=luminance(style.backgroundColor);
   return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  expect(await action.evaluate(el=>el.clientHeight)).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await info.attach(locale+"-contrast",{body:String(ratio),contentType:"text/plain"});
  await page.locator(".cal-compose").screenshot({path:info.outputPath(locale+"-add.png"),animations:"disabled"});
 }
});


isolatedTeacherTest("newest sidebar selection wins before either destination is available",async({page,isolatedTeacher})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.goto("/login");
 await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
 await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
 await page.locator('form button[type="submit"]').click();
 await page.waitForURL("**/dashboard");
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route(url=>["/students","/schedule"].includes(url.pathname),async route=>{
  await gate;
  await route.continue();
 });
 const rail=page.locator(".ccp-shell-sidebar nav");
 const selected=rail.locator('[aria-current="page"]');
 try{
  await page.goto("/settings");
  const field=page.locator(".coach-business input").first();
  await expect(field).toBeVisible();
  await rail.locator('a[href="/schedule"]').press("Enter");
  await expect(selected).toHaveAttribute("href","/schedule");
  await rail.locator('a[href="/students"]').click({noWaitAfter:true});
  await expect(selected).toHaveAttribute("href","/students");
  await expect(field).toBeVisible();
  await expect(page.locator("#workspace-main")).toHaveAttribute("aria-busy","true");
  await expect(page.locator(".ccp-loading-shell:visible")).toHaveCount(0);
 }finally{release();}
 await expect(page).toHaveURL(/\/students$/);
 await expect(page.locator(".sd-directory")).toBeVisible();
 await expect(selected).toHaveAttribute("href","/students");
 await expect(page.locator("#workspace-main")).not.toHaveAttribute("aria-busy","true");
 await page.goBack();
 await expect(page).toHaveURL(/\/settings$/);
 await expect(selected).toHaveAttribute("href","/settings");
});
