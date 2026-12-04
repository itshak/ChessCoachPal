import {randomUUID} from "node:crypto";
import {expect,test,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {delegatedTool} from "./helpers/delegated-mcp";
import {SEED_TEACHER} from "./helpers/auth";
import {mailpitMessagesTo} from "./helpers/mailpit";

const headers={origin:invoiceTestOrigin};
type Caller=Awaited<ReturnType<typeof delegatedTool>>;
type Fixture=Awaited<ReturnType<typeof nativeInvoiceFixture>>;
const path=(id:string)=>"/api/billing/invoices/"+id;
async function detail(page:Page,id:string){
 const r=await page.request.get(path(id));expect(r.status(),await r.text()).toBe(200);return r.json();
}
async function approval(call:Caller,id:string){
 const r=await call("ccp_billing_invoice_send_preview",{invoiceId:id,includeRecipients:true,confirmed:true});
 expect(r.error).toBeUndefined();
 return {approvalDigest:r.data.approvalDigest,confirmedEmail:true,...reviewedKey()};
}
async function fixture(page:Page,call:Caller,amount:number,sent=false,source:"period"|"package"="period"){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options),db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 expect((await db.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 const email="billing-"+randomUUID()+"@example.invalid";
 const f=await nativeInvoiceFixture(admin,db,{amounts:[amount],source,email});
 if(sent){const r=await page.request.post(path(f.id)+"/send",{headers,data:await approval(call,f.id)});expect(r.status(),await r.text()).toBe(200);}
 return {...f,email,portalToken:randomUUID()};
}
async function payment(page:Page,id:string,amountMinor:number){
 const before=await detail(page,id);
 return {expectedHash:before.previewHash,amountMinor,receivedAt:new Date().toISOString(),method:"cash",methodLabel:null,reference:null,
  note:"Synthetic received cash",allocations:[{lineId:before.items[0].lineId,amountMinor}],...reviewedKey()};
}
type Payment=Awaited<ReturnType<typeof payment>>;
async function webPay(page:Page,id:string,data:Payment){
 const r=await page.request.post(path(id)+"/mark-paid",{headers,data});expect(r.status(),await r.text()).toBe(200);return r.json();
}
async function mcpPay(call:Caller,id:string,data:Payment){
 const r=await call("ccp_billing_manual_payment_record",{invoiceId:id,...data});expect(r.error).toBeUndefined();return r.data;
}
function correction(p:{allocations:{allocation:{id:string}}[]},amountMinor:number){
 return {allocationId:p.allocations[0].allocation.id,amountMinor,reason:"Reviewed correction of allocation",...reviewedKey()};
}
type Correction=ReturnType<typeof correction>;
async function webUndo(page:Page,id:string,paymentId:string,data:Correction){
 const r=await page.request.delete(path(id)+"/payments/"+paymentId,{headers,data});expect(r.status(),await r.text()).toBe(200);return r.json();
}
async function mcpUndo(call:Caller,id:string,paymentId:string,data:Correction){
 const r=await call("ccp_billing_manual_payment_delete",{invoiceId:id,paymentId,...data});expect(r.error).toBeUndefined();return r.data;
}
async function cashRows(f:Fixture){
 const r=await f.admin.from("received_payments").select("id,amount_cents").eq("teacher_id",f.teacherId).eq("billing_account_id",f.scope.billingAccountId);
 expect(r.error).toBeNull();return r.data!;
}
async function checkout(page:Page,f:Fixture){
 const before=await detail(page,f.id),session="cs_test_"+randomUUID().replaceAll("-",""),account="acct_synthetic_"+randomUUID().replaceAll("-","");
 // Synthetic verified-provider boundary; no real provider call.
 const r=await f.admin.rpc("ccp_coaching_claim_verified_checkout",{p_teacher:f.teacherId,p_invoice:f.id,p_expected_revision:before.revision,
  p_expected_amount:before.balance.outstanding,p_provider_account:account,p_checkout_session:session,p_checkout_url:"https://checkout.stripe.com/c/pay/"+session,p_previous_checkout:null});
 expect(r.error).toBeNull();return {id:r.data.checkout.id,session,account};
}
async function checkOpen(f:Fixture,c:Awaited<ReturnType<typeof checkout>>){
 const r=await f.admin.from("invoice_checkout_attempts").select("state,checkout_session_id").eq("teacher_id",f.teacherId).eq("id",c.id).single();
 expect(r.error).toBeNull();expect(r.data).toMatchObject({state:"open",checkout_session_id:c.session});
}
async function edit(page:Page,f:Fixture,obligationIds=f.obligationIds){
 return {...f.scope,obligationIds,sources:[],notes:"Reviewed revision",expectedHash:(await detail(page,f.id)).previewHash,...reviewedKey()};
}
async function voidReview(page:Page,id:string){return {expectedRevision:(await detail(page,id)).revision,...reviewedKey()};}
async function denyLegacyPortal(page:Page,f:Fixture&{portalToken:string}){
 const r=await page.goto("/portal/"+f.portalToken);expect(r?.status()).toBeLessThan(500);
 expect(await page.locator("body").innerText()).not.toContain(f.id);
}
test("PARITY:PARITY-billing-invoice-read-list mirrors owned totals and masks family credentials",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,16500,true);
 expect(await detail(page,f.id)).toMatchObject({invoiceId:f.id,status:"sent",previewTotalMinor:16500});
 const r=await call("ccp_billing_invoice_detail",{invoiceId:f.id});
 expect(r.error).toBeUndefined();expect(r.data).toMatchObject({invoiceId:f.id,status:"sent",previewTotalMinor:16500});
 expect(r.data.billingAccount.contactId).toBeUndefined();expect(JSON.stringify(r.data)).not.toMatch(/token_digest|portal_token|checkout_url/i);
 const list=await call("ccp_billing_invoices_list",{status:"sent",limit:100,offset:0});
 expect(list.error).toBeUndefined();expect(list.data.invoices).toEqual(expect.arrayContaining([expect.objectContaining({id:f.id,previewTotalMinor:16500})]));
});

