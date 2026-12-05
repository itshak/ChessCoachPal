import {nativeInvoiceFixture,invoiceTestOrigin} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {createServer} from "node:http";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

for(const failExpiry of [false,true]){
test("PARITY:PARITY-configured-checkout-independent-two-claim-race keeps only one payable provider session; expiry failure="+failExpiry,async({page,request,isolatedTeacher})=>{
 test.skip(process.env.CI!=="true"||
  process.env.CCP_SYNTHETIC_STRIPE_ORIGIN!=="http://127.0.0.1:3997",
  "Fixed CI-only loopback provider required; no real payments");
 const minted:string[]=[];
 const sessions=new Map<string,Record<string,unknown>>();
 const keys:string[]=[];
 let allowExpiry=!failExpiry;
 const headers={origin:invoiceTestOrigin};
 const expired=new Set<string>();
 // The two requests must BOTH pass the no-link check and create an external
 // session before either provider response is released to the database claim.
 // Promise.all on the callers alone does not guarantee overlapping requests:
 // one may finish and the other correctly replay the stored checkout link.
 let releaseProviderPair:(()=>void)|undefined;
 const providerPairReady=new Promise<void>(resolve=>{releaseProviderPair=resolve;});
 const stripe=createServer(async(req,res)=>{
  const path=(req.url??"").split("?")[0];
  if(!String(req.headers.authorization??"").startsWith("Bearer sk_live_chesscoachpal_ci_")){
   res.writeHead(401);res.end();return;
  }
  if(req.method==="GET"&&path==="/v1/account"){
   res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({id:"acct_synthetic_race",object:"account"}));return;
  }
  if(req.method==="POST"&&path==="/v1/checkout/sessions"){
   let data="";for await(const chunk of req)data+=String(chunk);
   const form=new URLSearchParams(data);keys.push(String(req.headers["idempotency-key"]??""));
   const id="cs_test_ccp"+String(minted.length+1).padStart(8,"0");
   minted.push(id);
   const session={id,object:"checkout.session",status:"open",mode:"payment",payment_status:"unpaid",
    amount_total:Number(form.get("line_items[0][price_data][unit_amount]")),currency:form.get("line_items[0][price_data][currency]"),
    metadata:{teacher_id:form.get("metadata[teacher_id]"),invoice_id:form.get("metadata[invoice_id]")},
    livemode:false,url:"https://checkout.stripe.com/c/pay/"+id};
   sessions.set(id,session);
   if(minted.length===2)releaseProviderPair?.();
   const bothArrived=await Promise.race([
     providerPairReady.then(()=>true),
     new Promise<boolean>(resolve=>setTimeout(()=>resolve(false),15000)),
   ]);
   if(!bothArrived){
     res.writeHead(503,{"Content-Type":"application/json"});
     res.end(JSON.stringify({error:"Two independent provider requests did not arrive"}));
     return;
   }
   res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify(session));
   return;
  }
  const match=path.match(/^\/v1\/checkout\/sessions\/(cs_test_ccp[0-9]{8})(\/expire)?$/);
  if(match&&req.method==="GET"&&!match[2]){
   res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify({...sessions.get(match[1]),status:expired.has(match[1])?"expired":"open"}));return;
  }
  if(match&&req.method==="POST"&&match[2]){
   if(!allowExpiry){res.writeHead(400,{"Content-Type":"application/json"});res.end(JSON.stringify({error:{message:"Synthetic expiry rejected"}}));return;}
   expired.add(match[1]);res.writeHead(200,{"Content-Type":"application/json"});
   res.end(JSON.stringify({...sessions.get(match[1]),status:"expired"}));
   return;
  }
  res.writeHead(404,{"Content-Type":"application/json"});res.end("{}");
 });
 await new Promise<void>((resolve,reject)=>{
  stripe.once("error",reject);stripe.listen(3997,"127.0.0.1",resolve);
 });
 let configured=false;
 try{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const before=await page.request.get("/api/settings/policy");
  expect(before.status(),await before.text()).toBe(200);
  expect((await before.json()).payment_provider).toBe("manual");
  const secret="sk_live_chesscoachpal_ci_"+randomUUID().replaceAll("-","");
  const publishable="pk_live_chesscoachpal_ci_"+randomUUID().replaceAll("-","");
  const settings=await page.request.put("/api/settings/policy",{headers,data:{
   paymentProvider:"stripe",stripeSecretKey:secret,stripePublishableKey:publishable,
  }});
  expect(settings.status(),await settings.text()).toBe(200);
  configured=true;
  expect(JSON.stringify(await settings.json())).not.toContain(secret);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
  const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
  const login=await client.auth.signInWithPassword(isolatedTeacher);
  expect(login.error).toBeNull();
  const f=await nativeInvoiceFixture(admin,client,{source:"period",amounts:[6100]});
  const invoiceId=f.id,path="/api/billing/invoices/"+invoiceId+"/checkout";
  const detail=await page.request.get("/api/billing/invoices/"+invoiceId);
  expect(detail.status()).toBe(200);
  const approval={expectedHash:(await detail.json()).previewHash,confirmed:true,confirmedExternal:true};
  const [site,agent]=await Promise.all([
   page.request.post(path,{headers,data:approval}),
   call("ccp_billing_invoice_checkout",{
    invoiceId,...approval,
   }),
  ]);
  const webOk=site.status()===200,agentOk=agent.error===undefined;
  expect(Number(webOk)+Number(agentOk)).toBe(1);
  if(!webOk)expect(site.status(),await site.text()).toBe(failExpiry?503:409);
  if(!agentOk)expect(agent.error?.code).toBe(failExpiry?"BILLING_ERROR":"CONFLICT");
  expect(minted).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  const stored=await admin.from("invoice_checkout_attempts")
   .select("checkout_session_id,checkout_url,state").eq("invoice_id",invoiceId);
  expect(stored.error).toBeNull();expect(stored.data).toHaveLength(2);
  const active=stored.data!.find(r=>r.state==="open")!;
  const rejected=stored.data!.find(r=>r.state!=="open")!;
  const winner=active.checkout_session_id as string,loser=rejected.checkout_session_id as string;
  expect(minted).toContain(winner);expect(minted).toContain(loser);
  expect(rejected.state).toBe(failExpiry?"rejected":"rejected_expired");
  expect(expired.has(loser)).toBe(!failExpiry);expect(expired.has(winner)).toBe(false);
  expect(webOk?await site.json():agent.data).toEqual({url:active.checkout_url,sessionId:winner});
  const replay=await call("ccp_billing_invoice_checkout",{
   invoiceId,...approval,
  });
  expect(replay.error).toBeUndefined();
  expect(replay.data).toEqual({
   url:active.checkout_url,sessionId:winner,
  });
  expect(minted).toHaveLength(2);
  expect(JSON.stringify({stored:stored.data,replay})).not.toContain(secret);
  const webReview=await page.request.get(path);expect(webReview.status()).toBe(200);
  const review=await webReview.json();
  expect((await call("ccp_billing_invoice_checkout_review",{invoiceId})).data).toEqual(review);
  expect(review.checkout.sessionId).toBe(winner);
  expect(review.checkout).not.toHaveProperty("url");
  expect(review.reconciliation).toHaveLength(failExpiry?1:0);
  if(failExpiry){
   expect(review.reconciliation[0]).toMatchObject({sessionId:loser,state:"rejected"});
   expect(JSON.stringify(review)).not.toContain(rejected.checkout_url);
   allowExpiry=true;
   const body={sessionId:loser,expectedHash:review.previewHash,confirmed:true,confirmedExternal:true};
   const reconciled=await call("ccp_billing_invoice_checkout_cancel",{invoiceId,...body});
   expect(reconciled.error).toBeUndefined();expect(reconciled.data).toMatchObject({state:"rejected_expired",replayed:false});
   const retry=await page.request.delete(path,{headers,data:body});expect(retry.status(),await retry.text()).toBe(200);
   expect(await retry.json()).toMatchObject({state:"rejected_expired",replayed:true});
  }
  expect(expired.has(loser)).toBe(true);expect(expired.has(winner)).toBe(false);
  const final=(await call("ccp_billing_invoice_checkout_review",{invoiceId})).data;
  expect(final.reconciliation).toEqual([]);
  const resolved=await page.request.delete(path,{headers,data:{sessionId:winner,expectedHash:final.previewHash,confirmed:true,confirmedExternal:true}});
  expect(resolved.status(),await resolved.text()).toBe(200);
  expect(expired.has(winner)).toBe(true);
  const history=await admin.from("invoice_checkout_attempts").select("checkout_session_id,state").eq("invoice_id",invoiceId);
  expect(history.error).toBeNull();
  expect(history.data).toEqual(expect.arrayContaining([{checkout_session_id:winner,state:"expired"},{checkout_session_id:loser,state:"rejected_expired"}]));

 }finally{
  if(configured){
   const restore=await page.request.put("/api/settings/policy",{headers,data:{
    paymentProvider:"manual",clearStripeSecretKey:true,
    clearStripePublishableKey:true,clearStripeWebhookSecret:true,
   }});
   expect(restore.status(),await restore.text()).toBe(200);
  }
  await new Promise<void>(resolve=>{stripe.close(()=>resolve());stripe.closeAllConnections();});
 }
});
}
