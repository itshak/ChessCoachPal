import "server-only";
import {createHash} from "node:crypto";
import type Stripe from "stripe";
import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {buildCheckoutSessionParams,createStripeClient} from "@/lib/payments";
import {getPolicy} from "@/lib/server/scheduling";
import {createServiceClient} from "@/lib/supabase/service-client";

export const successorCheckoutInput=z.object({
 expectedHash:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true),confirmedExternal:z.literal(true),
}).strict();
const snapshotSchema=z.object({
 invoiceId:z.string().uuid(),accountId:z.string().uuid(),status:z.enum(["draft","sent","void"]),
 revision:z.number().int().positive().safe(),currency:z.string().regex(/^[A-Z]{3}$/),
 periodStart:z.string(),periodEnd:z.string(),previewHash:z.string(),pendingSources:z.array(z.unknown()),
 balance:z.object({outstanding:z.number().int().min(0).max(1000000000)}),
});
const attemptSchema=z.object({
 id:z.string().uuid(),provider_account:z.string(),checkout_session_id:z.string(),
 checkout_url:z.string(),expected_amount_minor:z.number(),invoice_revision:z.number(),
 currency:z.string(),state:z.enum(["open","expired","completed"]),
});
type Attempt=z.infer<typeof attemptSchema>;
const providerUrl=(url:unknown):url is string=>{
 if(typeof url!=="string")return false;
 try{const p=new URL(url);return p.origin==="https://checkout.stripe.com"&&!p.username&&!p.password&&url.length<=2048;}catch{return false;}
};
function failure(status:number,error:string){return Response.json({error},{status,headers:{"Cache-Control":"no-store"}});}
function sameCheckout(s:Stripe.Checkout.Session,teacher:string,invoice:string,amount:number,currency:string){
 return s.mode==="payment"&&s.metadata?.teacher_id===teacher&&s.metadata?.invoice_id===invoice&&
  s.amount_total===amount&&s.currency?.toUpperCase()===currency;
}
/** External checkout is not a receipt. Only the existing owner-reviewed,
 * posted balance may be offered to Stripe; unposted proposals remain private. */
