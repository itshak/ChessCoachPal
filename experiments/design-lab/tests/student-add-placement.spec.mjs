import {test,expect} from "@playwright/test";
test("New student editor is a roster row beneath stationary search",async({page})=>{
 for(const viewport of [{width:1649,height:900},{width:390,height:844}]){
 await page.setViewportSize(viewport);await page.goto("/?review=1");
 const search=page.locator(".student-toolbar"),rows=page.locator(".student-list [data-record]"),add=page.locator("[data-student-add]"),form=page.locator(".review-add-form");
 const original=await search.boundingBox();
 await add.click();await expect(form.getByRole("textbox")).toBeFocused();
 expect(await search.boundingBox()).toEqual(original);
 const edit=await form.boundingBox(),first=await rows.first().boundingBox();
 expect(edit.y).toBeGreaterThanOrEqual(original.y+original.height-1);
 expect(first.y).toBeGreaterThanOrEqual(edit.y+edit.height-1);
 await expect(form.getByRole("button",{name:"Cancel"})).toHaveText("");
 await page.keyboard.press("Escape");await expect(add).toBeFocused();await expect(form).toHaveCount(0);
 expect(await search.boundingBox()).toEqual(original);
 await add.click();await form.getByRole("textbox").fill("New learner");await form.getByRole("button",{name:"Save",exact:true}).click();
 await expect(form).toHaveCount(0);
 if(viewport.width>800)await expect(rows.first()).toContainText("New learner");
 else await expect(page.locator(".review-header-name")).toContainText("New learner");
 }
});
