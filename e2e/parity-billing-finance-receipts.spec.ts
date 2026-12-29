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
 for(const bad of [{...draft,expectedHash:"a".repeat(64)},{...draft,invoiceId:randomUUID()},{...draft,ownerId:randomUUID()}]){
  const denied=await page.request.post("/api/billing/generate",{headers,data:{operation:"saveDraft",...bad}});
  expect(denied.status()).toBe(400);
  expect((await denied.json()).code).toBe("VALIDATION_ERROR");
  expect((await call("ccp_billing_generation_commit",bad)).error?.code).toBe("VALIDATION_ERROR");
 }
 const empty=await f.admin.from("invoices").select("id").eq("teacher_id",f.teacherId);
 expect(empty.error).toBeNull();expect(empty.data).toEqual([]);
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

test("PARITY: rendered generation reviews exact period slices and saves a private draft shared with MCP",async({page,request,isolatedTeacher})=>{
 test.setTimeout(120_000);
 const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,options={auth:{persistSession:false,autoRefreshToken:false}};
 expect(["127.0.0.1","localhost","[::1]"]).toContain(new URL(url).hostname);
 const db=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,options);
 const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,options);
 expect((await db.auth.signInWithPassword(isolatedTeacher)).error).toBeNull();
 const f=await nativeInvoiceSources(admin,db,{source:"period",amounts:[],name:"Synthetic sliced draft payer"});
 const day=f.scope.periodStart;
 const terms=await call("ccp_coaching_save_agreement_version",{
  agreementId:null,expectedRevision:0,workplaceId:f.workplaceId,studentId:f.studentId,groupId:null,seriesId:null,sessionId:null,
  role:"participant_charge",payerMode:"assignment",billingAccountId:null,currency:"USD",model:"term",
  from:day,to:day,periodStart:day,periodEnd:day,note:"Synthetic explicitly reviewed contract",creditPolicy:null,
  attended:true,noShow:false,timelyCancel:false,lateCancel:false,teacherCancel:false,makeup:false,
  components:[{kind:"fixed_course",role:"standalone",eligibility:"all_qualifying",amountMinor:6200,periodCadence:"contract_period",extraAllQualifyingConfirmed:false}],
  closePrevious:null,...reviewedKey()
 });
 expect(terms.error).toBeUndefined();
 const versionId=terms.data.version.id as string;
 const reviewReason="Synthetic reviewed partial contract amount";
 await page.goto("/billing");
 await page.getByRole("button",{name:"New invoice draft",exact:true}).click();
 const form=page.getByRole("region",{name:"New invoice draft",exact:true});
 await expect(form).toBeVisible();
 await expect(form.getByRole("combobox",{name:"Billing account",exact:true})).toBeVisible();
 await form.getByRole("combobox",{name:"Billing account",exact:true}).selectOption(f.scope.billingAccountId,{timeout:15000});
 await form.getByLabel("Currency",{exact:true}).fill("USD");
 await form.getByLabel("Period start",{exact:true}).fill(day);
 await form.getByLabel("Period end",{exact:true}).fill(day);
 await form.getByText("Add a reviewed source proposal",{exact:true}).click();
 await form.getByLabel("Source type",{exact:true}).selectOption("period");
 await form.getByLabel("Agreement version ID",{exact:true}).fill(versionId);
 await form.getByLabel("Student ID",{exact:true}).fill(f.studentId);
 await form.getByLabel("Review explicit period slices",{exact:true}).check();
 const previewButton=form.getByRole("button",{name:"Preview",exact:true});
 await expect(previewButton).toBeDisabled();
 await form.getByLabel("Slice 1: agreement version ID",{exact:true}).fill(versionId);
 await form.getByLabel("Slice 1: service start",{exact:true}).fill(day);
 await form.getByLabel("Slice 1: service end",{exact:true}).fill(day);
 await form.getByLabel("Slice 1: amount (minor units)",{exact:true}).fill("5100");
 await form.getByLabel("Slice 1: review reason",{exact:true}).fill(reviewReason);
 const recipe={kind:"period",versionId,studentId:f.studentId,groupId:null,periodStart:day,periodEnd:day,
  slices:[{versionId,serviceFrom:day,serviceTo:day,mode:"fixed_reviewed",amountMinor:5100,reason:reviewReason}]};
 const model=await call("ccp_coaching_preview_invoice_source",{recipe});
 expect(model.error).toBeUndefined();expect(model.data.amountMinor).toBe(5100);
 const generationPath="/api/billing/generate";
 const waitPreview=()=>page.waitForResponse(r=>r.url().endsWith(generationPath)&&r.request().method()==="POST"&&r.request().postDataJSON().operation==="sourcePreview");
 const first=waitPreview();await previewButton.click();const preview=await first;
 expect(preview.status(),await preview.text()).toBe(200);
 expect(preview.request().postDataJSON()).toEqual({operation:"sourcePreview",recipe});
 expect(await preview.json()).toEqual(model.data);
 const add=form.getByRole("button",{name:"Add reviewed proposal",exact:true});
 await expect(add).toBeVisible();
 await form.getByLabel("Slice 1: review reason",{exact:true}).fill("Synthetic edited review reason");
 await expect(add).toHaveCount(0);
 await expect(previewButton).toBeVisible();
 await form.getByLabel("Slice 1: review reason",{exact:true}).fill(reviewReason);
 const refreshed=waitPreview();await previewButton.click();const reviewedAgain=await refreshed;
 expect(reviewedAgain.status(),await reviewedAgain.text()).toBe(200);
 expect(await reviewedAgain.json()).toEqual(model.data);
 await expect(add).toBeVisible();
 await add.click();
 await form.getByLabel("Notes",{exact:true}).fill("Synthetic sliced pending draft");
 const before=await admin.from("financial_obligations").select("id").eq("teacher_id",f.teacherId);
 expect(before.error).toBeNull();expect(before.data).toEqual([]);
 await form.getByRole("button",{name:"Save reviewed draft",exact:true}).click();
 const dialog=page.getByRole("alertdialog");
 await expect(dialog).toBeVisible();
 const saved=page.waitForResponse(r=>r.url().endsWith(generationPath)&&r.request().method()==="POST"&&r.request().postDataJSON().operation==="saveDraft");
 await dialog.getByRole("button",{name:"Confirm",exact:true}).click();
 const response=await saved;expect(response.status(),await response.text()).toBe(200);
 const receipt=await response.json();
 const {operation,...input}=response.request().postDataJSON();
 expect(operation).toBe("saveDraft");
 expect(input).toMatchObject({invoiceId:null,expectedHash:null,sources:[{recipe,previewHash:model.data.previewHash}],confirmed:true});
 const replay=await call("ccp_billing_generation_commit",input);
 expect(replay.error).toBeUndefined();expect(replay.data).toEqual({...receipt,replayed:true});
 const invoice=await detail(page,receipt.invoiceId);
 expect(invoice).toMatchObject({status:"draft",previewTotalMinor:5100,balance:{net_due:0},pendingSources:[{recipe,displayMinor:5100}]});
 expect((await call("ccp_billing_invoice_detail",{invoiceId:receipt.invoiceId,includePrivate:true,confirmed:true})).data).toEqual(invoice);
 const after=await admin.from("financial_obligations").select("id").eq("teacher_id",f.teacherId);
 expect(after.error).toBeNull();expect(after.data).toEqual(before.data);
});