test("PARITY:PARITY-billing-manual-payment record reverse and replay match website ledger",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,12000,true);
 const data=await payment(page,f.id,3000);
 const recorded=await call("ccp_billing_manual_payment_record",{invoiceId:f.id,...data});
 expect(recorded.error).toBeUndefined();
 const first=recorded.data;
 const replay=await page.request.post(path(f.id)+"/mark-paid",{headers,data});
 expect(replay.status(),await replay.text()).toBe(200);
 expect(await replay.json()).toEqual({...first,replayed:true});
 await webPay(page,f.id,await payment(page,f.id,2500));
 expect((await detail(page,f.id)).balance).toMatchObject({net_allocated:5500,outstanding:6500});
 const undo=correction(first,3000),r=await mcpUndo(call,f.id,first.payment.id,undo);
 expect(await webUndo(page,f.id,first.payment.id,undo)).toEqual({...r,replayed:true});
 expect((await detail(page,f.id)).balance).toMatchObject({net_allocated:2500,outstanding:9500});
 expect((await cashRows(f)).map(x=>x.amount_cents).sort()).toEqual([2500,3000]);
});

test("PARITY:PARITY-billing-void-delete refuses silent paid erasure and preserves invoice status",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,7500);
 expect((await page.request.delete(path(f.id),{headers})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_delete",{invoiceId:f.id,confirmed:true})).error?.code).toBe("DOCUMENT_HISTORY_IMMUTABLE");
 const review=await voidReview(page,f.id);
 expect((await call("ccp_billing_invoice_void",{invoiceId:f.id,...review})).error).toBeUndefined();
 expect((await detail(page,f.id)).status).toBe("void");expect((await page.request.delete(path(f.id),{headers})).status()).toBe(409);
 const r=await call("ccp_coaching_create_invoice_document",{...f.scope,obligationIds:f.obligationIds,notes:"Replacement document",...reviewedKey()});
 expect(r.error).toBeUndefined();expect(r.data.balance.net_due).toBe(7500);
});

