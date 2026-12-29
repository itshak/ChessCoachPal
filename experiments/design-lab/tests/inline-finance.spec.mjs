import {test,expect} from "@playwright/test";
test("Finance uses local editing, preserves zero and cancels without mutation",async({page})=>{
 await page.goto("/?review=1");
 await page.getByRole("button",{name:"Other student sections"}).click();await page.getByRole("menuitem",{name:"Finance",exact:true}).click();
 const tile=page.locator(".review-inline-rate"),trigger=tile.locator(".review-rate-trigger");
 const original=await trigger.innerText();
 await trigger.click();await expect(page.getByRole("dialog")).toHaveCount(0);
 const input=tile.getByRole("spinbutton");await expect(input).toBeFocused();
 await input.fill("275.50");await page.keyboard.press("Escape");
 await expect(trigger).toBeFocused();await expect(trigger).toHaveText(original);
 await trigger.click();await input.fill("275.50");await tile.getByRole("button",{name:"Save",exact:true}).click();
 await expect(trigger).toContainText("275.50");await expect(trigger).toBeFocused();
 await trigger.click();await input.fill("0");await tile.getByRole("button",{name:"Save",exact:true}).click();
 await expect(trigger).toContainText("0.00");
 await trigger.click();await input.fill("");await tile.getByRole("button",{name:"Save",exact:true}).click();
 await expect(trigger).toHaveText("—");
 const credit=page.locator(".review-inline-credit"),creditEdit=credit.getByRole("button",{name:"Edit Credit",exact:true});
 for(const [card,name] of [[tile,"Edit Hourly rate"],[credit,"Edit Credit"]]){
  const pencil=card.getByRole("button",{name,exact:true}),bounds=await card.boundingBox(),button=await pencil.boundingBox();
  expect(button.x+button.width).toBeGreaterThan(bounds.x+bounds.width-22);
  expect(button.y-bounds.y).toBeLessThan(22);
  await pencil.click();await expect(card.getByRole("spinbutton")).toBeFocused();
  const editing=await card.boundingBox();
  for(const key of ["x","y","width","height"])expect(Math.abs(bounds[key]-editing[key])).toBeLessThan(1);
  await page.keyboard.press("Escape");await expect(pencil).toBeFocused();
 }
 await creditEdit.click();await credit.getByRole("spinbutton").fill("125.50");await credit.getByRole("button",{name:"Save",exact:true}).click();
 await expect(credit.locator(".review-rate-trigger")).toContainText("125.50");await expect(creditEdit).toBeFocused();
 await creditEdit.click();await credit.getByRole("spinbutton").fill("99");await page.keyboard.press("Escape");await expect(credit.locator(".review-rate-trigger")).toContainText("125.50");
 await creditEdit.click();await credit.getByRole("spinbutton").fill("0");await credit.getByRole("button",{name:"Save",exact:true}).click();await expect(credit.locator(".review-rate-trigger")).toContainText("0.00");
 await creditEdit.click();await credit.getByRole("spinbutton").fill("");await credit.getByRole("button",{name:"Save",exact:true}).click();await expect(credit.locator(".review-rate-trigger")).toHaveText("—");
 await page.getByRole("button",{name:"Other student sections"}).click();await page.getByRole("menuitem",{name:"Contacts",exact:true}).click();
 await page.locator(".review-inline-contact button").click();await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.locator(".review-inline-contact input[name=contact]").fill("Demo parent");
 await page.locator(".review-inline-contact").getByRole("button",{name:"Save",exact:true}).click();
 await expect(page.locator(".review-inline-contact")).toContainText("Demo parent");
});
