import {nativeInvoiceFixture} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {SEED_TEACHER} from "./helpers/auth";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-billing-send-preview checks totals and contacts without emailing or leaking secrets",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const auth=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const signed=await auth.auth.signInWithPassword(SEED_TEACHER);
 expect(signed.error).toBeNull();
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const email="preview-invoice-"+randomUUID()+"@example.com";
 const fixture=await nativeInvoiceFixture(admin,auth,{amounts:[9000],currency:"ILS",email,name:"Invoice preview household"});
 const invoiceId=fixture.id;
 const path="/api/billing/invoices/"+invoiceId+"/send";
 const website=await page.request.get(path);
 expect(website.status(),await website.text()).toBe(200);
 const preview=await website.json();
 expect(preview.subtotalCents).toBe(9000);
 expect(preview.itemCount).toBe(1);
 expect(preview.recipientCount).toBe(1);
 expect(preview.deliveryPossible).toBe(true);
 expect(preview.pdfReady).toBe(true);
 expect(preview.messageSubject).toContain("Invoice");
 expect(preview.recipients).toBeUndefined();
 const mcp=await call("ccp_billing_invoice_send_preview",{invoiceId});
 expect(mcp.error).toBeUndefined();
 expect(mcp.data).toEqual(preview);
 expect(JSON.stringify(mcp.data)).not.toMatch(/token_digest|portal_token/i);
 const refused=await call("ccp_billing_invoice_send_preview",{
   invoiceId,includeRecipients:true,
 });
 expect(refused.error?.code).toBe("VALIDATION_ERROR");
 const approved=await call("ccp_billing_invoice_send_preview",{
   invoiceId,includeRecipients:true,confirmed:true,
 });
 expect(approved.error).toBeUndefined();
 expect(approved.data.recipients).toEqual([email]);
 const browserPrivate=await page.request.get(path+"?includeRecipients=true");
 expect(browserPrivate.status()).toBe(200);
 expect(await browserPrivate.json()).toEqual(approved.data);
 await page.goto("/billing/"+invoiceId);
 await page.getByRole("button",{name:"Review delivery",exact:true}).click();
 await expect(page.getByText(email,{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Confirm delivery",exact:true}).click();
 const dialog=page.getByRole("alertdialog");
 await expect(dialog).toBeVisible();
 await expect(dialog).toContainText(email);
 await dialog.getByRole("button",{name:"Cancel"}).click();
 await expect(dialog).not.toBeVisible();
 const invoiceAfter=await page.request.get("/api/billing/invoices/"+invoiceId);
 expect(invoiceAfter.status()).toBe(200);
 expect((await invoiceAfter.json()).status).toBe("draft");
});