test("PARITY:PARITY-billing-manual-payment-open-checkout-fails-closed in browser and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,6000),c=await checkout(page,f);
 const data=await payment(page,f.id,2000);
 expect((await page.request.post(path(f.id)+"/mark-paid",{headers,data})).status()).toBe(409);
 expect((await call("ccp_billing_manual_payment_record",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");
 expect(await cashRows(f)).toHaveLength(0);expect((await detail(page,f.id)).balance.outstanding).toBe(6000);await checkOpen(f,c);
});

test("PARITY:PARITY-billing-atomic-manual-payment-settlement serializes browser and MCP retries",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,10000,true),data=await payment(page,f.id,3000);
 const [w,m]=await Promise.all([webPay(page,f.id,data),mcpPay(call,f.id,data)]);
 expect(w.payment.id).toBe(m.payment.id);expect([w.replayed,m.replayed].filter(Boolean)).toHaveLength(1);
 expect(await cashRows(f)).toHaveLength(1);await webPay(page,f.id,await payment(page,f.id,7000));
 expect(await detail(page,f.id)).toMatchObject({status:"sent",balance:{settled:true,outstanding:0,net_allocated:10000}});
 expect((await mcpPay(call,f.id,data)).replayed).toBe(true);
 expect((await page.request.post(path(f.id)+"/mark-paid",{headers,data:{...data,note:"Changed same-key request"}})).status()).toBe(409);
 expect(await cashRows(f)).toHaveLength(2);
});

test("PARITY:PARITY-billing-atomic-payment-correction reopens settled invoice from MCP and website",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,5000,true);
 const a=await mcpPay(call,f.id,await payment(page,f.id,5000));
 expect((await detail(page,f.id)).balance.settled).toBe(true);
 await webUndo(page,f.id,a.payment.id,correction(a,5000));
 expect((await detail(page,f.id)).balance).toMatchObject({outstanding:5000,net_allocated:0,settled:false});
 const b=await webPay(page,f.id,await payment(page,f.id,5000));
 await mcpUndo(call,f.id,b.payment.id,correction(b,5000));
 expect(await detail(page,f.id)).toMatchObject({status:"sent",balance:{outstanding:5000,net_allocated:0}});
 const refund={kind:"payment_refund",targetId:b.payment.id,amountMinor:5000,reason:"Actual synthetic cash returned",effectiveAt:new Date().toISOString(),...reviewedKey()};
 const r=await page.request.post("/api/finance-ledger/reversals",{headers,data:refund});expect(r.status(),await r.text()).toBe(201);
 expect((await call("ccp_finance_reversal_record",refund)).data).toMatchObject({replayed:true});expect(await cashRows(f)).toHaveLength(2);
});

test("PARITY:PARITY-billing-shared-payment-validation rejects unknown fields in website and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,5000),data=await payment(page,f.id,2000);
 const invalid={...data,stripeToken:"synthetic forbidden field"};
 expect((await page.request.post(path(f.id)+"/mark-paid",{headers,data:invalid})).status()).toBe(400);
 expect((await call("ccp_billing_manual_payment_record",{invoiceId:f.id,...invalid})).error?.code).toBe("VALIDATION_ERROR");
 expect(await cashRows(f)).toHaveLength(0);const r=await webPay(page,f.id,data);
 expect(await mcpPay(call,f.id,data)).toEqual({...r,replayed:true});
});

