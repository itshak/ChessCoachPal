import {isolatedTeacherTest} from "./helpers/isolated-teacher";
import {nativeInvoiceFixture,invoiceTestOrigin} from "./helpers/native-invoice";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SEED_TEACHER } from "./helpers/auth";
import { delegatedTool } from "./helpers/delegated-mcp";
import { mailpitMessagesTo } from "./helpers/mailpit";

/** A single reviewed, synthetic invoice; no real recipients or payments. */
test("PARITY:PARITY-billing-send-bulk-reviewed uses previews and at-most-once website/MCP delivery", async ({page, request}) => {
  const call = await delegatedTool(page, request);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
  const signed = await anon.auth.signInWithPassword(SEED_TEACHER);
  expect(signed.error).toBeNull();

  const invoices: Array<{id: string; email: string; cents: number}> = [];
  for (let i = 0; i < 4; i++) {
    const email = "bulk-invoice-" + randomUUID() + "@example.com";
    const cents = 4100 + 1000 * i;
    const {id:invoiceId}=await nativeInvoiceFixture(admin,anon,{amounts:[cents],email});
    const previewPath = "/api/billing/invoices/" + invoiceId + "/send";
    const browserPreview = await page.request.get(previewPath + "?includeRecipients=true");
    expect(browserPreview.status(), await browserPreview.text()).toBe(200);
    const site = await browserPreview.json();
    const modelPreview = await call("ccp_billing_invoice_send_preview", {
      invoiceId, includeRecipients: true, confirmed: true,
    });
    expect(modelPreview.error).toBeUndefined();
    expect(modelPreview.data).toEqual(site);
    expect(site.subtotalCents).toBe(cents);
    expect(site.recipients).toEqual([email]);
    expect(site.deliveryPossible).toBe(true);
    expect(JSON.stringify(modelPreview.data)).not.toMatch(/token_digest|portal_token/i);
    invoices.push({id: invoiceId, email, cents});
  }

  const ids = invoices.map(item => item.id);
  const denied = await call("ccp_billing_invoices_bulk", {
    ids, action: "send", confirmed: true,
  });
  expect(denied.error?.code).toBe("VALIDATION_ERROR");

  // A malformed browser batch is rejected before any invoices or emails change.
  const duplicate = await page.request.post("/api/billing/invoices/bulk", {headers:{origin:invoiceTestOrigin},
    data: {action: "send", ids: [ids[0], ids[0]],confirmed:true,confirmedEmail:true,previewDigest:"a".repeat(64)},
  });
  expect(duplicate.status()).toBe(400);
  for (const item of invoices) expect(await mailpitMessagesTo(request, item.email)).toHaveLength(0);

  const previewWeb=await page.request.post("/api/billing/invoices/bulk",{headers:{origin:invoiceTestOrigin},
    data:{action:"preview",ids:ids.slice(0,2),includeRecipients:true,confirmed:true},
  });
  expect(previewWeb.status(),await previewWeb.text()).toBe(200);
  const webRead=await previewWeb.json();
  expect(webRead.ok).toBe(true);
  expect(webRead.readyCount).toBe(2);
  expect(webRead.results[0].preview.recipients).toEqual([invoices[0].email]);
  const previewModel=await call("ccp_billing_invoices_bulk_preview",{
    ids:ids.slice(0,2),includeRecipients:true,confirmed:true,
  });
  expect(previewModel.error).toBeUndefined();
  expect(previewModel.data).toEqual(webRead);
  const deniedNoPreview=await page.request.post("/api/billing/invoices/bulk",{headers:{origin:invoiceTestOrigin},
    data:{action:"send",ids:ids.slice(0,2),confirmed:true,confirmedEmail:true},
  });
  expect(deniedNoPreview.status()).toBe(400);

  const website = await page.request.post("/api/billing/invoices/bulk", {headers:{origin:invoiceTestOrigin},
    data: {action: "send", ids: ids.slice(0, 2),
      confirmed:true,confirmedEmail:true,previewDigest:webRead.previewDigest},
  });
  expect(website.status(), await website.text()).toBe(200);
  const webBody = await website.json();
  expect(webBody).toMatchObject({ok: true, succeeded: 2, failed: []});
  expect(webBody.results.map((x: {id: string}) => x.id)).toEqual(ids.slice(0, 2));

  const mcpPreview=await call("ccp_billing_invoices_bulk_preview",{
    ids:ids.slice(2),includeRecipients:true,confirmed:true,
  });
  expect(mcpPreview.error).toBeUndefined();
  expect(mcpPreview.data.readyCount).toBe(2);
  const mcp = await call("ccp_billing_invoices_bulk", {
    ids: ids.slice(2), action: "send", confirmed: true, confirmedEmail: true,
    previewDigest:mcpPreview.data.previewDigest,
  });
  expect(mcp.error).toBeUndefined();
  expect(mcp.data).toMatchObject({ok: true, succeeded: 2, failed: []});
  expect(mcp.data.results.map((x: {id: string}) => x.id)).toEqual(ids.slice(2));

  for (const item of invoices) {
    await expect.poll(async () => (await mailpitMessagesTo(request, item.email)).length, {
      timeout: 10000,
    }).toBe(1);
    const browser = await page.request.get("/api/billing/invoices/" + item.id);
    expect(browser.status(), await browser.text()).toBe(200);
    const detail = await browser.json();
    expect(detail.status).toBe("sent");
    expect(detail.previewTotalMinor).toBe(item.cents);
    const model = await call("ccp_billing_invoice_detail", {invoiceId: item.id});
    expect(model.error).toBeUndefined();
    expect(model.data.status).toBe(detail.status);
    expect(model.data.previewTotalMinor).toBe(item.cents);
  }

  // Retrying on the opposite client must not send duplicate mail.
  const mcpReplay = await call("ccp_billing_invoices_bulk", {
    ids: ids.slice(0, 2), action: "send", confirmed: true, confirmedEmail: true,
    previewDigest:webRead.previewDigest,
  });
  expect(mcpReplay.error?.code).toBe("CONFLICT");
  const webReplay = await page.request.post("/api/billing/invoices/bulk", {headers:{origin:invoiceTestOrigin},
    data: {action: "send", ids: ids.slice(2),
      confirmed:true,confirmedEmail:true,previewDigest:mcpPreview.data.previewDigest},
  });
  expect(webReplay.status(), await webReplay.text()).toBe(409);
  for (const item of invoices) expect(await mailpitMessagesTo(request, item.email)).toHaveLength(1);
});

