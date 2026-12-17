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
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator(".ccp-mobile-nav > *")).toHaveCount(5);
  await page.screenshot({path:testInfo.outputPath(`shell-mobile-${locale}.png`),animations:"disabled"});
 }
 await page.evaluate(()=>localStorage.setItem("chesscoachpal-teacher-theme","light"));
 await page.reload();
 await expect(page.locator("html")).toHaveAttribute("data-teacher-theme","light");
 await page.setViewportSize({width:1440,height:900});
 await page.screenshot({path:testInfo.outputPath("shell-desktop-ru-light.png"),animations:"disabled"});
});