test("PARITY:PARITY-billing-manual-payment-foreign-tenant-denial blocks website and MCP record and reversal",async({page,request})=>{
 const call=await delegatedTool(page,request),owned=await fixture(page,call,5000);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,email="foreign-payment-"+randomUUID()+"@example.invalid",password=randomUUID()+"-Aa123!";
 const user=await owned.admin.auth.admin.createUser({email,password,email_confirm:true});expect(user.error).toBeNull();const teacherId=user.data.user!.id;
 try{
  expect((await owned.admin.from("teachers").insert({id:teacherId,email,display_name:"Synthetic foreign owner"})).error).toBeNull();
  const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
  expect((await db.auth.signInWithPassword({email,password})).error).toBeNull();
  const f=await nativeInvoiceFixture(owned.admin,db,{source:"period",amounts:[5600]});
  const before=await db.rpc("ccp_coaching_preview_invoice",{p_invoice:f.id});expect(before.error).toBeNull();
  const paid=await db.rpc("ccp_coaching_record_invoice_payment",{p_invoice:f.id,p_expected_hash:before.data.previewHash,p_amount:900,p_received_at:new Date().toISOString(),
   p_method:"cash",p_method_label:null,p_reference:null,p_note:"Synthetic foreign cash",p_allocations:[{lineId:before.data.items[0].lineId,amountMinor:900}],p_request:randomUUID(),p_confirmed:true});
  expect(paid.error).toBeNull();const data=await payment(page,owned.id,500);
  expect((await page.request.post(path(f.id)+"/mark-paid",{headers,data})).status()).toBe(404);
  expect((await call("ccp_billing_manual_payment_record",{invoiceId:f.id,...data})).error?.code).toBe("NOT_FOUND");
  const undo=correction(paid.data,900);
  expect((await page.request.delete(path(f.id)+"/payments/"+paid.data.payment.id,{headers,data:undo})).status()).toBe(404);
  expect((await call("ccp_billing_manual_payment_delete",{invoiceId:f.id,paymentId:paid.data.payment.id,...undo})).error?.code).toBe("NOT_FOUND");
  expect((await db.rpc("ccp_coaching_preview_invoice",{p_invoice:f.id})).data.balance.net_allocated).toBe(900);
 }finally{await eraseNativeSeriesFixture(owned.admin,url,teacherId,email,password);}
});

test("PARITY:PARITY-billing-manual-payment-reverse-race leaves one ordered ledger correction across website and MCP",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,7700,true);
 const p=await mcpPay(call,f.id,await payment(page,f.id,7700)),a=correction(p,7700),b={...a,...reviewedKey()};
 const [w,m]=await Promise.all([page.request.delete(path(f.id)+"/payments/"+p.payment.id,{headers,data:a}),call("ccp_billing_manual_payment_delete",{invoiceId:f.id,paymentId:p.payment.id,...b})]);
 expect(Number(w.ok())+Number(!m.error)).toBe(1);if(!w.ok())expect(w.status()).toBe(409);if(m.error)expect(m.error.code).toBe("CONFLICT");
 expect(await cashRows(f)).toHaveLength(1);expect((await detail(page,f.id)).balance).toMatchObject({net_allocated:0,outstanding:7700});
 const rows=await f.admin.from("financial_reversals").select("id").eq("teacher_id",f.teacherId).eq("allocation_id",a.allocationId);
 expect(rows.error).toBeNull();expect(rows.data).toHaveLength(1);
});

test("PARITY:PARITY-billing-invoice-void-atomic-replay serializes browser and MCP and rejects changed-key reuse",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,8000,true),data=await voidReview(page,f.id);
 const [w,m]=await Promise.all([page.request.post(path(f.id)+"/void",{headers,data}),call("ccp_billing_invoice_void",{invoiceId:f.id,...data})]);
 expect(w.status()).toBe(200);expect(m.error).toBeUndefined();expect([(await w.json()).replayed,m.data.replayed].filter(Boolean)).toHaveLength(1);
 expect((await detail(page,f.id)).status).toBe("void");const other=await fixture(page,call,4500);
 const reused={...data,expectedRevision:(await detail(page,other.id)).revision};
 expect((await call("ccp_billing_invoice_void",{invoiceId:other.id,...reused})).error?.code).toBe("CONFLICT");
 expect((await detail(page,other.id)).status).toBe("draft");
 const invalid={...reused,...reviewedKey(),forcePaid:true};
 expect((await page.request.post(path(other.id)+"/void",{headers,data:invalid})).status()).toBe(400);
 expect((await call("ccp_billing_invoice_void",{invoiceId:other.id,...invalid})).error?.code).toBe("VALIDATION_ERROR");
});

