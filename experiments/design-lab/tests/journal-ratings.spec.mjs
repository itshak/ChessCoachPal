import {test,expect} from "@playwright/test";
test("Journal notes keep their reading geometry when editing, including material records",async({page},info)=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/?review=1");
 const last=page.locator(".review-last-record");
 await last.locator(":scope > .review-inline-trigger").click();
 async function verify(note,label){
  const read=note.locator(".review-paper-text"),field=note.getByRole("textbox",{name:label}),edit=note.getByRole("button",{name:"Edit "+label});
  await edit.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); const original=await read.innerText();
  const before=await note.boundingBox(),textBefore=await read.boundingBox();
  await edit.click();await expect(field).toBeFocused();
  const during=await note.boundingBox(),textDuring=await field.boundingBox();
  for(const key of ["x","y","width","height"]){expect(Math.abs(before[key]-during[key])).toBeLessThan(1);expect(Math.abs(textBefore[key]-textDuring[key])).toBeLessThan(1);}
  await field.fill("Discard this change");await page.keyboard.press("Escape");
  await expect(read).toHaveText(original);await expect(edit).toBeFocused();
  await edit.click();await field.fill("One revised line.\nAnother line of coaching evidence.\nA third line.\nA fourth line.");
  await expect(note).toHaveAttribute("data-editing","true");
  const fits=await field.evaluate(el=>el.scrollHeight<=el.clientHeight+2);expect(fits).toBe(true);
  await page.screenshot({path:info.outputPath(label.replaceAll(" ","-")+"-editing.png")});
  await note.getByRole("button",{name:"Save",exact:true}).click();await expect(read).toContainText("Another line of coaching evidence.");await expect(edit).toBeFocused();
 }
 await verify(last.locator(':scope > .review-inline-body > .review-paper-note'),"Student notes");
 await expect(last.locator('[data-inline-record="material"]')).toHaveCount(0);
 await page.locator(".review-tabs").getByRole("button",{name:"Materials",exact:true}).click();
 const m=page.locator('.review-material-group [data-inline-record="material"]').filter({hasText:"Lucena position"}).first();await m.locator(".review-inline-trigger").click();
 await verify(m.locator(".review-paper-note"),"Material notes");
 await page.locator(".review-tabs").getByRole("button",{name:"Lessons",exact:true}).click();
 await page.locator(".review-tabs").getByRole("button",{name:"Materials",exact:true}).click();
 const standalone=page.locator('.review-material-group [data-inline-record="material"]').filter({hasText:"Lucena position"}).first();
 await standalone.locator(".review-inline-trigger").click();
 await expect(standalone.locator(".review-paper-text")).toContainText("Another line of coaching evidence.");
});
test("Ratings displays one source and one graph with inline account editing",async({page})=>{
 await page.goto("/?review=1");
 await page.locator(".review-big-metric[aria-label^='Chess.com']").click();
 const group=page.locator(".review-source-selector");
 await expect(group.getByRole("button",{name:"Chess.com",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(page.locator(".review-provider-single")).toHaveCount(1);
 await group.getByRole("button",{name:"FIDE",exact:true}).click();
 await expect(page.locator(".ccp-rating-trend svg")).toHaveCount(1);
 await page.getByRole("button",{name:"All time",exact:true}).click();
 const identity=group.locator(".review-account-identity");
 await expect(identity).toContainText("Example, Daniel");
 await expect(identity).toContainText("#12345678");
 const before=await identity.boundingBox();
 await page.getByRole("button",{name:"Edit FIDE",exact:true}).click();
 await expect(identity.locator("input")).toHaveCount(1);
 await expect(identity.locator(".review-registered-name")).toHaveText("Example, Daniel");
 const during=await identity.boundingBox();
 for(const key of ["x","y","width","height"])expect(Math.abs(before[key]-during[key])).toBeLessThan(1);

 await expect(page.getByRole("textbox",{name:"FIDE Player ID"})).toBeFocused();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.keyboard.press("Escape");
 await expect(page.getByRole("button",{name:"Edit FIDE",exact:true})).toBeFocused();
 await page.getByRole("button",{name:"Edit FIDE",exact:true}).click();
 await page.getByRole("textbox",{name:"FIDE Player ID"}).fill("87654321");
 await identity.getByRole("button",{name:"Save",exact:true}).click();
 await expect(identity).toContainText("#87654321");
 await expect(identity.locator(".review-registered-name")).toHaveCount(0);
 await group.getByRole("button",{name:"Lichess",exact:true}).click();
 await expect(identity).toContainText("@DemoDaniel");
 await page.getByRole("button",{name:"Edit Lichess",exact:true}).click();
 await expect(page.getByRole("textbox",{name:"Lichess Username"})).toBeFocused();
 await expect(identity.locator("input[type=number]")).toHaveCount(0);
 await page.getByRole("textbox",{name:"Lichess Username"}).fill("NotSaved");

 await page.keyboard.press("Escape");
 await expect(identity).toContainText("@DemoDaniel");
 await expect(page.getByRole("button",{name:"Edit Lichess",exact:true})).toBeFocused();
 await group.getByRole("button",{name:"Add rating source"}).click();
 await page.getByRole("textbox",{name:"Rating name"}).fill("Club assessment");
 await page.locator(".review-source-form").getByRole("button",{name:"Save",exact:true}).click();
 await expect(group.getByRole("button",{name:"Club assessment"})).toHaveAttribute("aria-pressed","true");
 await page.getByRole("button",{name:"Record rating"}).click();
 await page.getByRole("spinbutton",{name:"Rating",exact:true}).fill("1234");
 await page.locator(".review-account-edit").getByRole("button",{name:"Save",exact:true}).click();
 await expect(page.locator(".ccp-trend-head strong")).toHaveText("1234");
});
