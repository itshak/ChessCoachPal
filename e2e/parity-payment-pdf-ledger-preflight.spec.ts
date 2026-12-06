import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

/**
 * The customer payment page is a secure browser/provider handoff. MCP may
 * request its creation only after approval; neither interface can charge a
 * card directly or expose Stripe credentials.
 *
 * This E2E proves PDF and ledger equivalence, default checkout rejection,
 * owner isolation and no sensitive data in delegated model responses. A
 * configured Stripe live/sandbox success flow remains a separate acceptance
 * gate; do not use this test by itself to check the 93-case payment row.
 */
test("PARITY:PARITY-billing-pdf-ledger-checkout-preflight compares real browser and delegated MCP",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const headers={origin:invoiceTestOrigin};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const userClient=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const signed=await userClient.auth.signInWithPassword(isolatedTeacher);
 expect(signed.error).toBeNull();
 const f=await nativeInvoiceFixture(admin,userClient,{source:"period",amounts:[6300],email:"billing-parity-"+randomUUID()+"@example.invalid"});
 const invoiceId=f.id,path="/api/billing/invoices/"+invoiceId;
 const review=await call("ccp_billing_invoice_send_preview",{invoiceId,includeRecipients:true,confirmed:true});
 expect(review.error).toBeUndefined();
 const sent=await page.request.post(path+"/send",{headers,data:{approvalDigest:review.data.approvalDigest,confirmedEmail:true,...reviewedKey()}});
 expect(sent.status(),await sent.text()).toBe(200);
 const snap=await (await page.request.get(path)).json();
 const payment=await call("ccp_billing_manual_payment_record",{invoiceId,expectedHash:snap.previewHash,amountMinor:1700,receivedAt:new Date().toISOString(),
  method:"cash",methodLabel:null,reference:null,note:"Synthetic cash receipt",allocations:[{lineId:snap.items[0].lineId,amountMinor:1700}],...reviewedKey()});
 expect(payment.error).toBeUndefined();
 const receiptId=payment.data.payment.id;
 const withoutApproval=await call("ccp_billing_invoice_pdf",{invoiceId});
 expect(withoutApproval.error?.code).toBe("VALIDATION_ERROR");
 const pdf=await call("ccp_billing_invoice_pdf",{invoiceId,confirmed:true});
 expect(pdf.error).toBeUndefined();
 expect(pdf.data.mimeType).toBe("application/pdf");
 const decoded=Buffer.from(pdf.data.base64 as string,"base64");
 expect(decoded.subarray(0,5).toString()).toBe("%PDF-");
 expect(decoded.length).toBeGreaterThan(500);
 const websitePdf=await page.request.get("/api/billing/invoices/"+invoiceId+"/pdf");
 expect(websitePdf.status(),await websitePdf.text()).toBe(200);
 expect(websitePdf.headers()["content-type"]).toContain("application/pdf");
 expect(websitePdf.headers()["cache-control"]).toContain("no-store");
 const webBytes=await websitePdf.body();
 expect(webBytes.subarray(0,5).toString()).toBe("%PDF-");
 expect(webBytes.length).toBeGreaterThan(500);
 expect(webBytes.equals(decoded)).toBe(true);

 const withoutExportApproval=await call("ccp_billing_payments_export",{});
 expect(withoutExportApproval.error?.code).toBe("VALIDATION_ERROR");
 const exportByModel=await call("ccp_billing_payments_export",{confirmed:true});
 expect(exportByModel.error).toBeUndefined();
 const websiteCsv=await page.request.get("/api/billing/export");
 expect(websiteCsv.status(),await websiteCsv.text()).toBe(200);
 const csvText=await websiteCsv.text();
 const row=(csv:string)=>csv.split("\n").find(x=>x.includes(receiptId));
 expect(row(csvText)).toBeTruthy();
 expect(row(exportByModel.data.csv as string)).toBe(row(csvText));
 expect(JSON.stringify({pdf:pdf.data,ledger:exportByModel.data}))
   .not.toContain("token_digest");

 // An unconfirmed AI request cannot start a checkout, regardless of whether
 // the studio happens to have a payment provider configured.
 const unconfirmed=await call("ccp_billing_invoice_checkout",{
   invoiceId,confirmed:true,
 });
 expect(unconfirmed.error?.code).toBe("VALIDATION_ERROR");
 const foreignPdf=await call("ccp_billing_invoice_pdf",{
   invoiceId:randomUUID(),confirmed:true,
 });
 expect(foreignPdf.error?.code).toBe("NOT_FOUND");
 expect((await page.request.get("/api/billing/invoices/"+randomUUID()+"/pdf")).status()).toBe(404);

 // The CI studio does not configure a Stripe payment provider. Compare the
 // safe failure response rather than making any external payment request.
 const policy=await page.request.get("/api/settings/policy");
 expect(policy.status(),await policy.text()).toBe(200);
 const currentPolicy=await policy.json();
 if(currentPolicy.payment_provider!=="stripe"){
   const current=await (await page.request.get(path)).json();
   const approval={expectedHash:current.previewHash,confirmed:true,confirmedExternal:true};
   const browserCheckout=await page.request.post(path+"/checkout",{headers,data:approval});
   expect(browserCheckout.status()).toBe(400);
   expect(await browserCheckout.json()).toMatchObject({
     error:"Stripe is not configured for this studio",
   });
   const modelCheckout=await call("ccp_billing_invoice_checkout",{
     invoiceId,...approval,
   });
   expect(modelCheckout.error?.code).toBe("VALIDATION_ERROR");
   expect(JSON.stringify(modelCheckout)).not.toContain("sk_");
 }
});