test("PARITY:PARITY-billing-invoice-void-financial-guards refuse paid value and unresolved checkout",async({page,request})=>{
 const call=await delegatedTool(page,request),cash=await fixture(page,call,9000);
 await webPay(page,cash.id,await payment(page,cash.id,1900));const open=await fixture(page,call,6500);await checkout(page,open);
 for(const f of [cash,open]){const before=await detail(page,f.id),data=await voidReview(page,f.id);
  expect((await page.request.post(path(f.id)+"/void",{headers,data})).status()).toBe(409);
  expect((await call("ccp_billing_invoice_void",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");expect(await detail(page,f.id)).toEqual(before);}
});

test("PARITY:PARITY-billing-invoice-void-credit-guard refuses to orphan issued prepaid lessons",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,12000,false,"package"),packageId=f.packages[0];
 const initial=await f.db.rpc("ccp_coaching_credit_preview",{p_package:packageId});expect(initial.error).toBeNull();
 expect(initial.data).toMatchObject({fundedQuantity:0,purchaseDueMinor:12000});
 // Void releases only the document association; the purchase remains.
 const review=await voidReview(page,f.id);
 expect((await page.request.post(path(f.id)+"/void",{headers,data:review})).status()).toBe(200);
 expect((await call("ccp_billing_invoice_void",{invoiceId:f.id,...review})).data).toMatchObject({replayed:true});
 expect((await f.db.rpc("ccp_coaching_credit_preview",{p_package:packageId})).data).toEqual(initial.data);
 const replacement=await call("ccp_coaching_create_invoice_document",{...f.scope,obligationIds:f.obligationIds,notes:"Same purchase debt",...reviewedKey()});
 expect(replacement.error).toBeUndefined();const id=replacement.data.invoice.id,p=await webPay(page,id,await payment(page,id,12000));
 expect((await f.db.rpc("ccp_coaching_credit_preview",{p_package:packageId})).data.fundedQuantity).toBe(1);
 const data=await voidReview(page,id);expect((await page.request.post(path(id)+"/void",{headers,data})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_void",{invoiceId:id,...data})).error?.code).toBe("CONFLICT");
 expect((await call("ccp_billing_manual_payment_delete",{invoiceId:id,paymentId:p.payment.id,...correction(p,12000)})).error?.code).toBe("CONFLICT");
});

test("PARITY:PARITY-billing-regenerate-checkout-reconciliation blocks stale payment links for browser, MCP and SQL",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,5500),c=await checkout(page,f);
 const before=await detail(page,f.id),data=await edit(page,f);
 expect((await page.request.post(path(f.id)+"/regenerate",{headers,data})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_regenerate",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");
 const direct=await f.db.rpc("ccp_coaching_save_invoice_draft",{p_invoice:f.id,p_expected_hash:data.expectedHash,p_account:f.scope.billingAccountId,p_currency:f.scope.currency,
  p_start:f.scope.periodStart,p_end:f.scope.periodEnd,p_obligations:data.obligationIds,p_sources:[],p_notes:data.notes,p_request:randomUUID(),p_confirmed:true});
 expect(direct.error?.message).toContain("STALE_OR_UNEDITABLE_DRAFT");expect(await detail(page,f.id)).toEqual(before);await checkOpen(f,c);
 expect((await f.admin.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:f.teacherId,p_provider_account:c.account,p_checkout_session:c.session})).error).toBeNull();
 expect((await page.request.post(path(f.id)+"/regenerate",{headers,data:await edit(page,f)})).status()).toBe(200);
});

test("PARITY:PARITY-billing-draft-partial-payment stays private and reopens to draft",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,9000),data=await payment(page,f.id,3200);
 const [w,m]=await Promise.all([webPay(page,f.id,data),mcpPay(call,f.id,data)]);
 expect(w.payment.id).toBe(m.payment.id);expect([w.replayed,m.replayed].filter(Boolean)).toHaveLength(1);
 expect(await detail(page,f.id)).toMatchObject({status:"draft",sentAt:null,balance:{outstanding:5800}});await denyLegacyPortal(page,f);
 const other=await f.addCharge(1000);expect((await page.request.put(path(f.id),{headers,data:await edit(page,f,[other])})).status()).toBe(409);
 expect((await page.request.delete(path(f.id),{headers})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_delete",{invoiceId:f.id,confirmed:true})).error?.code).toBe("DOCUMENT_HISTORY_IMMUTABLE");
 expect((await page.request.get(path(f.id)+"/pdf")).status()).toBe(200);
 const p=await mcpPay(call,f.id,await payment(page,f.id,5800));
 expect(await detail(page,f.id)).toMatchObject({status:"draft",sentAt:null,balance:{settled:true,outstanding:0}});await denyLegacyPortal(page,f);
 await webUndo(page,f.id,p.payment.id,correction(p,5800));expect(await detail(page,f.id)).toMatchObject({status:"draft",balance:{net_allocated:3200,outstanding:5800}});
 expect(await cashRows(f)).toHaveLength(2);
});

test("PARITY:PARITY-billing-regenerate-draft-with-payments protects the received balance",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,6500);
 await webPay(page,f.id,await payment(page,f.id,2000));const before=await detail(page,f.id),other=await f.addCharge(1000),data=await edit(page,f,[other]);
 const direct=await f.db.rpc("ccp_coaching_save_invoice_draft",{p_invoice:f.id,p_expected_hash:data.expectedHash,p_account:f.scope.billingAccountId,p_currency:f.scope.currency,
  p_start:f.scope.periodStart,p_end:f.scope.periodEnd,p_obligations:data.obligationIds,p_sources:[],p_notes:data.notes,p_request:randomUUID(),p_confirmed:true});
 expect(direct.error?.message).toContain("PAID_OBLIGATION_CANNOT_BE_REMOVED");
 expect((await page.request.post(path(f.id)+"/regenerate",{headers,data})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_regenerate",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");expect(await detail(page,f.id)).toEqual(before);
});

