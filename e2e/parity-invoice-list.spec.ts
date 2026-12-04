import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {SEED_TEACHER} from "./helpers/auth";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-billing-invoice-list-detail reads owned totals and redacts confidential fields",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,
   {auth:{persistSession:false,autoRefreshToken:false}});
 const auth=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
   {auth:{persistSession:false,autoRefreshToken:false}});
 const login=await auth.auth.signInWithPassword(SEED_TEACHER);
 expect(login.error).toBeNull();
 const stamp=randomUUID().slice(0,9);
 const fixture=await nativeInvoiceFixture(admin,auth,{amounts:[18750],currency:"ILS",email:"statement-"+stamp+"@example.invalid",name:"Statement family "+stamp});
 const invoiceId=fixture.id;
 const preview=await call("ccp_billing_invoice_send_preview",{invoiceId,includeRecipients:true,confirmed:true});
 expect(preview.error).toBeUndefined();
 const sent=await page.request.post("/api/billing/invoices/"+invoiceId+"/send",{headers:{origin:invoiceTestOrigin},data:{approvalDigest:preview.data.approvalDigest,confirmedEmail:true,...reviewedKey()}});
 expect(sent.status(),await sent.text()).toBe(200);
 const browser=await page.request.get("/api/billing/invoices/"+invoiceId);
 expect(browser.status(),await browser.text()).toBe(200);
 const site=await browser.json() as {
   previewTotalMinor:number;currency:string;
   billingAccount:{id:string;displayName:string};
 };
 expect(site.previewTotalMinor).toBe(18750);
 expect(site.currency).toBe("ILS");
 const detail=await call("ccp_billing_invoice_detail",{invoiceId});
 expect(detail.error).toBeUndefined();
 expect(detail.data).toMatchObject({
   invoiceId,status:"sent",currency:"ILS",previewTotalMinor:18750,
 });
 expect(detail.data.billingAccount).toMatchObject({id:fixture.scope.billingAccountId});
 expect(JSON.stringify(detail.data)).not.toMatch(/token_digest|portal_token/i);
 expect(detail.data.stripe_checkout_url).toBeUndefined();
 expect(site.billingAccount.displayName).toContain("Statement family");
 const list=await call("ccp_billing_invoices_list",{
   status:"sent",limit:100,offset:0,
 });
 expect(list.error).toBeUndefined();
 expect(list.data.invoices.some((x:{id:string;previewTotalMinor:number})=>
   x.id===invoiceId&&x.previewTotalMinor===site.previewTotalMinor)).toBe(true);
 expect(list.data.invoices.every((x:{email?:string;portal_token?:string})=>
   !x.email&&!x.portal_token)).toBe(true);
 const privateDetail=await call("ccp_billing_invoice_detail",{
   invoiceId,includePrivate:true,confirmed:true,
 });
 expect(privateDetail.error).toBeUndefined();
 expect(privateDetail.data.billingAccount.contactId).toBe(fixture.contactId);
 expect(JSON.stringify(privateDetail.data)).not.toMatch(/token_digest|portal_token/i);
});
