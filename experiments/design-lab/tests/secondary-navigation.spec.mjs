import {test,expect} from "@playwright/test";
test("Secondary navigation shows exactly one active tab before More",async({page})=>{
 await page.setViewportSize({width:1649,height:900});await page.goto("/?review=1");
 const nav=page.locator(".review-tabs"),more=nav.getByRole("button",{name:"Other student sections"});
 await expect(nav.getByRole("button",{name:"Finance",exact:true})).toHaveCount(0);
 for(const name of ["Finance","Reports","Contacts"]){
  await more.click();await page.getByRole("menuitem",{name,exact:true}).click();
  const active=nav.getByRole("button",{name,exact:true});
  await expect(active).toHaveAttribute("aria-current","page");
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(more).not.toHaveAttribute("aria-current","page");
  expect(await active.evaluate(el=>el.nextElementSibling?.getAttribute("aria-label"))).toBe("Other student sections");
  if(name==="Reports")await expect(page.locator(".review-tab-content").getByRole("heading",{name:/^Reports?$/})).toHaveCount(0);
 }
 await nav.getByRole("button",{name:"Overview",exact:true}).click();
 for(const name of ["Finance","Reports","Contacts"])await expect(nav.getByRole("button",{name,exact:true})).toHaveCount(0);
 await expect(more).toBeVisible();
});
test("Empty and populated chart use the same plot geometry",async({page})=>{
 await page.setViewportSize({width:1649,height:900});await page.goto("/?review=1");
 await page.locator(".review-tabs").getByRole("button",{name:"Ratings",exact:true}).click();
 const chart=page.locator(".ccp-rating-trend"),plot=chart.locator(".ccp-trend-plot");
 await page.getByRole("button",{name:"All time",exact:true}).click();
 const before=await chart.boundingBox(),plotBefore=await plot.boundingBox();
 const provider=page.locator(".review-source-selector");
 await provider.getByRole("button",{name:/^Edit Lichess$/}).click();
 await provider.getByRole("textbox",{name:"Lichess Username"}).fill("UnknownPreviewAccount");
 await provider.getByRole("button",{name:"Save",exact:true}).click();
 await expect(chart.locator(".ccp-trend-head strong")).toHaveText("—");
 await expect(plot.locator("svg")).toBeVisible();
 const after=await chart.boundingBox(),plotAfter=await plot.boundingBox();
 for(const key of ["width","height"]){expect(Math.abs(before[key]-after[key])).toBeLessThan(1);expect(Math.abs(plotBefore[key]-plotAfter[key])).toBeLessThan(1);}
});
