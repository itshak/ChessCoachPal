import {randomUUID} from "node:crypto";
import {expect,type Page} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {nativeInvoiceSources,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";

const headers={origin:invoiceTestOrigin};
async function fixture(credentials:{email:string;password:string}){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,options={auth:{persistSession:false,autoRefreshToken:false}};
 expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 expect((await db.auth.signInWithPassword(credentials)).error).toBeNull();
 return nativeInvoiceSources(admin,db,{source:"period",amounts:[6200]});
}
async function detail(page:Page,id:string){
 const response=await page.request.get("/api/billing/invoices/"+id);
 expect(response.status(),await response.text()).toBe(200);return response.json();
}
test("PARITY:PARITY-billing-generation-receipt-replay creates one invoice under simultaneous website and MCP commit",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=await fixture(isolatedTeacher);
 const choices={...f.scope,invoiceId:null,offset:0,limit:30};
 const previewSite=await page.request.post("/api/billing/generate",{headers,data:{operation:"choices",...choices}});
 expect(previewSite.status(),await previewSite.text()).toBe(200);
 const preview=await previewSite.json();
 expect(preview).toMatchObject({total:1,obligations:[{id:f.obligationIds[0],netDue:6200,netAllocated:0}]});
 const previewTool=await call("ccp_billing_generation_preview",choices);
 expect(previewTool.error).toBeUndefined();expect(previewTool.data).toEqual(preview);
 const draft={...f.scope,invoiceId:null,expectedHash:null,obligationIds:f.obligationIds,sources:[],notes:"One reviewed native obligation",...reviewedKey()};
 const [web,agent]=await Promise.all([
  page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...draft}}),
  call("ccp_billing_generation_commit",draft),
 ]);
 expect(web.status(),await web.text()).toBe(200);expect(agent.error).toBeUndefined();
 const receipt=await web.json(),invoiceId=receipt.invoiceId as string;
 expect(agent.data.invoiceId).toBe(invoiceId);
 expect([receipt.replayed,agent.data.replayed].filter(Boolean)).toHaveLength(1);
 const invoice=await detail(page,invoiceId);
 expect(invoice).toMatchObject({status:"draft",previewTotalMinor:6200,items:[{obligationId:f.obligationIds[0],netDue:6200}]});
 const retry=await call("ccp_billing_generation_commit",draft);
 expect(retry.error).toBeUndefined();expect(retry.data).toMatchObject({replayed:true,invoiceId});
 const changed=await page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...draft,periodEnd:"2090-01-01"}});
 expect(changed.status()).toBe(409);
 // Generation and regeneration are aliases of the same native command;
 // the same key with a different operation payload must still conflict.
 const reuse={...draft,invoiceId,expectedHash:invoice.previewHash};
 expect((await call("ccp_billing_invoice_regenerate",reuse)).error?.code).toBe("CONFLICT");
 const rows=await f.admin.from("invoice_items").select("invoice_id,obligation_id,display_amount_minor").eq("teacher_id",f.teacherId).eq("obligation_id",f.obligationIds[0]).is("released_at",null);
 expect(rows.error).toBeNull();expect(rows.data).toEqual([{invoice_id:invoiceId,obligation_id:f.obligationIds[0],display_amount_minor:6200}]);
 const docs=await f.admin.from("invoices").select("id").eq("teacher_id",f.teacherId);
 expect(docs.error).toBeNull();expect(docs.data).toEqual([{id:invoiceId}]);
 expect((await page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...draft,confirmed:"true",idempotencyKey:randomUUID()}})).status()).toBe(400);
});
test("PARITY:PARITY-billing-regeneration-receipt-revision is transactional and replayable across both clients",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher),f=await fixture(isolatedTeacher);
 const generated=await page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...f.scope,invoiceId:null,expectedHash:null,obligationIds:f.obligationIds,sources:[],notes:"Initial review",...reviewedKey()}});
 expect(generated.status(),await generated.text()).toBe(200);
 const invoiceId=(await generated.json()).invoiceId as string,path="/api/billing/invoices/"+invoiceId+"/regenerate";
 const first=await detail(page,invoiceId);expect(first.previewTotalMinor).toBe(6200);
 // Draft revision selects reviewed native liabilities. Previously posted
 // obligations never change amount just because a rate or draft is edited.
 const added=await f.addCharge(8800);
 const payload={...f.scope,expectedHash:first.previewHash,obligationIds:[added],sources:[],notes:"Second reviewed source",...reviewedKey()};
 const [web,agent]=await Promise.all([
  page.request.post(path,{headers,data:payload}),call("ccp_billing_invoice_regenerate",{invoiceId,...payload}),
 ]);
 expect(web.status(),await web.text()).toBe(200);expect(agent.error).toBeUndefined();
 const result=await web.json();expect(result.previewTotalMinor).toBe(8800);expect(agent.data.previewTotalMinor).toBe(8800);
 expect([result.replayed,agent.data.replayed].filter(Boolean)).toHaveLength(1);
 const saved=await detail(page,invoiceId);
 expect(saved).toMatchObject({revision:first.revision+1,previewTotalMinor:8800,items:[{obligationId:added,netDue:8800}]});
 const next=await f.addCharge(9900);
 const replay=await page.request.post(path,{headers,data:payload});
 expect(replay.status(),await replay.text()).toBe(200);expect(await replay.json()).toMatchObject({replayed:true,previewTotalMinor:8800,revision:saved.revision});
 expect(await detail(page,invoiceId)).toEqual(saved);
 const stale={...payload,obligationIds:[next],...reviewedKey()};
 expect((await call("ccp_billing_invoice_regenerate",{invoiceId,...stale})).error?.code).toBe("CONFLICT");
 const fixed={...stale,expectedHash:saved.previewHash,...reviewedKey()};
 const done=await call("ccp_billing_invoice_regenerate",{invoiceId,...fixed});
 expect(done.error).toBeUndefined();expect(done.data.previewTotalMinor).toBe(9900);
 const final=await detail(page,invoiceId);expect(final).toMatchObject({revision:saved.revision+1,previewTotalMinor:9900,items:[{obligationId:next}]});
 const invalid={...fixed,providerSecret:"do-not-accept"};
 expect((await page.request.post(path,{headers,data:invalid})).status()).toBe(400);
 expect((await call("ccp_billing_invoice_regenerate",{invoiceId,...invalid})).error?.code).toBe("VALIDATION_ERROR");
 expect(await detail(page,invoiceId)).toEqual(final);
 const obligations=await f.admin.from("financial_obligations").select("id,amount_cents").eq("teacher_id",f.teacherId).in("id",[f.obligationIds[0],added,next]);
 expect(obligations.error).toBeNull();expect(obligations.data).toEqual(expect.arrayContaining([{id:f.obligationIds[0],amount_cents:6200},{id:added,amount_cents:8800},{id:next,amount_cents:9900}]));
});
