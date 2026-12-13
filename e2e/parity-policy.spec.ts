import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-studio-policy covers timezone scheduling invoice defaults and notifications on both clients",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const first=await page.request.get("/api/settings/policy");
 expect(first.status(),await first.text()).toBe(200);
 const original=await first.json() as Record<string,unknown>;
 const mcpOriginal=await call("ccp_teacher_settings_get",{});
 expect(mcpOriginal.error).toBeUndefined();
 expect(mcpOriginal.data.timezone).toBe(original.timezone);
 expect(mcpOriginal.data.ai_api_key).toBeNull();
 expect(mcpOriginal.data.stripe_secret_key).toBeNull();
 const changes={
   businessName:"Parity chess academy "+randomUUID().slice(0,9),
   timezone:"Asia/Jerusalem",cancellationWindowHours:13,
   currency:"EUR",invoiceCadence:"manual",notifyInApp:false,
 };
 try{
   const updated=await call("ccp_teacher_settings_update",{
     changes,confirmed:true,
   });
   expect(updated.error).toBeUndefined();
   const website=await page.request.get("/api/settings/policy");
   expect(website.status(),await website.text()).toBe(200);
   const view=await website.json();
   expect(view).toMatchObject({
     business_name:changes.businessName,timezone:changes.timezone,
     cancellation_window_hours:13,currency:"EUR",
     invoice_cadence:"manual",notify_in_app:false,
   });
   const browserEdit=await page.request.put("/api/settings/policy",{data:{
     currency:"ILS",notifyInApp:true,
   }});
   expect(browserEdit.status(),await browserEdit.text()).toBe(200);
   const mcpFinal=await call("ccp_teacher_settings_get",{});
   expect(mcpFinal.error).toBeUndefined();
   expect(mcpFinal.data.currency).toBe("ILS");
   expect(mcpFinal.data.notify_in_app).toBe(true);
 }finally{
   const restore=await page.request.put("/api/settings/policy",{data:{
     businessName:original.business_name,
     timezone:original.timezone,
     cancellationWindowHours:original.cancellation_window_hours,
     currency:original.currency,
     invoiceCadence:original.invoice_cadence,
     notifyInApp:original.notify_in_app,
   }});
   expect(restore.status(),await restore.text()).toBe(200);
 }
});


test("PARITY:PARITY-studio-payment-qr-provider-fields makes every approved payment setting editable in both clients",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const originalRes=await page.request.get("/api/settings/policy");
 expect(originalRes.status(),await originalRes.text()).toBe(200);
 const original=await originalRes.json();
 const qr="data:image/png;base64,"+
   "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+p+6UAAAAASUVORK5CYII=";
 try{
   const changed=await call("ccp_teacher_settings_update",{
     changes:{paymentProvider:"manual",paymentQrCode:qr},confirmed:true,
   });
   expect(changed.error).toBeUndefined();
   const browser=await page.request.get("/api/settings/policy");
   expect(browser.status(),await browser.text()).toBe(200);
   const webPolicy=await browser.json();
   expect(webPolicy.payment_provider).toBe("manual");
   expect(webPolicy.payment_qr_code).toBe(qr);

   const ordinary=await call("ccp_teacher_settings_get",{});
   expect(ordinary.error).toBeUndefined();
   expect(ordinary.data.payment_qr_code).toBeNull();
   expect(ordinary.data.paymentQrCodeConfigured).toBe(true);
   const noConsent=await call("ccp_teacher_settings_get",{
     includePaymentQrCode:true,
   });
   expect(noConsent.error).toBeUndefined();
   expect(noConsent.data.payment_qr_code).toBeNull();
   const approved=await call("ccp_teacher_settings_get",{
     includePaymentQrCode:true,confirmed:true,
   });
   expect(approved.error).toBeUndefined();
   expect(approved.data.payment_qr_code).toBe(qr);

   const rejectSecrets=await call("ccp_teacher_settings_update",{
     changes:{stripeSecretKey:"sk_live_must_not_enter_model"},confirmed:true,
   });
   expect(rejectSecrets.error?.code).toBe("VALIDATION_ERROR");
   const cleared=await page.request.put("/api/settings/policy",{data:{
     paymentQrCode:null,
   }});
   expect(cleared.status(),await cleared.text()).toBe(200);
   const modelFinal=await call("ccp_teacher_settings_get",{});
   expect(modelFinal.error).toBeUndefined();
   expect(modelFinal.data.paymentQrCodeConfigured).toBe(false);
 }finally{
   const restore=await page.request.put("/api/settings/policy",{data:{
     paymentProvider:original.payment_provider,
     paymentQrCode:original.payment_qr_code??null,
   }});
   expect(restore.status(),await restore.text()).toBe(200);
 }
});