test("PARITY:PARITY-billing-send-claim rejects stale payment snapshots before email",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,7000),before=await detail(page,f.id),data=await approval(call,f.id);
 await mcpPay(call,f.id,await payment(page,f.id,1800));expect((await page.request.post(path(f.id)+"/send",{headers,data})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_send",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");
 const direct=await f.db.rpc("ccp_coaching_issue_invoice",{p_invoice:f.id,p_expected_hash:before.previewHash,p_request:randomUUID(),p_confirmed:true});
 expect(direct.error?.code).toBe("23514");expect(await detail(page,f.id)).toMatchObject({status:"draft",sentAt:null,balance:{outstanding:5200}});
 expect(await mailpitMessagesTo(request,f.email)).toHaveLength(0);
});

test("PARITY:PARITY-billing-paid-before-send remains private until deliberate delivery",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await fixture(page,call,5400);
 await webPay(page,f.id,await payment(page,f.id,5400));
 expect(await detail(page,f.id)).toMatchObject({status:"draft",sentAt:null,balance:{settled:true,outstanding:0}});await denyLegacyPortal(page,f);
 const preview=await call("ccp_billing_invoice_send_preview",{invoiceId:f.id,includeRecipients:true,confirmed:true});
 expect(preview.error).toBeUndefined();expect(preview.data).toMatchObject({paidCents:5400,balanceCents:0});
 const data={approvalDigest:preview.data.approvalDigest,confirmedEmail:true,...reviewedKey()};
 expect((await page.request.post(path(f.id)+"/send",{headers,data})).status()).toBe(200);
 expect(await detail(page,f.id)).toMatchObject({status:"sent",balance:{settled:true,outstanding:0}});expect((await detail(page,f.id)).sentAt).toBeTruthy();
 await denyLegacyPortal(page,f);expect((await call("ccp_billing_invoice_send",{invoiceId:f.id,...data})).error?.code).toBe("CONFLICT");
 await expect.poll(async()=> (await mailpitMessagesTo(request,f.email)).length,{timeout:10000}).toBe(1);
});
