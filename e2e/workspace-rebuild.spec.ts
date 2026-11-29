import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";

test("production workspaces mount focused views and fit three viewport widths",async({page,isolatedTeacher},testInfo)=>{
 test.setTimeout(180000);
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
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await page.screenshot({path:testInfo.outputPath("shell-"+route+"-"+width+".png"),animations:"disabled"});
  }
 }
});