export async function successorCheckout(db:SupabaseClient,teacherId:string,invoiceId:string,origin:string,input:unknown):Promise<Response>{
 const approval=successorCheckoutInput.safeParse(input);
 if(!approval.success)return failure(400,"Review the exact invoice before confirming external checkout");
 const {data,error}=await db.rpc("ccp_coaching_preview_invoice",{p_invoice:invoiceId});
 if(error)return failure(error.code==="42501"?404:503,"Invoice unavailable");
 const parsed=snapshotSchema.safeParse(data);
 if(!parsed.success||parsed.data.invoiceId!==invoiceId)return failure(503,"Invoice unavailable");
 const snap=parsed.data,amount=snap.balance.outstanding;
 if(snap.previewHash!==approval.data.expectedHash)return failure(409,"Invoice changed; review again");
 if(snap.status==="void"||snap.pendingSources.length||!amount)return failure(409,"Checkout requires a posted outstanding balance and no pending proposals");
 const policy=await getPolicy(db,teacherId);
 if(policy.payment_provider!=="stripe"||!policy.stripe_secret_key)return failure(400,"Stripe is not configured for this studio");
 const payer=await db.from("billing_accounts").select("display_name").eq("teacher_id",teacherId).eq("id",snap.accountId).single();
 if(payer.error||!payer.data)return failure(409,"Billing account unavailable");
 try{
  const stripe=createStripeClient(policy.stripe_secret_key);
  const account=(await stripe.accounts.retrieveCurrent()).id;
  if(!account.startsWith("acct_"))return failure(502,"Checkout provider unavailable");
  const service=createServiceClient();
  const list=await db.from("invoice_checkout_attempts").select("id,provider_account,checkout_session_id,checkout_url,expected_amount_minor,invoice_revision,currency,state").eq("teacher_id",teacherId).eq("invoice_id",invoiceId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1);
  if(list.error)return failure(503,"Checkout reconciliation required");
  const latest=list.data?.length?attemptSchema.parse(list.data[0]):null;
  if(latest?.state==="open"){
   if(latest.provider_account!==account)return failure(409,"Checkout provider account changed; reconcile before retrying");
   const s=await stripe.checkout.sessions.retrieve(latest.checkout_session_id);
   if(!sameCheckout(s,teacherId,invoiceId,latest.expected_amount_minor,latest.currency))return failure(409,"Checkout reconciliation required");
   if(s.status==="expired"&&s.payment_status==="unpaid"){
    const expired=await service.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:teacherId,p_provider_account:account,p_checkout_session:s.id});
    return failure(expired.error?503:409,"Checkout expired; refresh and review again");
   }
   if(s.status!=="open"||s.payment_status!=="unpaid"||latest.expected_amount_minor!==amount||latest.invoice_revision!==snap.revision||s.url!==latest.checkout_url||!providerUrl(s.url))return failure(409,"Checkout reconciliation required");
   return Response.json({url:s.url,sessionId:s.id},{headers:{"Cache-Control":"no-store"}});
  }
  const params=buildCheckoutSessionParams({invoiceId,teacherId,amountCents:amount,currency:snap.currency,
   familyName:payer.data.display_name,businessName:policy.business_name,periodLabel:snap.periodStart+" – "+snap.periodEnd,
   successUrl:origin+"/?payment=completed",cancelUrl:origin+"/?payment=cancelled"});
  const key="ccp-checkout-v2-"+createHash("sha256").update(JSON.stringify([account,snap.previewHash,latest?.id??null,params])).digest("hex");
  const s=await stripe.checkout.sessions.create(params,{idempotencyKey:key});
  if(s.status!=="open"||s.payment_status!=="unpaid"||!providerUrl(s.url)||!sameCheckout(s,teacherId,invoiceId,amount,snap.currency))return failure(502,"Checkout provider returned inconsistent evidence");
  const claim=await service.rpc("ccp_coaching_claim_verified_checkout",{
   p_teacher:teacherId,p_invoice:invoiceId,p_expected_revision:snap.revision,p_expected_amount:amount,
   p_provider_account:account,p_checkout_session:s.id,p_checkout_url:s.url,
  });
  if(!claim.error&&claim.data?.checkout?.checkout_session_id===s.id&&claim.data.checkout.state==="open")
   return Response.json({url:s.url,sessionId:s.id},{headers:{"Cache-Control":"no-store"}});
  // A lost response is not proof of a failed claim. Never expire a session
  // that a concurrent request may already have published.
  const current=await db.from("invoice_checkout_attempts").select("checkout_session_id,checkout_url,state").eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("checkout_session_id",s.id).maybeSingle();
  if(!current.error&&current.data?.state==="open"&&current.data.checkout_url===s.url)
   return Response.json({url:s.url,sessionId:s.id},{headers:{"Cache-Control":"no-store"}});
  // Unclaimed provider links are never disclosed. Leave reconciliation
  // fail-closed rather than risking expiring another in-flight claim.
  return failure(503,"Checkout claim requires reconciliation; no new link was published");
 }catch{return failure(502,"Checkout provider unavailable; reconcile before retrying");}
}

export const checkoutExpiryInput=successorCheckoutInput.extend({
 sessionId:z.string().regex(/^cs_[A-Za-z0-9_]+$/).max(240),
}).strict();

async function ownedCheckoutSnapshot(db:SupabaseClient,invoiceId:string){
 const {data,error}=await db.rpc("ccp_coaching_preview_invoice",{p_invoice:invoiceId});
 const snap=snapshotSchema.safeParse(data);
 return {error,snapshot:snap.success&&snap.data.invoiceId===invoiceId?snap.data:null};
}

/** An owner-scoped read only: no external network and no link/capability
 * returned. The exact reviewed document hash and provider session identify
 * the one attempt that may be explicitly expired. */
export async function successorCheckoutReview(db:SupabaseClient,teacherId:string,invoiceId:string):Promise<Response>{
 const {snapshot,error}=await ownedCheckoutSnapshot(db,invoiceId);
 if(!snapshot)return failure(error?.code==="42501"?404:503,"Invoice unavailable");
 const read=await db.from("invoice_checkout_attempts").select("id,checkout_session_id,expected_amount_minor,currency,invoice_revision,state")
  .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("state","open").maybeSingle();
 if(read.error)return failure(503,"Checkout reconciliation required");
 const a=read.data;
 return Response.json({invoiceId,previewHash:snapshot.previewHash,checkout:a?{sessionId:a.checkout_session_id,amountMinor:a.expected_amount_minor,currency:a.currency,invoiceRevision:a.invoice_revision,state:a.state}:null},{headers:{"Cache-Control":"no-store"}});
}

