import {test,expect} from "@playwright/test";
test("Header edits preserve reading geometry; exact record drill-through and return",async({page},info)=>{
 await page.setViewportSize({width:1649,height:900});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("/?review=1");
 const header=page.locator(".review-person"),pencil=page.getByRole("button",{name:"Edit profile",exact:true});
 const geometry=()=>page.evaluate(()=>Object.fromEntries([".review-person",".review-identity-trigger",".review-header-name-slot",".review-header-alias-slot",".review-metric-rail",".review-tabs"].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,[r.x,r.y,r.width,r.height]]})));
 await expect(header).toBeVisible();await expect(pencil).toBeVisible();
 const before=await geometry();await pencil.click();await expect(header.locator('input[name="name"]')).toBeFocused();const during=await geometry();console.log({before,during});
 for(const key of Object.keys(before))for(let i=0;i<4;i++)expect(Math.abs(before[key][i]-during[key][i]),key+" "+i).toBeLessThan(2);
 await page.screenshot({path:info.outputPath("header-edit.png")});
 await header.getByRole("button",{name:"Edit Workplaces / Groups"}).click();await expect(header.getByRole("button",{name:"Junior group",exact:true})).toBeVisible();await page.keyboard.press("Escape");await expect(header.locator('input[name="name"]')).toBeVisible();await page.keyboard.press("Escape");await expect(pencil).toBeFocused();
 const last=page.locator(".review-last-record");await last.locator(":scope > .review-inline-trigger").click();const lessonLink=last.locator(':scope > .review-inline-body > [data-drill-link="lesson"]');
 const body=last.locator(":scope > .review-inline-body"),bb=await body.boundingBox(),lb=await lessonLink.boundingBox();expect(bb.x+bb.width-lb.x-lb.width).toBeLessThan(24);
 await lessonLink.click();await expect(page.locator(".product")).toHaveAttribute("data-page","lessons");await expect(page.locator("[data-record-destination]")).toHaveText("Endgame group");await expect(page.locator(".product-detail [data-inline-record=participant]")).toHaveCount(2);await expect(page.locator(".product-detail")).toContainText("Алексей Тестов");
 await page.keyboard.press("Escape");await expect(lessonLink).toBeFocused();const material=last.locator('[data-record-id="m2"]');await material.locator(".review-inline-trigger").click();const link=material.locator('[data-drill-link="material"]');const mb=await material.locator(":scope > .review-inline-body").boundingBox(),ml=await link.boundingBox();expect(mb.x+mb.width-ml.x-ml.width).toBeLessThan(24);await link.click();await expect(page.locator(".product")).toHaveAttribute("data-page","materials");await expect(page.locator("[data-record-destination]")).toHaveText("Philidor position");await expect(page.locator(".review-gigaboard").getByRole("gridcell")).toHaveCount(64);await page.screenshot({path:info.outputPath("material-preview.png")});
 await page.getByRole("button",{name:"Back — Students"}).click();await expect(link).toBeFocused();expect(errors).toEqual([]);
});