isolatedTeacherTest("PARITY: rendered bulk invoice send reviews exact recipients and never bulk-voids documents",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 expect(["localhost","127.0.0.1","[::1]"]).toContain(new URL(url).hostname);
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const signed=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 expect((await signed.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const first={name:"Synthetic bulk review A",email:"bulk-a-"+randomUUID()+"@example.invalid"};
 const second={name:"Synthetic bulk review B",email:"bulk-b-"+randomUUID()+"@example.invalid"};
 const a=await nativeInvoiceFixture(admin,signed,{...first,amounts:[4100]});
 const b=await nativeInvoiceFixture(admin,signed,{...second,amounts:[7200]});
 const ids=[a.id,b.id];
 const path="/api/billing/invoices/bulk",headers={origin:invoiceTestOrigin};
 const deniedPreview=await page.request.post(path,{headers,data:{action:"preview",ids,includeRecipients:true}});
 expect(deniedPreview.status()).toBe(400);
 expect((await call("ccp_billing_invoices_bulk_preview",{ids,includeRecipients:true})).error?.code).toBe("VALIDATION_ERROR");
 for(const action of ["void","delete"] as const){
  const input={ids,action,confirmed:true};
  const web=await page.request.post(path,{headers,data:input});
  expect(web.status()).toBe(409);
  expect((await web.json()).code).toBe("INDIVIDUAL_DOCUMENT_REVIEW_REQUIRED");
  expect((await call("ccp_billing_invoices_bulk",input)).error?.code).toBe("INDIVIDUAL_DOCUMENT_REVIEW_REQUIRED");
 }
 await page.goto("/billing");
 await page.getByRole("checkbox",{name:"Select "+first.name,exact:true}).check();
 await page.getByRole("checkbox",{name:"Select "+second.name,exact:true}).check();
 const button=page.getByRole("button",{name:"Send drafts (2)",exact:true});
 const reviewResponse=page.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==="POST"&&r.request().postDataJSON().action==="preview");
 await button.click();
 const reviewed=await reviewResponse;
 expect(reviewed.status(),await reviewed.text()).toBe(200);
 const preview=await reviewed.json();
 const actualIds=reviewed.request().postDataJSON().ids;
 expect([...actualIds].sort()).toEqual([...ids].sort());
 const model=await call("ccp_billing_invoices_bulk_preview",{ids:actualIds,includeRecipients:true,confirmed:true});
 expect(model.error).toBeUndefined();expect(model.data).toEqual(preview);
 const dialog=page.getByRole("alertdialog");
 await expect(dialog).toContainText(first.email);
 await expect(dialog).toContainText(second.email);
 await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
 for(const fixture of [a,b]){
  const row=await call("ccp_billing_invoice_detail",{invoiceId:fixture.id});
  expect(row.data.status).toBe("draft");
 }
 expect(await mailpitMessagesTo(request,first.email)).toHaveLength(0);
 expect(await mailpitMessagesTo(request,second.email)).toHaveLength(0);
 await button.click();
 await expect(dialog).toContainText(first.email);
 const commitResponse=page.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==="POST"&&r.request().postDataJSON().action==="send");
 await dialog.getByRole("button",{name:"Send",exact:true}).click();
 const sent=await commitResponse;
 expect(sent.status(),await sent.text()).toBe(200);
 const input=sent.request().postDataJSON();
 expect(input).toMatchObject({ids:actualIds,confirmed:true,confirmedEmail:true,previewDigest:preview.previewDigest});
 expect(await sent.json()).toMatchObject({succeeded:2,failed:[]});
 await expect(page.getByRole("status").filter({hasText:"Send: 2 succeeded"})).toBeVisible();
 expect((await call("ccp_billing_invoices_bulk",input)).error?.code).toBe("CONFLICT");
 for(const [fixture,recipient] of [[a,first.email],[b,second.email]] as const){
  await expect.poll(async()=> (await mailpitMessagesTo(request,recipient)).length,{timeout:10000}).toBe(1);
  const row=await page.request.get("/api/billing/invoices/"+fixture.id);
  expect(row.status()).toBe(200);
  expect((await row.json()).status).toBe("sent");
  expect((await call("ccp_billing_invoice_detail",{invoiceId:fixture.id})).data.status).toBe("sent");
 }
});