test("PARITY:PARITY-policy-invalid-field-validation rejects coercion equally on both surfaces without persistence",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const before=await page.request.get("/api/settings/policy");
 expect(before.status(),await before.text()).toBe(200);
 const original=await before.json();
 for(const changes of [
   {notifyInApp:"false"},
   {billAttended:"false"},
   {defaultRateCents:5400},
   {travelFeeCents:500},
   {rateBasis:"per_hour"},
   {defaultRateCents:2.5},
   {travelFeeCents:-300},
   {durationRateCents:{"45":2.5}},
   {makeupCreditExpiryDays:2.5},
 ]){
   const browser=await page.request.put("/api/settings/policy",{data:changes});
   expect(browser.status(),await browser.text()).toBe(400);
   const mcp=await call("ccp_teacher_settings_update",{changes,confirmed:true});
   expect(mcp.error?.code).toBe("VALIDATION_ERROR");
 }
 const after=await page.request.get("/api/settings/policy");
 expect(after.status(),await after.text()).toBe(200);
 const final=await after.json();
 for(const field of ["currency","notify_in_app","makeup_credit_expiry_days"])
   expect(final[field]).toEqual(original[field]);
});

test("PARITY:PARITY-studio-policy-fields-all preserves ordinary profile, invoice and nullable clear edits across both clients",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const initial=await page.request.get("/api/settings/policy");
 expect(initial.status(),await initial.text()).toBe(200);
 const original=await initial.json() as Record<string,unknown>;
 const newWebsite="https://chesscoachpal.example/"+randomUUID().slice(0,8);
 const changes={
  businessWebsite:newWebsite,businessContact:"Academy desk "+randomUUID().slice(0,5),
  businessInfo:"Test coaching studio",lessonLabel:"Chess class",
  lessonDurationOptions:[30,45,60],
  notifyEmailInvoicePaid:false,
  paymentInstructions:"Please use bank transfer",
  bccEmail:"coach-parity@example.org",
 };
 try{
  const updated=await call("ccp_teacher_settings_update",{changes,confirmed:true});
  expect(updated.error).toBeUndefined();
  const site=await page.request.get("/api/settings/policy");
  expect(site.status(),await site.text()).toBe(200);
  expect(await site.json()).toMatchObject({
   business_website:changes.businessWebsite,business_contact:changes.businessContact,
   business_info:changes.businessInfo,lesson_label:changes.lessonLabel,
   lesson_duration_options:[30,45,60],
   notify_email_invoice_paid:false,payment_instructions:changes.paymentInstructions,
   bcc_email:changes.bccEmail,
  });
  const cleared=await page.request.put("/api/settings/policy",{data:{
   businessWebsite:"https://chesscoachpal.example/edited",
   businessInfo:"Updated by website",makeupCreditExpiryDays:null,bccEmail:null,
  }});
  expect(cleared.status(),await cleared.text()).toBe(200);
  const read=await call("ccp_teacher_settings_get",{});
  expect(read.error).toBeUndefined();
  expect(read.data).toMatchObject({
   business_website:"https://chesscoachpal.example/edited",
   business_info:"Updated by website",
   makeup_credit_expiry_days:null,bcc_email:null,
  });
  const bad=await call("ccp_teacher_settings_update",{
   changes:{stripeSecretKey:"sk_live_secret_must_never_reach_mcp"},
   confirmed:true,
  });
  expect(bad.error?.code).toBe("VALIDATION_ERROR");
 }finally{
  const back=await page.request.put("/api/settings/policy",{data:{
   businessWebsite:original.business_website??"",
   businessContact:original.business_contact??"",
   businessInfo:original.business_info??"",
   lessonLabel:original.lesson_label,
   lessonDurationOptions:original.lesson_duration_options,
   makeupCreditExpiryDays:original.makeup_credit_expiry_days,
   notifyEmailInvoicePaid:original.notify_email_invoice_paid,
   paymentInstructions:original.payment_instructions??"",
   bccEmail:original.bcc_email??null,
  }});
  expect(back.status(),await back.text()).toBe(200);
 }
});

