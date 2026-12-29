import {test,expect} from "@playwright/test";
test("Student tabs reserve scrollbar space and preserve persistent geometry",async({page})=>{
 await page.setViewportSize({width:1440,height:850});
 await page.goto("/?review=1");
 await page.addStyleTag({content:"html::-webkit-scrollbar,.product-detail::-webkit-scrollbar{width:16px;height:16px} .product-detail::-webkit-scrollbar-thumb{background:#777}"});
 const tabs=page.locator(".review-tabs");
 const geometry=()=>page.evaluate(()=>{const pane=document.querySelector(".product-detail");const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {gutter:pane.offsetWidth-pane.clientWidth,scroll:pane.scrollHeight>pane.clientHeight,header:rect(document.querySelector(".review-person")),metrics:[...document.querySelectorAll(".review-big-metric")].map(rect),tabs:rect(document.querySelector(".review-tabs")),main:rect(document.querySelector(".product-main")).slice(0,3)}});
 await tabs.getByRole("button",{name:"Lessons",exact:true}).click();
 const short=await geometry();
 // Deliberately cross the vertical overflow threshold even if fixtures grow.
 await page.evaluate(()=>{const el=document.createElement("div");el.id="scroll-test-spacer";el.style.height="1800px";document.querySelector(".product-detail").append(el);});
 const long=await geometry();
 expect(long.scroll).toBe(true);expect(long.gutter).toBeGreaterThan(1);
 for(const field of ["gutter","header","metrics","tabs","main"])expect(long[field]).toEqual(short[field]);
 await page.evaluate(()=>document.getElementById("scroll-test-spacer").remove());
 await tabs.getByRole("button",{name:"Materials",exact:true}).click();
 const materials=await geometry();
 await tabs.getByRole("button",{name:"Lessons",exact:true}).click();
 const again=await geometry();
 for(const field of ["gutter","header","metrics","tabs","main"]){expect(materials[field]).toEqual(short[field]);expect(again[field]).toEqual(short[field]);}
});
