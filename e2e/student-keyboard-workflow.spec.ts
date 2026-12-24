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
