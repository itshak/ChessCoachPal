import "server-only";
import {z} from "zod";
import type Stripe from "stripe";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createStripeClient} from "@/lib/payments";
import {getPolicy} from "@/lib/server/scheduling";
import {createServiceClient} from "@/lib/supabase/service-client";
import {SuccessorCommandError} from "./coaching-successor-service";
export const providerRefundPreviewSchema=z.object({paymentId:z.uuid(),refundId:z.string().regex(/^re_[A-Za-z0-9_]+$/).max(240)}).strict();
const positive=z.number().int().min(1).max(1000000000);
export const providerRefundListSchema=z.object({paymentId:z.uuid(),after:z.string().regex(/^re_[A-Za-z0-9_]+$/).max(240).nullable(),limit:z.number().int().min(1).max(100)}).strict();
export const providerRefundCommitSchema=providerRefundPreviewSchema.extend({
 amountMinor:positive,currency:z.string().regex(/^[A-Z]{3}$/),
 package:z.object({packageId:z.uuid(),allocationId:z.uuid(),quantity:positive,expectedBalance:z.number().int().min(0).max(1000000000)}).strict().nullable(),
 reason:z.string().trim().min(8).max(1000),idempotencyKey:z.uuid(),confirmed:z.literal(true)
}).strict();
const fail=(code:string,status:number,message:string)=>new SuccessorCommandError(code,status,message);
export type ProviderReceipt={id:string;provider:string;provider_account:string;external_reference:string;currency:string;amount_cents:number;provenance:string};
export function verifiedRefundEvidence(refund:Stripe.Refund,intent:Stripe.PaymentIntent,receipt:ProviderReceipt,account:string,refundId:string){
 const related=typeof refund.payment_intent==="string"?refund.payment_intent:refund.payment_intent?.id;
 if(receipt.provenance!=="provider_verified"||receipt.provider!=="stripe"||receipt.provider_account!==account||
 refund.id!==refundId||refund.status!=="succeeded"||related!==receipt.external_reference||intent.id!==related||
 intent.status!=="succeeded"||intent.amount_received!==receipt.amount_cents||refund.currency.toUpperCase()!==receipt.currency||
 intent.currency.toUpperCase()!==receipt.currency||!Number.isSafeInteger(refund.amount)||refund.amount<1||refund.amount>receipt.amount_cents||
 !Number.isSafeInteger(refund.created)||refund.created<1)throw fail("PROVIDER_EVIDENCE_MISMATCH",409,"Refund does not match the verified receipt.");
 return {refundId:refund.id,paymentId:receipt.id,amountMinor:refund.amount,currency:receipt.currency,refundedAt:new Date(refund.created*1000).toISOString()};
}
async function receiptContext(db:SupabaseClient,teacherId:string,paymentId:string){
 const {data,error}=await db.from("received_payments").select("id,provider,provider_account,external_reference,currency,amount_cents,provenance")
  .eq("teacher_id",teacherId).eq("id",paymentId).maybeSingle();
 if(error)throw fail("DATABASE_ERROR",503,"Receipt unavailable.");
 if(!data||data.provenance!=="provider_verified"||data.provider!=="stripe")throw fail("NOT_FOUND",404,"Verified Stripe receipt unavailable.");
 const policy=await getPolicy(db,teacherId);
 if(!policy.stripe_secret_key)throw fail("PROVIDER_UNAVAILABLE",409,"Configure the original Stripe account before reconciliation.");
 const receipt=data as ProviderReceipt;
 try{
  const stripe=createStripeClient(policy.stripe_secret_key);
  const account=(await stripe.accounts.retrieveCurrent()).id;
  if(account!==receipt.provider_account)throw fail("PROVIDER_EVIDENCE_MISMATCH",409,"Original provider account required.");
  const intent=await stripe.paymentIntents.retrieve(receipt.external_reference);
  if(intent.id!==receipt.external_reference||intent.status!=="succeeded"||intent.amount_received!==receipt.amount_cents||intent.currency.toUpperCase()!==receipt.currency)throw fail("PROVIDER_EVIDENCE_MISMATCH",409,"Original provider receipt differs.");
  return {receipt,account,stripe,intent};
 }catch(e){if(e instanceof SuccessorCommandError)throw e;throw fail("PROVIDER_UNAVAILABLE",502,"Unable to verify refund with the provider.");}
}
async function fetchVerified(db:SupabaseClient,teacherId:string,input:z.infer<typeof providerRefundPreviewSchema>){
 const {receipt,account,stripe,intent}=await receiptContext(db,teacherId,input.paymentId);
 try{
  const refund=await stripe.refunds.retrieve(input.refundId);
  return {receipt,account,evidence:verifiedRefundEvidence(refund,intent,receipt,account,input.refundId)};
 }catch(e){if(e instanceof SuccessorCommandError)throw e;throw fail("PROVIDER_UNAVAILABLE",502,"Unable to verify refund with the provider.");}
}
/** Live, read-only discovery for one exact owned receipt. Native reversals
 * determine whether a succeeded provider refund was reconciled. This is not
 * a second ledger and never automatically selects package units. */
