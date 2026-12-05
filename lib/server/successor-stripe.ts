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
 currency:z.string(),state:z.enum(["open","expired","completed","rejected","rejected_expired"]),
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
const attemptFields="id,provider_account,checkout_session_id,checkout_url,expected_amount_minor,invoice_revision,currency,state";

/** Only a positively identified, durably recorded attempt may be expired.
 * Read the exact provider state again even when expiry returned success. */
async function verifyUnpaidExpiry(stripe:Stripe,attempt:Attempt,teacherId:string,invoiceId:string){
 const matches=(s:Stripe.Checkout.Session)=>s.id===attempt.checkout_session_id&&
  sameCheckout(s,teacherId,invoiceId,attempt.expected_amount_minor,attempt.currency)&&s.payment_status==="unpaid";
 let observed=await stripe.checkout.sessions.retrieve(attempt.checkout_session_id);
 if(!matches(observed))return false;
 if(observed.status==="open"){
  try{await stripe.checkout.sessions.expire(attempt.checkout_session_id);}
  catch{/* Concurrent expiry or a lost reply needs a verified read. */}
  observed=await stripe.checkout.sessions.retrieve(attempt.checkout_session_id);
 }
 return matches(observed)&&observed.status==="expired";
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
  const query=()=>db.from("invoice_checkout_attempts").select(attemptFields).eq("teacher_id",teacherId).eq("invoice_id",invoiceId);
  const [list,open,pending]=await Promise.all([
   query().order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1),
   query().eq("state","open").maybeSingle(),query().eq("state","rejected").limit(1),
  ]);
  if(list.error||open.error||pending.error)return failure(503,"Checkout reconciliation required");
  const latest=list.data?.length?attemptSchema.parse(list.data[0]):null;
  if(open.data){
   const active=attemptSchema.parse(open.data);
   if(active.provider_account!==account)return failure(409,"Checkout provider account changed; reconcile before retrying");
   const s=await stripe.checkout.sessions.retrieve(active.checkout_session_id);
   if(s.id!==active.checkout_session_id||!sameCheckout(s,teacherId,invoiceId,active.expected_amount_minor,active.currency))return failure(409,"Checkout reconciliation required");
   if(s.status==="expired"&&s.payment_status==="unpaid"){
    const expired=await service.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:teacherId,p_provider_account:account,p_checkout_session:s.id});
    return failure(expired.error?503:409,"Checkout expired; refresh and review again");
   }
   if(s.status!=="open"||s.payment_status!=="unpaid"||active.expected_amount_minor!==amount||active.invoice_revision!==snap.revision||s.url!==active.checkout_url||!providerUrl(s.url))return failure(409,"Checkout reconciliation required");
   return Response.json({url:s.url,sessionId:s.id},{headers:{"Cache-Control":"no-store"}});
  }
  if(pending.data?.length)return failure(409,"Reconcile rejected checkout attempts before creating another link");
  const params=buildCheckoutSessionParams({invoiceId,teacherId,amountCents:amount,currency:snap.currency,
   familyName:payer.data.display_name,businessName:policy.business_name,periodLabel:snap.periodStart+" – "+snap.periodEnd,
   successUrl:origin+"/?payment=completed",cancelUrl:origin+"/?payment=cancelled"});
  const key="ccp-checkout-v2-"+createHash("sha256").update(JSON.stringify([account,snap.previewHash,latest?.id??null,params])).digest("hex");
  const s=await stripe.checkout.sessions.create(params,{idempotencyKey:key});
  if(s.status!=="open"||s.payment_status!=="unpaid"||!providerUrl(s.url)||!sameCheckout(s,teacherId,invoiceId,amount,snap.currency))return failure(502,"Checkout provider returned inconsistent evidence");
  const claimInput={
   p_teacher:teacherId,p_invoice:invoiceId,p_expected_revision:snap.revision,p_expected_amount:amount,
   p_provider_account:account,p_checkout_session:s.id,p_checkout_url:s.url,p_previous_checkout:latest?.id??null,
  };
  // A lost response is not proof of rejection. Use only an exact durable
  // readback (or the same idempotent claim) to decide whether expiry is safe.
  try{await service.rpc("ccp_coaching_claim_verified_checkout",claimInput);}
  catch{/* The transaction may have committed despite the lost response. */}
  const current=await query().eq("provider_account",account).eq("checkout_session_id",s.id).maybeSingle();
  const checked=attemptSchema.safeParse(current.data);
  if(current.error||!checked.success)return failure(503,"Checkout claim requires reconciliation; no new link was published");
  const recorded=checked.data;
  if(recorded.checkout_session_id!==s.id||recorded.checkout_url!==s.url||recorded.provider_account!==account||
   recorded.expected_amount_minor!==amount||recorded.invoice_revision!==snap.revision||recorded.currency!==snap.currency)
   return failure(503,"Checkout claim requires reconciliation; no new link was published");
  if(recorded.state==="open")return Response.json({url:s.url,sessionId:s.id},{headers:{"Cache-Control":"no-store"}});
  if(recorded.state==="rejected_expired")return failure(409,"Competing checkout was rejected and expired; review the current checkout");
  if(recorded.state==="rejected"){
   try{
    if(!await verifyUnpaidExpiry(stripe,recorded,teacherId,invoiceId))return failure(503,"Rejected checkout requires provider reconciliation");
    const resolved=await service.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:teacherId,p_provider_account:account,p_checkout_session:s.id});
    if(resolved.error||resolved.data?.checkout?.state!=="rejected_expired"||resolved.data?.checkout?.checkout_session_id!==s.id)
     return failure(503,"Rejected checkout expiry requires native reconciliation");
    return failure(409,"Competing checkout was rejected and expired; review the current checkout");
   }catch{return failure(503,"Rejected checkout requires provider reconciliation");}
  }
  return failure(409,"Checkout already resolved; review again");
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
 const rejected=await db.from("invoice_checkout_attempts").select("checkout_session_id,expected_amount_minor,currency,invoice_revision,state")
  .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("state","rejected").order("created_at").order("id").limit(20);
 if(rejected.error)return failure(503,"Checkout reconciliation required");
 const project=(a:{checkout_session_id:string;expected_amount_minor:number;currency:string;invoice_revision:number;state:string})=>
  ({sessionId:a.checkout_session_id,amountMinor:a.expected_amount_minor,currency:a.currency,invoiceRevision:a.invoice_revision,state:a.state});
 return Response.json({invoiceId,previewHash:snapshot.previewHash,checkout:read.data?project(read.data):null,reconciliation:(rejected.data??[]).map(project)},{headers:{"Cache-Control":"no-store"}});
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
 if(a.state==="expired"||a.state==="rejected_expired")return Response.json({sessionId:a.checkout_session_id,state:a.state,replayed:true},{headers:{"Cache-Control":"no-store"}});
 if(a.state!=="rejected"&&(a.state!=="open"||a.invoice_revision!==snapshot.revision||a.expected_amount_minor!==snapshot.balance.outstanding||a.currency!==snapshot.currency))return failure(409,"Checkout changed; reconcile before expiry");
 const policy=await getPolicy(db,teacherId);
 if(!policy.stripe_secret_key)return failure(409,"Configure the original Stripe account before expiry");
 try{
  const stripe=createStripeClient(policy.stripe_secret_key);
  const account=(await stripe.accounts.retrieveCurrent()).id;
  if(account!==a.provider_account)return failure(409,"Original checkout provider account required");
  if(!await verifyUnpaidExpiry(stripe,a,teacherId,invoiceId))return failure(409,"Provider has not confirmed an unpaid expired checkout");
  const expectedState=a.state==="rejected"?"rejected_expired":"expired";
  const resolved=await createServiceClient().rpc("ccp_coaching_expire_verified_checkout",{
   p_teacher:teacherId,p_provider_account:account,p_checkout_session:a.checkout_session_id,
  });
  if(resolved.error||resolved.data?.checkout?.state!==expectedState||resolved.data?.checkout?.checkout_session_id!==a.checkout_session_id)
   return failure(503,"Provider expired checkout; native reconciliation required");
  return Response.json({sessionId:a.checkout_session_id,state:expectedState,replayed:false},{headers:{"Cache-Control":"no-store"}});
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
