import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {PDFDocument} from "pdf-lib";
import {SEED_TEACHER} from "./helpers/auth";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-invoice-pdf-multipage-private-export preserves 150 line items and owner isolation",async({page,request})=>{
 test.setTimeout(240000);
 const call=await delegatedTool(page,request);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 const teacher=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
  auth:{persistSession:false,autoRefreshToken:false},
 });
 expect((await teacher.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 const portalToken=randomUUID();
 const fixture=await nativeInvoiceFixture(admin,teacher,{amounts:Array.from({length:150},()=>100),email:"multipage-"+randomUUID()+"@example.invalid",notes:"Exam preparation and tournament games. ".repeat(80)});
 const id=fixture.id;
 const preview=await call("ccp_billing_invoice_send_preview",{invoiceId:id,includeRecipients:true,confirmed:true});
 expect(preview.error).toBeUndefined();expect(preview.data.itemCount).toBe(150);
 const sent=await page.request.post("/api/billing/invoices/"+id+"/send",{headers:{origin:invoiceTestOrigin},data:{approvalDigest:preview.data.approvalDigest,confirmedEmail:true,...reviewedKey()}});
 expect(sent.status(),await sent.text()).toBe(200);
 const website=await page.request.get("/api/billing/invoices/"+id+"/pdf");
 expect(website.status(),await website.text()).toBe(200);
 expect(website.headers()["cache-control"]).toContain("no-store");
 const webBytes=await website.body();
 expect(webBytes.subarray(0,5).toString()).toBe("%PDF-");
 const webPdf=await PDFDocument.load(webBytes);
 expect(webPdf.getPageCount()).toBeGreaterThanOrEqual(4);
 const tool=await call("ccp_billing_invoice_pdf",{
  invoiceId:id,confirmed:true,
 });
 expect(tool.error).toBeUndefined();
 expect(tool.data.mimeType).toBe("application/pdf");
 const toolBytes=Buffer.from(tool.data.base64,"base64");
 const mcpPdf=await PDFDocument.load(toolBytes);
 expect(mcpPdf.getPageCount()).toBe(webPdf.getPageCount());
 expect(toolBytes.equals(webBytes)).toBe(true);
 expect(toolBytes.length).toBeLessThanOrEqual(512*1024);
 expect(webBytes.toString("latin1")).not.toContain(portalToken);
 expect(toolBytes.toString("latin1")).not.toContain(portalToken);
 const noConsent=await call("ccp_billing_invoice_pdf",{invoiceId:id});
 expect(noConsent.error?.code).toBe("VALIDATION_ERROR");
 // Test another real tenant's existing, owned PDF—not just an unknown UUID.
 const email="foreign-pdf-"+randomUUID()+"@example.com";
 const outsider=await admin.auth.admin.createUser({
  email,password:"SyntheticPdfIsolation-123!",email_confirm:true,
 });
 expect(outsider.error).toBeNull();
 const foreignTeacherId=outsider.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({
   id:foreignTeacherId,email,display_name:"Other PDF teacher",
   })).error).toBeNull();
  const otherDb=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  expect((await otherDb.auth.signInWithPassword({email,password:"SyntheticPdfIsolation-123!"})).error).toBeNull();
  const {id:foreignId}=await nativeInvoiceFixture(admin,otherDb,{amounts:[200]});
  const blocked=await page.request.get("/api/billing/invoices/"+foreignId+"/pdf");
  expect(blocked.status()).toBe(404);
  const mcpBlocked=await call("ccp_billing_invoice_pdf",{
   invoiceId:foreignId,confirmed:true,
  });
  expect(mcpBlocked.error?.code).toBe("NOT_FOUND");
 }finally{
  await eraseNativeSeriesFixture(admin,url,foreignTeacherId,email,"SyntheticPdfIsolation-123!");
 }
});

test("PARITY: English, Hebrew and Russian preferences yield identical private invoice PDF bytes via website and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request);
 const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.SUPABASE_SERVICE_ROLE_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
   });
 expect((await db.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 for(const locale of ["en","he","ru"] as const){
  const fixture=await nativeInvoiceFixture(admin,db,{amounts:[12345],currency:"ILS",email:"locale-pdf-"+randomUUID()+"@example.invalid",locale,name:"יוסף Петров "+randomUUID(),notes:"הערה Русский notes"});
  const invoiceId=fixture.id;
  const website=await page.request.get("/api/billing/invoices/"+invoiceId+"/pdf");
  expect(website.status(),await website.text()).toBe(200);
  const webBytes=await website.body();
  const webPdf=await PDFDocument.load(webBytes);
  expect(webPdf.getPageCount()).toBe(1);
  expect(webBytes.toString("latin1")).not.toContain(fixture.scope.billingAccountId);
  const viaModel=await call("ccp_billing_invoice_pdf",{
   invoiceId,confirmed:true,
  });
  expect(viaModel.error).toBeUndefined();
  const mcpBytes=Buffer.from(viaModel.data.base64,"base64");
  expect(mcpBytes.subarray(0,5).toString()).toBe("%PDF-");
  expect(mcpBytes.equals(webBytes),locale+" site and MCP must deliver identical PDF bytes").toBe(true);
  expect(mcpBytes.length).toBeLessThanOrEqual(512*1024);
 }
});
