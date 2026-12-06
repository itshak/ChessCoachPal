import {nativeInvoiceFixture,invoiceTestOrigin,reviewedKey} from "./helpers/native-invoice";
import {randomUUID} from "node:crypto";
import {createServer,type Server} from "node:http";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {createClient} from "@supabase/supabase-js";
import {delegatedTool} from "./helpers/delegated-mcp";

type StripeCall={path:string;idempotencyKey:string;amountCents:number};
async function close(server:Server){
 await new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();});
}

test("PARITY:PARITY-configured-checkout-pdf-ledger creates one safe provider session and settles by shared MCP+website",async({page,request,isolatedTeacher})=>{
 test.skip(process.env.CI!=="true"||
   process.env.CCP_SYNTHETIC_STRIPE_ORIGIN!=="http://127.0.0.1:3997",
   "Requires CI-only fixed loopback Stripe test provider");

 const calls:StripeCall[]=[];
 const sessions=new Map<string,Record<string,unknown>>(),keys=new Map<string,string>();
 const headers={origin:invoiceTestOrigin};
 const expired=new Set<string>();
 const stripe=createServer(async(req,res)=>{
   const path=(req.url??"").split("?")[0];
   const token=req.headers.authorization??"";
   if(!token.startsWith("Bearer sk_live_chesscoachpal_ci_")){
     res.writeHead(401);res.end();return;
   }
   if(req.method==="GET"&&path==="/v1/account"){
     res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({id:"acct_synthetic_checkout",object:"account"}));return;
   }
   if(req.method==="POST"&&path==="/v1/checkout/sessions"){
     let data="";
     for await(const chunk of req)data+=String(chunk);
     const body=new URLSearchParams(data);
     const amount=Number(body.get("line_items[0][price_data][unit_amount]"));
     if(!Number.isInteger(amount)||amount<=0||amount>50000){
       res.writeHead(400,{"Content-Type":"application/json"});
       res.end(JSON.stringify({error:{type:"invalid_request_error",message:"Invalid synthetic amount"}}));return;
     }
     const idempotencyKey=String(req.headers["idempotency-key"]??"");
     const prior=keys.get(idempotencyKey);
     if(prior){res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(sessions.get(prior)));return;}
     const session="cs_test_ccp"+String(calls.length+1).padStart(8,"0");
     calls.push({path,idempotencyKey,amountCents:amount});
     const value={id:session,object:"checkout.session",mode:"payment",status:"open",payment_status:"unpaid",
       amount_total:amount,currency:body.get("line_items[0][price_data][currency]"),
       metadata:{teacher_id:body.get("metadata[teacher_id]"),invoice_id:body.get("metadata[invoice_id]")},
       livemode:false,url:"https://checkout.stripe.com/c/pay/"+session};
     sessions.set(session,value);keys.set(idempotencyKey,session);
     res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(value));
     return;
   }
   const match=path.match(/^\/v1\/checkout\/sessions\/(cs_test_ccp[0-9]{8})(\/expire)?$/);
   if(match&&req.method==="GET"&&!match[2]){
     res.writeHead(200,{"Content-Type":"application/json"});
     res.end(JSON.stringify({...sessions.get(match[1]),status:expired.has(match[1])?"expired":"open"}));return;
   }
   if(match&&req.method==="POST"&&match[2]){
     expired.add(match[1]);res.writeHead(200,{"Content-Type":"application/json"});
     res.end(JSON.stringify({...sessions.get(match[1]),status:"expired"}));return;
   }
   res.writeHead(404,{"Content-Type":"application/json"});
   res.end(JSON.stringify({error:{type:"invalid_request_error",message:"Synthetic route not found"}}));
 });
 await new Promise<void>((resolve,reject)=>{
   stripe.once("error",reject);stripe.listen(3997,"127.0.0.1",resolve);
 });
 let configured=false;
 try{
   const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
   const policyResponse=await page.request.get("/api/settings/policy");
   expect(policyResponse.status(),await policyResponse.text()).toBe(200);
   const original=await policyResponse.json();
   expect(original.payment_provider).toBe("manual");
   expect(original.stripe?.secretKey?.configured).toBe(false);

   // Fake CI-only keys have no external value and are routed solely to the
   // fixed local stub. No real processor account, card or external charge.
   const secret="sk_"+"live_"+"chesscoachpal_ci_"+randomUUID().replaceAll("-","");
   const publishable="pk_"+"live_"+"chesscoachpal_ci_"+randomUUID().replaceAll("-","");
   const configure=await page.request.put("/api/settings/policy",{headers,data:{
     paymentProvider:"stripe",stripeSecretKey:secret,stripePublishableKey:publishable,
   }});
   expect(configure.status(),await configure.text()).toBe(200);
   configured=true;
   const safePolicy=await configure.json();
   expect(safePolicy.stripe.secretKey.configured).toBe(true);
   expect(JSON.stringify(safePolicy)).not.toContain(secret);
   const mcpPolicy=await call("ccp_teacher_settings_get",{});
   expect(mcpPolicy.error).toBeUndefined();
   expect(JSON.stringify(mcpPolicy.data)).not.toContain(secret);

   const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
   const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY!,{
     auth:{persistSession:false,autoRefreshToken:false},
   });
   const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
     auth:{persistSession:false,autoRefreshToken:false},
   });
   const login=await client.auth.signInWithPassword(isolatedTeacher);
   expect(login.error).toBeNull();
   const f=await nativeInvoiceFixture(admin,client,{source:"period",amounts:[4800],email:"checkout-"+randomUUID()+"@example.invalid"});
   const invoiceId=f.id,path="/api/billing/invoices/"+invoiceId;
   const read=async(id:string)=>{const r=await page.request.get("/api/billing/invoices/"+id);expect(r.status(),await r.text()).toBe(200);return r.json();};
   const send=await call("ccp_billing_invoice_send_preview",{invoiceId,includeRecipients:true,confirmed:true});
   expect(send.error).toBeUndefined();
   const sent=await page.request.post(path+"/send",{headers,data:{approvalDigest:send.data.approvalDigest,confirmedEmail:true,...reviewedKey()}});
   expect(sent.status(),await sent.text()).toBe(200);
   const snap=await read(invoiceId);
   const approval={expectedHash:snap.previewHash,confirmed:true,confirmedExternal:true};
   const expire=async(id:string,sessionId:string)=>{
     const review=await page.request.get("/api/billing/invoices/"+id+"/checkout");expect(review.status()).toBe(200);
     const current=await review.json();
     expect((await call("ccp_billing_invoice_checkout_review",{invoiceId:id})).data).toEqual(current);
     const body={sessionId,expectedHash:current.previewHash,confirmed:true,confirmedExternal:true};
     const response=await page.request.delete("/api/billing/invoices/"+id+"/checkout",{headers,data:body});
     expect(response.status(),await response.text()).toBe(200);
     expect((await response.json()).state).toBe("expired");
     expect((await call("ccp_billing_invoice_checkout_cancel",{invoiceId:id,...body})).data).toMatchObject({state:"expired",replayed:true});
   };
   const invalidConsent=await call("ccp_billing_invoice_checkout",{
     invoiceId,confirmed:true,
   });
   expect(invalidConsent.error?.code).toBe("VALIDATION_ERROR");
   expect(calls).toHaveLength(0);

   const website=await page.request.post(path+"/checkout",{headers,data:approval});
   expect(website.status(),await website.text()).toBe(200);
   const browserCheckout=await website.json();
   expect(browserCheckout.url).toMatch(/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_test_ccp/);
   expect(browserCheckout.sessionId).toMatch(/^cs_test_ccp[0-9]{8}$/);
   const viaMcp=await call("ccp_billing_invoice_checkout",{
     invoiceId,...approval,
   });
   expect(viaMcp.error).toBeUndefined();
   expect(viaMcp.data).toEqual(browserCheckout);
   expect(calls).toHaveLength(1);
   expect(calls[0].amountCents).toBe(4800);
   expect(calls[0].idempotencyKey).toMatch(/^ccp-checkout-v2-/);
   expect(JSON.stringify(viaMcp.data)).not.toContain(secret);

   // Real provider idempotency coalesces concurrent creates. Independent
   // distinct-session races, rejected expiry and recovery are tested in
   // parity-configured-stripe-race.spec.ts.
   const rival=await nativeInvoiceFixture(admin,client,{source:"period",amounts:[3600]});
   const rivalId=rival.id,rivalApproval={expectedHash:(await read(rivalId)).previewHash,confirmed:true,confirmedExternal:true};
   const [concurrentWeb,concurrentMcp]=await Promise.all([
     page.request.post("/api/billing/invoices/"+rivalId+"/checkout",{headers,data:rivalApproval}),
     call("ccp_billing_invoice_checkout",{invoiceId:rivalId,...rivalApproval}),
   ]);
   expect(concurrentWeb.status(),await concurrentWeb.text()).toBe(200);
   expect(concurrentMcp.error).toBeUndefined();
   const claimed=await concurrentWeb.json();expect(concurrentMcp.data).toEqual(claimed);
   expect(calls).toHaveLength(2);
   const rivalRow=await admin.from("invoice_checkout_attempts").select("checkout_session_id,checkout_url,state").eq("invoice_id",rivalId).single();
   expect(rivalRow.error).toBeNull();expect(rivalRow.data).toEqual({checkout_session_id:claimed.sessionId,checkout_url:claimed.url,state:"open"});
   expect((await call("ccp_billing_invoice_checkout",{invoiceId:rivalId,...rivalApproval})).data).toEqual(claimed);
   expect(calls).toHaveLength(2);
   await expire(rivalId,claimed.sessionId);

   const pdf=await call("ccp_billing_invoice_pdf",{invoiceId,confirmed:true});
   expect(pdf.error).toBeUndefined();
   expect(Buffer.from(pdf.data.base64,"base64").subarray(0,5).toString()).toBe("%PDF-");
   const browserPdf=await page.request.get("/api/billing/invoices/"+invoiceId+"/pdf");
   expect(browserPdf.status(),await browserPdf.text()).toBe(200);
   expect((await browserPdf.body()).subarray(0,5).toString()).toBe("%PDF-");

   // Cash settlement is deliberately blocked until the exact provider
   // attempt has been verified unpaid and expired.
   const payment={expectedHash:snap.previewHash,amountMinor:4800,receivedAt:new Date().toISOString(),
     method:"cash",methodLabel:null,reference:null,note:"Synthetic cash settlement",
     allocations:[{lineId:snap.items[0].lineId,amountMinor:4800}],...reviewedKey()};
   expect((await page.request.post(path+"/mark-paid",{headers,data:payment})).status()).toBe(409);
   expect((await call("ccp_billing_manual_payment_record",{invoiceId,...payment})).error).toBeDefined();
   expect(expired.has(browserCheckout.sessionId)).toBe(false);
   await expire(invoiceId,browserCheckout.sessionId);
   expect(expired.has(browserCheckout.sessionId)).toBe(true);
   const settlement={...payment,expectedHash:(await read(invoiceId)).previewHash,...reviewedKey()};
   const paid=await call("ccp_billing_manual_payment_record",{invoiceId,...settlement});expect(paid.error).toBeUndefined();
   const replay=await page.request.post(path+"/mark-paid",{headers,data:settlement});expect(replay.status(),await replay.text()).toBe(200);
   expect((await replay.json()).replayed).toBe(true);
   expect(await read(invoiceId)).toMatchObject({status:"sent",balance:{outstanding:0,net_allocated:4800,settled:true}});
   const persisted=await admin.from("invoice_checkout_attempts").select("state,received_payment_id").eq("invoice_id",invoiceId).single();
   expect(persisted.error).toBeNull();expect(persisted.data).toEqual({state:"expired",received_payment_id:null});
   const receipts=await admin.from("received_payments").select("id,amount_cents,method").eq("billing_account_id",f.scope.billingAccountId);
   expect(receipts.error).toBeNull();expect(receipts.data).toEqual([{id:paid.data.payment.id,amount_cents:4800,method:"cash"}]);
   const browserLedger=await page.request.get("/api/billing/export");expect(browserLedger.status()).toBe(200);
   const modelLedger=await call("ccp_billing_payments_export",{confirmed:true});expect(modelLedger.error).toBeUndefined();
   expect(modelLedger.data.csv).toBe(await browserLedger.text());expect(modelLedger.data.csv).toContain(paid.data.payment.id);
 }finally{
   if(configured){
     const restored=await page.request.put("/api/settings/policy",{headers,data:{
       paymentProvider:"manual",clearStripeSecretKey:true,
       clearStripePublishableKey:true,clearStripeWebhookSecret:true,
     }});
     expect(restored.status(),await restored.text()).toBe(200);
   }
   await close(stripe);
 }
});
