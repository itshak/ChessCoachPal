import {randomUUID} from "node:crypto";
import {expect,test,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {eraseNativeSeriesFixture} from "./helpers/native-series";
import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {SEED_TEACHER} from "./helpers/auth";

async function draftInvoice(){
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 expect((await db.auth.signInWithPassword(SEED_TEACHER)).error).toBeNull();
 return nativeInvoiceFixture(admin,db,{amounts:[1400],currency:"ILS",notes:"Before replacement"});
}
async function websiteInvoice(page:Page,id:string){
 const r=await page.request.get("/api/billing/invoices/"+id);
 expect(r.status(),await r.text()).toBe(200);return r.json();
}
const headers={origin:invoiceTestOrigin};
type Fixture=Awaited<ReturnType<typeof draftInvoice>>;
async function editInput(f:Fixture,page:Page,notes:string,obligationIds=f.obligationIds){
 const prior=await websiteInvoice(page,f.id);
 return {...f.scope,expectedHash:prior.previewHash,obligationIds,sources:[],notes,...reviewedKey()};
}
test("PARITY:PARITY-billing-invoice-edit atomically replaces reviewed draft sources",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await draftInvoice();
 const first=await f.addCharge(1400),second=await f.addCharge(900);
 const input=await editInput(f,page,"Revised by MCP",[first,second]);
 const model=await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...input});
 expect(model.error).toBeUndefined();
 const site=await websiteInvoice(page,f.id);
 expect(site.notes).toBe(input.notes);expect(site.previewTotalMinor).toBe(2300);
 expect(site.items.map((x:{obligationId:string})=>x.obligationId).sort()).toEqual([first,second].sort());
 const third=await f.addCharge(500);
 const updated=await page.request.put("/api/billing/invoices/"+f.id,{headers,data:await editInput(f,page,"Revised by browser",[third])});
 expect(updated.status(),await updated.text()).toBe(200);
 const mcp=await call("ccp_billing_invoice_detail",{invoiceId:f.id,includePrivate:true,confirmed:true});
 expect(mcp.error).toBeUndefined();expect(mcp.data).toMatchObject({notes:"Revised by browser",previewTotalMinor:500,items:[{obligationId:third}]});
});
test("PARITY:PARITY-billing-invoice-revision and rollback reject unrelated financial sources without losing lines",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await draftInvoice();
 const before=await websiteInvoice(page,f.id),other=await draftInvoice();
 const bad=await editInput(f,page,"Must not persist",[...f.obligationIds,...other.obligationIds]);
 const invalid=await page.request.put("/api/billing/invoices/"+f.id,{headers,data:bad});
 expect(invalid.status()).toBe(409);expect(await websiteInvoice(page,f.id)).toEqual(before);
 // A different tenant's real obligation is also unavailable, and neither
 // browser nor delegated MCP may mutate the owned document with it.
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,options={auth:{persistSession:false,autoRefreshToken:false}};
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 const email="foreign-draft-"+randomUUID()+"@example.invalid",password=randomUUID()+"-Aa123!";
 const user=await admin.auth.admin.createUser({email,password,email_confirm:true});
 expect(user.error).toBeNull();const otherId=user.data.user!.id;
 try{
  expect((await admin.from("teachers").insert({id:otherId,email,display_name:"Synthetic other invoice owner"})).error).toBeNull();
  const foreign=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
  expect((await foreign.auth.signInWithPassword({email,password})).error).toBeNull();
  const otherDebt=await nativeInvoiceFixture(admin,foreign,{amounts:[150],currency:"ILS"});
  const wrong=await editInput(f,page,"Must not disclose other tenant",[...f.obligationIds,...otherDebt.obligationIds]);
  expect((await page.request.put("/api/billing/invoices/"+f.id,{headers,data:wrong})).status()).toBe(409);
  expect((await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...wrong})).error?.code).toBe("CONFLICT");
  expect(await websiteInvoice(page,f.id)).toEqual(before);
  expect((await call("ccp_billing_invoice_draft_update",{invoiceId:otherDebt.id,...wrong})).error?.code).toBe("NOT_FOUND");
 }finally{await eraseNativeSeriesFixture(admin,url,otherId,email,password);}

 const good=await editInput(f,page,"Actual revision");
 expect((await page.request.put("/api/billing/invoices/"+f.id,{headers,data:good})).status()).toBe(200);
 expect((await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...good,idempotencyKey:randomUUID(),notes:"Stale model overwrite"})).error?.code).toBe("CONFLICT");
 expect((await websiteInvoice(page,f.id)).notes).toBe(good.notes);
 expect((await call("ccp_billing_invoice_draft_update",{invoiceId:randomUUID(),...good,idempotencyKey:randomUUID()})).error?.code).toBe("NOT_FOUND");
 expect((await page.request.put("/api/billing/invoices/"+randomUUID(),{headers,data:{...good,idempotencyKey:randomUUID()}})).status()).toBe(404);
});
test("PARITY:PARITY-billing-invoice-detail-delete refuses deletion; reviewed void preserves document history and debt",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await draftInvoice();
 const before=await websiteInvoice(page,f.id);expect(before.status).toBe("draft");
 expect((await call("ccp_billing_invoice_delete",{invoiceId:f.id,confirmed:true})).error?.code).toBe("DOCUMENT_HISTORY_IMMUTABLE");
 expect((await page.request.delete("/api/billing/invoices/"+f.id,{headers})).status()).toBe(409);
 expect(await websiteInvoice(page,f.id)).toEqual(before);
 const review={expectedRevision:before.revision,...reviewedKey()};
 const result=await page.request.post("/api/billing/invoices/"+f.id+"/void",{headers,data:review});
 expect(result.status(),await result.text()).toBe(200);
 expect((await call("ccp_billing_invoice_void",{invoiceId:f.id,...review})).data).toMatchObject({replayed:true});
 expect((await websiteInvoice(page,f.id)).status).toBe("void");
 const replacement=await call("ccp_coaching_create_invoice_document",{...f.scope,obligationIds:f.obligationIds,notes:"Reissued debt",...reviewedKey()});
 expect(replacement.error).toBeUndefined();expect(replacement.data.balance.net_due).toBe(1400);
});
test("PARITY:PARITY-billing-draft-idempotent-replay preserves one website/MCP revision and rejects changed-key writes",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await draftInvoice();
 const input=await editInput(f,page,"Exactly one reviewed invoice edit");
 const model=await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...input});
 expect(model.error).toBeUndefined();expect(model.data.replayed).toBe(false);
 const first=await websiteInvoice(page,f.id);
 const replay=await page.request.put("/api/billing/invoices/"+f.id,{headers,data:input});
 expect(replay.status()).toBe(200);expect(await replay.json()).toEqual({...model.data,replayed:true});
 expect(await websiteInvoice(page,f.id)).toEqual(first);
 expect((await page.request.put("/api/billing/invoices/"+f.id,{headers,data:{...input,notes:"Different payload"}})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...input,...reviewedKey(),notes:"Stale revision"})).error?.code).toBe("CONFLICT");
 const corrected=await page.request.put("/api/billing/invoices/"+f.id,{headers,data:await editInput(f,page,"Website corrected reviewed edit")});
 expect(corrected.status()).toBe(200);
 expect((await call("ccp_billing_invoice_detail",{invoiceId:f.id,includePrivate:true,confirmed:true})).data.notes).toBe("Website corrected reviewed edit");
});
test("PARITY:PARITY-billing-draft-race-and-field-schema deduplicates concurrent writes and blocks undeclared fields",async({page,request})=>{
 const call=await delegatedTool(page,request),f=await draftInvoice(),debt=await f.addCharge(3400);
 const input=await editInput(f,page,"Concurrent invoice review",[debt]);
 const [website,agent]=await Promise.all([page.request.put("/api/billing/invoices/"+f.id,{headers,data:input}),call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...input})]);
 expect(website.status(),await website.text()).toBe(200);expect(agent.error).toBeUndefined();
 expect([(await website.json()).replayed,agent.data.replayed].filter(Boolean)).toHaveLength(1);
 const saved=await websiteInvoice(page,f.id);expect(saved.previewTotalMinor).toBe(3400);expect(saved.items).toMatchObject([{obligationId:debt}]);
 const bad={...input,providerSecret:"synthetic forbidden field"};
 expect((await page.request.put("/api/billing/invoices/"+f.id,{headers,data:bad})).status()).toBe(400);
 expect((await call("ccp_billing_invoice_draft_update",{invoiceId:f.id,...bad})).error?.code).toBe("VALIDATION_ERROR");
 expect(await websiteInvoice(page,f.id)).toEqual(saved);
});