test("PARITY:PARITY-studio-policy-ordinary-fields-roundtrip persists every coach-owned setting through either surface",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const current=await page.request.get("/api/settings/policy");
 expect(current.status(),await current.text()).toBe(200);
 const original=await current.json() as Record<string,unknown>;
 const mapping=[
  ["businessName","business_name"],["businessWebsite","business_website"],
  ["businessContact","business_contact"],["businessInfo","business_info"],
  ["lessonLabel","lesson_label"],["lessonDurationOptions","lesson_duration_options"],
  ["timezone","timezone"],["cancellationWindowHours","cancellation_window_hours"],
  ["timelyCancelEarnsMakeup","timely_cancel_earns_makeup"],
  ["lateCancelEarnsMakeup","late_cancel_earns_makeup"],
  ["noShowEarnsMakeup","no_show_earns_makeup"],
  ["teacherCancelEarnsMakeup","teacher_cancel_earns_makeup"],
  ["makeupCreditExpiryDays","makeup_credit_expiry_days"],
  ["currency","currency"],
  ["invoiceCadence","invoice_cadence"],["paymentInstructions","payment_instructions"],
  ["paymentProvider","payment_provider"],["notifyInApp","notify_in_app"],
  ["notifyEmailPortalCancel","notify_email_portal_cancel"],
  ["notifyEmailInvoicePaid","notify_email_invoice_paid"],
  ["bccContactEmails","bcc_contact_emails"],["bccEmail","bcc_email"],
  ["aiProvider","ai_provider"],
 ] as const;
 const changes={
  businessName:"Verified chess club "+randomUUID().slice(0,8),
  businessWebsite:"https://academy.chesscoachpal.example",
  businessContact:"Coaching front desk",businessInfo:"Teacher reviewed studio description",
  lessonLabel:"Coaching lesson",lessonDurationOptions:[30,45,60],
  timezone:"Europe/London",cancellationWindowHours:24,
  timelyCancelEarnsMakeup:true,lateCancelEarnsMakeup:false,
  noShowEarnsMakeup:false,teacherCancelEarnsMakeup:true,
  makeupCreditExpiryDays:60,
  currency:"USD",invoiceCadence:"manual",
  paymentInstructions:"Payment instructions confirmed by teacher",
  paymentProvider:"manual",notifyInApp:false,
  notifyEmailPortalCancel:false,notifyEmailInvoicePaid:false,
  bccContactEmails:false,bccEmail:null,aiProvider:"none",
 };
 const restoration=Object.fromEntries(mapping.map(([client,db])=>{
  const value=original[db];
  // Website accepts empty text for fields that are nullable at rest.
  const emptyText=["businessName","businessWebsite","businessContact","businessInfo",
   "lessonLabel","paymentInstructions"];
  return [client,value??(emptyText.includes(client)?"":null)];
 }));
 try{
  const mcpSave=await call("ccp_teacher_settings_update",{
   changes,confirmed:true,
  });
  expect(mcpSave.error).toBeUndefined();
  const browser=await page.request.get("/api/settings/policy");
  expect(browser.status(),await browser.text()).toBe(200);
  const saved=await browser.json() as Record<string,unknown>;
  for(const [client,db] of mapping){
   expect(saved[db],client+" was not persisted").toEqual(
    changes[client as keyof typeof changes]);
  }
  const webEdit=await page.request.put("/api/settings/policy",{
   data:{lessonLabel:"Reviewed website lesson",cancellationWindowHours:12,
    teacherCancelEarnsMakeup:false,bccEmail:null},
  });
  expect(webEdit.status(),await webEdit.text()).toBe(200);
  const mcpRead=await call("ccp_teacher_settings_get",{});
  expect(mcpRead.error).toBeUndefined();
  expect(mcpRead.data).toMatchObject({
   lesson_label:"Reviewed website lesson",cancellation_window_hours:12,
   teacher_cancel_earns_makeup:false,bcc_email:null,
  });
  expect(mcpRead.data.stripe_secret_key).toBeNull();
  expect(mcpRead.data.ai_api_key).toBeNull();
 }finally{
  const res=await page.request.put("/api/settings/policy",{data:restoration});
  expect(res.status(),await res.text()).toBe(200);
 }
});

test("PARITY: account Ark timezone picker scrolls, supports keyboard selection, and persists through MCP",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const original=await call("ccp_teacher_settings_get",{});
 expect(original.error).toBeUndefined();
 const initial=original.data.timezone as string;
 const target=initial==="Pacific/Auckland"?"Africa/Johannesburg":"Pacific/Auckland";
 try{
   await page.setViewportSize({width:390,height:844});
   await page.goto("/account");
   const picker=page.getByRole("combobox",{name:"Default timezone"});
   await expect(picker).toContainText(initial);
   await picker.click();
   const list=page.getByRole("listbox");
   await expect(list).toBeVisible();
   expect(await list.getByRole("option").count()).toBeGreaterThan(400);
   expect(await list.evaluate(el=>el.scrollHeight>el.clientHeight&&getComputedStyle(el).overflowY==="scroll")).toBe(true);
   await list.hover();
   await list.evaluate(el=>{el.scrollTop=0;});
   await page.mouse.wheel(0,600);
   await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
   await page.keyboard.press("Escape");
   await expect(list).not.toBeVisible();
   await picker.focus();
   await page.keyboard.press("ArrowDown");
   await expect(list).toBeVisible();
   await page.keyboard.press("End");
   await page.keyboard.press("Enter");
   await expect(list).not.toBeVisible();
   await picker.click();
   await list.getByRole("option",{name:target,exact:true}).click();
   await expect(picker).toContainText(target);
   await page.getByRole("button",{name:"Save timezone"}).click();
   await expect.poll(async()=>(await call("ccp_teacher_settings_get",{})).data.timezone).toBe(target);
   await page.reload();
   await expect(picker).toContainText(target);
   await expect(page.locator("#displayName")).toHaveClass(/ccp-ark-field/);
   await expect(page.locator("#account-language")).toHaveClass(/ccp-ark-field/);
 }finally{
   const restored=await call("ccp_teacher_settings_update",{changes:{timezone:initial},confirmed:true});
   expect(restored.error).toBeUndefined();
 }
});