export async function providerRefundList(db:SupabaseClient,teacherId:string,input:unknown){
 const parsed=providerRefundListSchema.safeParse(input);
 if(!parsed.success)throw fail("INVALID_INPUT",400,"Choose one verified receipt and a valid page.");
 const {paymentId,after,limit}=parsed.data;
 const {receipt,account,stripe,intent}=await receiptContext(db,teacherId,paymentId);
 try{
  const page=await stripe.refunds.list({payment_intent:intent.id,limit,...(after?{starting_after:after}:{})});
  if(page.data.length>limit||(page.has_more&&!page.data.length))throw Error("Incomplete refund page");
  const evidence=page.data.filter(r=>r.status==="succeeded").map(r=>verifiedRefundEvidence(r,intent,receipt,account,r.id));
  const seen=new Set(evidence.map(x=>x.refundId));
  if(seen.size!==evidence.length)throw Error("Duplicate refund evidence");
  let resolved=new Set<string>();
  if(evidence.length){
   const rows=await db.from("financial_reversals").select("provider_refund_id")
    .eq("teacher_id",teacherId).eq("received_payment_id",paymentId).eq("provider_refund_account",account)
    .in("provider_refund_id",[...seen]);
   if(rows.error||!Array.isArray(rows.data))throw Error("Unable to verify native refund history");
   resolved=new Set(rows.data.map(r=>r.provider_refund_id));
  }
  return {paymentId,items:evidence.map(e=>({...e,reconciled:resolved.has(e.refundId)})),
   nextAfter:page.has_more?page.data.at(-1)!.id:null,providerPageCount:page.data.length};
 }catch(e){if(e instanceof SuccessorCommandError)throw e;throw fail("PROVIDER_UNAVAILABLE",502,"Refund list could not be verified.");}
}
export async function providerRefundPreview(db:SupabaseClient,teacherId:string,input:unknown){
 const v=providerRefundPreviewSchema.safeParse(input);if(!v.success)throw fail("INVALID_INPUT",400,"Review the exact receipt and refund ID.");
 const {evidence}=await fetchVerified(db,teacherId,v.data);
 return evidence;
}
export async function providerRefundCommit(db:SupabaseClient,teacherId:string,input:unknown){
 const v=providerRefundCommitSchema.safeParse(input);if(!v.success)throw fail("INVALID_INPUT",400,"Confirm exact verified refund evidence.");
 const {receipt,account,evidence}=await fetchVerified(db,teacherId,{paymentId:v.data.paymentId,refundId:v.data.refundId});
 if(evidence.amountMinor!==v.data.amountMinor||evidence.currency!==v.data.currency)throw fail("STALE_REFUND_REVIEW",409,"Refund evidence changed; review again.");
 const pkg=v.data.package;
 const {data,error}=await createServiceClient().rpc("ccp_coaching_reconcile_verified_refund",{
  p_teacher:teacherId,p_payment:receipt.id,p_provider_account:account,p_intent:receipt.external_reference,
  p_refund:evidence.refundId,p_amount:evidence.amountMinor,p_currency:evidence.currency,p_refunded_at:evidence.refundedAt,
  p_package:pkg?.packageId??null,p_allocation:pkg?.allocationId??null,p_quantity:pkg?.quantity??null,p_expected_balance:pkg?.expectedBalance??null,
  p_reason:v.data.reason,p_request:v.data.idempotencyKey
 });
 if(error)throw fail(error.code??"DATABASE_ERROR",error.code==="42501"?403:error.code?.startsWith("23")?409:503,"Unable to reconcile this refund. Review allocation and package balances.");
 if(!data)throw fail("DATABASE_ERROR",503,"Refund result unavailable.");
 return data;
}
