import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY: scalar commit restores keyboard focus after actual save and does not steal moved focus",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const profile=await call("ccp_teacher_profile_get",{});
 expect(profile.error).toBeUndefined();
 const originalName=profile.data.displayName as string;
 const policy=await page.request.get("/api/settings/policy");expect(policy.ok()).toBeTruthy();
 const originalTimezone=(await policy.json()).timezone as string;
 const targetTimezone=originalTimezone==="Asia/Jerusalem"?"UTC":"Asia/Jerusalem";
 await page.goto("/account");
 const field=page.getByLabel("Display name"),save=page.getByRole("button",{name:"Save name",exact:true});
 const timezone=page.locator(".ccp-account-profile-card .ccp-ark-list-trigger");
 const saveTimezone=page.getByRole("button",{name:"Save timezone",exact:true});
 try{
  await expect(field).toHaveValue(originalName);
  for(const method of ["pointer","keyboard","pointer"]){
   const name="Scalar focus "+randomUUID().slice(0,8);
   await field.fill(name);
   if(method==="pointer")await save.click();else await field.press("Enter");
   await expect(save).toHaveCount(0);await expect(field).toBeEditable();await expect(field).toBeFocused();
   expect((await call("ccp_teacher_profile_get",{})).data.displayName).toBe(name);
  }
  // Hold the actual successful reply after the server writes. Moving focus to
  // a different field while the save is pending must survive the refresh.
  let allowReply!:()=>void,replied!:()=>void;
  const release=new Promise<void>(resolve=>{allowReply=resolve;});
  const held=new Promise<void>(resolve=>{replied=resolve;});
  await page.route("**/api/auth/update-profile",async route=>{
   if(route.request().method()!=="PUT")return route.continue();
   const result=await route.fetch();replied();await release;await route.fulfill({response:result});
  });
  const later="Moved focus "+randomUUID().slice(0,8);
  try{
   await field.fill(later);await save.click();await held;
   await timezone.focus();await expect(timezone).toBeFocused();
  }finally{allowReply();}
  await expect(save).toHaveCount(0);await expect(field).toBeEditable();await expect(timezone).toBeFocused();
  expect((await call("ccp_teacher_profile_get",{})).data.displayName).toBe(later);
  await page.unroute("**/api/auth/update-profile");
  await timezone.click();await page.getByRole("option",{name:targetTimezone,exact:true}).click();
  await saveTimezone.click();await expect(saveTimezone).toHaveCount(0);await expect(timezone).toBeFocused();
  expect((await (await page.request.get("/api/settings/policy")).json()).timezone).toBe(targetTimezone);
 }finally{
  await page.unroute("**/api/auth/update-profile");
  expect((await page.request.put("/api/auth/update-profile",{data:{displayName:originalName}})).ok()).toBeTruthy();
  expect((await page.request.put("/api/settings/policy",{data:{timezone:originalTimezone}})).ok()).toBeTruthy();
 }
});