/** Explicit external expiry of a previously reviewed attempt. The database
 * continues to fence allocations until Stripe reports expiry. Never expire
 * a new replacement session, charge a card, or infer a cash reversal. */
export async function successorCheckoutExpire(db:SupabaseClient,teacherId:string,invoiceId:string,input:unknown):Promise<Response>{
 const approved=checkoutExpiryInput.safeParse(input);
 if(!approved.success)return failure(400,"Review the exact checkout before confirming expiry");
 const {snapshot,error}=await ownedCheckoutSnapshot(db,invoiceId);
 if(!snapshot)return failure(error?.code==="42501"?404:503,"Invoice unavailable");
 if(snapshot.previewHash!==approved.data.expectedHash)return failure(409,"Invoice changed; review again");
 const read=await db.from("invoice_checkout_attempts").select("id,provider_account,checkout_session_id,checkout_url,expected_amount_minor,invoice_revision,currency,state")
  .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("checkout_session_id",approved.data.sessionId).maybeSingle();
 if(read.error)return failure(503,"Checkout reconciliation required");
 const parsed=attemptSchema.safeParse(read.data);
 if(!parsed.success)return failure(404,"Checkout unavailable");
 const a=parsed.data;
 if(a.state==="expired")return Response.json({sessionId:a.checkout_session_id,state:"expired",replayed:true},{headers:{"Cache-Control":"no-store"}});
 if(a.state!=="open"||a.invoice_revision!==snapshot.revision||a.expected_amount_minor!==snapshot.balance.outstanding||a.currency!==snapshot.currency)return failure(409,"Checkout changed; reconcile before expiry");
 const policy=await getPolicy(db,teacherId);
 if(!policy.stripe_secret_key)return failure(409,"Configure the original Stripe account before expiry");
 try{
  const stripe=createStripeClient(policy.stripe_secret_key);
  const account=(await stripe.accounts.retrieveCurrent()).id;
  if(account!==a.provider_account)return failure(409,"Original checkout provider account required");
  let observed=await stripe.checkout.sessions.retrieve(a.checkout_session_id);
  const matches=(x:Stripe.Checkout.Session)=>x.id===a.checkout_session_id&&sameCheckout(x,teacherId,invoiceId,a.expected_amount_minor,a.currency)&&x.payment_status==="unpaid";
  if(!matches(observed))return failure(409,"Checkout evidence changed; reconcile before expiry");
  if(observed.status==="open"){
   try{await stripe.checkout.sessions.expire(a.checkout_session_id);}
   catch{/* A lost reply or concurrent expiry is resolved only by a verified read. */}
   observed=await stripe.checkout.sessions.retrieve(a.checkout_session_id);
  }
  if(!matches(observed)||observed.status!=="expired")return failure(409,"Provider has not confirmed an unpaid expired checkout");
  const resolved=await createServiceClient().rpc("ccp_coaching_expire_verified_checkout",{
   p_teacher:teacherId,p_provider_account:account,p_checkout_session:a.checkout_session_id,
  });
  if(resolved.error||resolved.data?.checkout?.state!=="expired"||resolved.data?.checkout?.checkout_session_id!==a.checkout_session_id)
   return failure(503,"Provider expired checkout; native reconciliation required");
  return Response.json({sessionId:a.checkout_session_id,state:"expired",replayed:false},{headers:{"Cache-Control":"no-store"}});
 }catch{return failure(502,"Unable to verify checkout expiry; review again");}
}

export function verifiedCheckoutReceipt(s:Stripe.Checkout.Session,intent:Stripe.PaymentIntent,attempt:Pick<Attempt,"checkout_session_id"|"expected_amount_minor"|"currency">,teacher:string,invoice:string){
 if(s.id!==attempt.checkout_session_id||s.status!=="complete"||s.payment_status!=="paid"||
  !sameCheckout(s,teacher,invoice,attempt.expected_amount_minor,attempt.currency)||
  (typeof s.payment_intent==="string"?s.payment_intent:s.payment_intent?.id)!==intent.id||
  intent.status!=="succeeded"||intent.amount_received!==attempt.expected_amount_minor||
  intent.currency.toUpperCase()!==attempt.currency||intent.livemode!==s.livemode)
  throw new Error("Provider receipt evidence mismatch");
 return {paymentIntent:intent.id,amountMinor:attempt.expected_amount_minor,currency:attempt.currency};
}
