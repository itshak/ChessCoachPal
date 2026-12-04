import {nativeInvoiceFixture,reviewedKey} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-billing-export-escaped-ledger compares CSV and prevents formula execution",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const auth=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
 });
 const signed=await auth.auth.signInWithPassword(isolatedTeacher);
 expect(signed.error).toBeNull();
 const marker=randomUUID();
 const f=await nativeInvoiceFixture(admin,auth,{source:"period",amounts:[8500],currency:"ILS",name:"משפחת שחמט "+marker.slice(0,6)});
 const invoiceId=f.id;
 const detail=await page.request.get("/api/billing/invoices/"+invoiceId);expect(detail.status()).toBe(200);
 const snap=await detail.json();
 const paid=await call("ccp_billing_manual_payment_record",{invoiceId,expectedHash:snap.previewHash,amountMinor:2300,receivedAt:new Date().toISOString(),
  method:"cash",methodLabel:null,reference:"manual-"+marker,note:"  =2+2 "+marker,allocations:[{lineId:snap.items[0].lineId,amountMinor:2300}],...reviewedKey()});
 expect(paid.error).toBeUndefined();
 const receiptId=paid.data.payment.id;
 const missingApproval=await call("ccp_billing_payments_export",{});
 expect(missingApproval.error?.code).toBe("VALIDATION_ERROR");
 const mcp=await call("ccp_billing_payments_export",{confirmed:true});
 expect(mcp.error).toBeUndefined();
 const browser=await page.request.get("/api/billing/export");
 expect(browser.status(),await browser.text()).toBe(200);
 const websiteText=await browser.text();
 const mcpText=mcp.data.csv as string;
 const rowOf=(csv:string)=>csv.split("\n").find(line=>line.includes(receiptId));
 const row=rowOf(websiteText),modelRow=rowOf(mcpText);
 expect(row).toBeTruthy();
 expect(modelRow).toBe(row);
 expect(row).toContain("משפחת שחמט");
 expect(row).toContain("'  =2+2 "+marker);
 expect(row).toContain(",2300,ILS,cash,");
 expect(mcpText).toContain("amount_minor");
 expect(row).not.toContain(",  =2+2 ");
 expect(mcp.data.rowCount).toBeGreaterThan(0);
});
