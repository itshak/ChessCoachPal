import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {nativeInvoiceSources,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";

test("PARITY:PARITY-billing-generation-concurrent-commit permits one invoice and rolls back invalid regeneration",async({page,request,isolatedTeacher})=>{
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,options={auth:{persistSession:false,autoRefreshToken:false}};
 expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options),admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 expect((await db.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const f=await nativeInvoiceSources(admin,db,{source:"period",amounts:[6200]});
 const headers={origin:invoiceTestOrigin},choices={...f.scope,invoiceId:null,offset:0,limit:30};
 const sitePreview=await page.request.post("/api/billing/generate",{headers,data:{operation:"choices",...choices}});
 expect(sitePreview.status(),await sitePreview.text()).toBe(200);
 const mcpPreview=await call("ccp_billing_generation_preview",choices);
 expect(mcpPreview.error).toBeUndefined();expect(mcpPreview.data).toEqual(await sitePreview.json());
 expect(mcpPreview.data).toMatchObject({total:1,obligations:[{id:f.obligationIds[0],netDue:6200}]});
 const draft={...f.scope,invoiceId:null,expectedHash:null,obligationIds:f.obligationIds,sources:[],notes:"Competing reviewed generation",...reviewedKey()};
 const [web,model]=await Promise.all([
  page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...draft}}),
  call("ccp_billing_generation_commit",{...draft,...reviewedKey()}),
 ]);
 const webWon=web.status()===200,modelWon=model.error===undefined;
 expect(Number(webWon)+Number(modelWon)).toBe(1);
 if(!webWon)expect(web.status()).toBe(409);
 if(!modelWon)expect(model.error?.code).toBe("CONFLICT");
 const invoiceId=(webWon?await web.json():model.data).invoiceId as string;
 const lines=await admin.from("invoice_items").select("invoice_id,obligation_id,display_amount_minor").eq("teacher_id",f.teacherId).is("released_at",null);
 expect(lines.error).toBeNull();expect(lines.data).toEqual([{invoice_id:invoiceId,obligation_id:f.obligationIds[0],display_amount_minor:6200}]);
 const docs=await admin.from("invoices").select("id").eq("teacher_id",f.teacherId);
 expect(docs.error).toBeNull();expect(docs.data).toEqual([{id:invoiceId}]);
 const read=async()=>{const r=await page.request.get("/api/billing/invoices/"+invoiceId);expect(r.status(),await r.text()).toBe(200);return r.json();};
 const before=await read();expect(before.previewTotalMinor).toBe(6200);
 const replacement=await f.addCharge(7100);
 // A late invalid source must roll back release of the old line, the
 // document revision, and any valid source inserted earlier in this call.
 const bad={...f.scope,expectedHash:before.previewHash,obligationIds:[replacement,randomUUID()],sources:[],notes:"Invalid late source",...reviewedKey()};
 const path="/api/billing/invoices/"+invoiceId+"/regenerate";
 expect((await page.request.post(path,{headers,data:bad})).status()).toBe(409);
 expect((await call("ccp_billing_invoice_regenerate",{invoiceId,...bad})).error?.code).toBe("CONFLICT");
 expect(await read()).toEqual(before);
 expect((await call("ccp_billing_invoice_detail",{invoiceId,includePrivate:true,confirmed:true})).data).toEqual(before);
 const still=await admin.from("invoice_items").select("invoice_id,obligation_id,display_amount_minor").eq("teacher_id",f.teacherId).is("released_at",null);
 expect(still.error).toBeNull();expect(still.data).toEqual(lines.data);
 const fixed={...bad,obligationIds:[replacement],notes:"Reviewed replacement",...reviewedKey()};
 const rebuilt=await call("ccp_billing_invoice_regenerate",{invoiceId,...fixed});
 expect(rebuilt.error).toBeUndefined();expect(rebuilt.data.previewTotalMinor).toBe(7100);
 const replay=await page.request.post(path,{headers,data:fixed});
 expect(replay.status(),await replay.text()).toBe(200);expect(await replay.json()).toEqual({...rebuilt.data,replayed:true});
 expect(await read()).toMatchObject({revision:before.revision+1,previewTotalMinor:7100,items:[{obligationId:replacement,netDue:7100}]});
});
