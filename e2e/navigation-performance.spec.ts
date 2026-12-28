import {expect,test,type Page} from "@playwright/test";
import {performance as nodePerformance} from "node:perf_hooks";
import {signInAsTeacher} from "./helpers/auth";

const routes=["dashboard","schedule","students","coaching","learning","contacts","events","reports","billing","settings","account","ai-connections","help"] as const;
const loading="#workspace-main [data-workspace-loading]:visible";
type Metric={route:string;phase:"document"|"first-switch"|"repeat-switch";sample:number;readyMs:number;ttfbMs?:number;loadingMs?:number;loadingFrames?:number;layoutShift?:number;rscRequests?:number};
async function ready(page:Page,route:string){
 await page.waitForURL(url=>url.pathname==="/"+route);
 await expect(page.locator("#workspace-main h1").first()).toBeVisible();
 await expect(page.locator(loading)).toHaveCount(0);
 // Require the real content to remain settled for two rendered frames.
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 await expect(page.locator(loading)).toHaveCount(0);
}
async function navLink(page:Page,route:string){
 const primary=page.locator('.ccp-shell-sidebar nav a[href="/'+route+'"]');
 if(await primary.count())return primary.first();
 await page.locator(".ccp-shell-sidebar").getByRole("button",{name:"More coaching options"}).click();
 return page.getByRole("dialog").locator('a[href="/'+route+'"]').first();
}
async function switchRoute(page:Page,route:string,phase:Metric["phase"],sample:number):Promise<Metric>{
 const link=await navLink(page,route);
 await link.hover();
 // Fixed, identical user think-time on baseline and candidate. Report
 // click-to-ready separately from warming; not an unlabelled cold result.
 await page.waitForTimeout(1500);
 await page.evaluate(()=>{
  const result={loadingMs:0,loadingFrames:0,layoutShift:0,last:performance.now(),active:true};
  const observer=new PerformanceObserver(list=>{
   for(const entry of list.getEntries())result.layoutShift+=(entry as PerformanceEntry & {value:number}).value;
  });
  try{observer.observe({type:"layout-shift",buffered:false});}catch{/* Browser support varies. */}
  const tick=(now:number)=>{
   if(!result.active)return;
   const visible=Array.from(document.querySelectorAll("#workspace-main [data-workspace-loading]")).some(el=>el.getClientRects().length>0);
   if(visible){result.loadingFrames++;result.loadingMs+=now-result.last;}
   result.last=now;requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  Object.assign(window,{__ccpNavMeasure:{result,observer}});
 });
 let rscRequests=0;
 const track=(request:import("@playwright/test").Request)=>{
  if(request.headers()["rsc"]==="1"||request.url().includes("_rsc=")||new URL(request.url()).pathname.endsWith(".rsc"))rscRequests++;
 };
 page.on("request",track);
 const start=nodePerformance.now();
 try{
  await link.click();
  await ready(page,route);
  const readyMs=nodePerformance.now()-start;
  const visual=await page.evaluate(()=>{
   const measurement=(window as unknown as {__ccpNavMeasure?:{result:{loadingMs:number;loadingFrames:number;layoutShift:number;active:boolean};observer:PerformanceObserver}}).__ccpNavMeasure;
   if(!measurement)return {loadingMs:0,loadingFrames:0,layoutShift:0};
   measurement.result.active=false;
   measurement.observer.disconnect();
   return {loadingMs:measurement.result.loadingMs,loadingFrames:measurement.result.loadingFrames,layoutShift:measurement.result.layoutShift};
  });
  return {route,phase,sample,readyMs, ...visual,rscRequests};
 }finally{page.off("request",track);}
}

test("production navigation performance: authenticated full loads and first/repeat switches",async({page},testInfo)=>{
 test.skip(process.env.CCP_NAVIGATION_BENCHMARK!=="1","Dedicated disposable-stack benchmark");
 test.setTimeout(600_000);
 const base=new URL(process.env.PLAYWRIGHT_BASE_URL??"http://localhost:3000");
 expect(["localhost","127.0.0.1","[::1]"]).toContain(base.hostname);
 await page.setViewportSize({width:1440,height:900});
 await signInAsTeacher(page);
 const metrics:Metric[]=[];
 const samples=3;
 for(let sample=1;sample<=samples;sample++){
  for(const route of routes){
   const start=nodePerformance.now();
   await page.goto("/"+route,{waitUntil:"domcontentloaded"});
   await ready(page,route);
   const readyMs=nodePerformance.now()-start;
   const ttfbMs=await page.evaluate(()=>{
    const timing=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return timing.responseStart-timing.startTime;
   });
   metrics.push({route,phase:"document",sample,readyMs,ttfbMs});
  }
  await page.goto("/dashboard");await ready(page,"dashboard");
  // Navigate out and immediately back for each destination, while its
  // full prefetch is eligible for reuse. Dashboard also gets repeated samples.
  for(const route of routes.filter(r=>r!=="dashboard")){
   metrics.push(await switchRoute(page,route,"first-switch",sample));
   metrics.push(await switchRoute(page,"dashboard","repeat-switch",sample));
   metrics.push(await switchRoute(page,route,"repeat-switch",sample));
   metrics.push(await switchRoute(page,"dashboard","repeat-switch",sample));
  }
 }
 const report={origin:base.origin,viewport:"1440x900",samples,thinkTimeMs:1500,metrics};
 await testInfo.attach("navigation-performance",{body:JSON.stringify(report,null,2),contentType:"application/json"});
 // Machine-readable benchmark results, no credentials, teacher IDs or records.
 const fs=await import("node:fs/promises");
 await fs.mkdir("test-results",{recursive:true});
 await fs.writeFile("test-results/navigation-performance.json",JSON.stringify(report,null,2));
 const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
 for(const route of routes){
  const row=Object.fromEntries(["document","first-switch","repeat-switch"].map(phase=>{
   const values=metrics.filter(m=>m.route===route&&m.phase===phase).map(m=>m.readyMs);
   return [phase,values.length?Math.round(median(values)):null];
  }));
  console.log(route,JSON.stringify(row));
 }
});

// Keep this separate from the 1.5-second intentional hover series. Start each
// click in a fresh document so earlier measurements cannot prime the router.
test("sidebar first click without hover time",async({page},testInfo)=>{
 test.skip(process.env.CCP_NAVIGATION_BENCHMARK!=="1","Dedicated disposable-stack benchmark");
 test.setTimeout(180000);
 const base=new URL(process.env.PLAYWRIGHT_BASE_URL??"http://localhost:3000");
 expect(["localhost","127.0.0.1","[::1]"]).toContain(base.hostname);
 await page.setViewportSize({width:1440,height:900});
 await signInAsTeacher(page);
 const results=[];
 for(const route of ["schedule","students","coaching","learning","settings"]){
  await page.goto("/dashboard",{waitUntil:"domcontentloaded"});
  const link=await navLink(page,route);
  await page.evaluate(path=>{
   document.addEventListener("click",()=>{
    const start=performance.now();
    const metrics:{selectedMs?:number;actionMs?:number;recordMs?:number;contentMs?:number}={};
    Object.assign(window,{__sidebarSample:metrics});
    function frame(){
     const elapsed=Math.round(performance.now()-start);
     if(document.querySelector('.ccp-shell-sidebar nav a[href="'+path+'"][aria-current="page"]'))metrics.selectedMs??=elapsed;
     const startView=document.querySelector('[data-workspace-start="'+path+'"]');
     if(startView?.querySelector("a")?.getClientRects().length)metrics.actionMs??=elapsed;
     // A tab or sidebar highlight alone is never a learner, lesson or material.
     const item=startView?.querySelector('.ws-slot,.ccp-student-link,a[href^="/learning?material="]');
     if(item?.getClientRects().length)metrics.recordMs??=elapsed;
     const heading=document.querySelector("#workspace-main h1");
     const loading=Array.from(document.querySelectorAll("#workspace-main [data-workspace-loading]")).some(el=>el.getClientRects().length);
     if(location.pathname===path&&heading?.getClientRects().length&&!loading)metrics.contentMs=elapsed;
     else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
   },{capture:true,once:true});
  },"/"+route);
  await link.click();
  await ready(page,route);
  const sample=await page.evaluate(()=>(window as Window&{__sidebarSample?:{selectedMs?:number;actionMs?:number;recordMs?:number;contentMs?:number}}).__sidebarSample);
  expect(sample?.contentMs).toBeDefined();
  results.push({route,...sample});
 }
 console.log("Sidebar first click",JSON.stringify(results));
 await testInfo.attach("sidebar-first-click",{body:JSON.stringify(results),contentType:"application/json"});
});
