import "server-only";
import {createHash} from "node:crypto";
import type Stripe from "stripe";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatMoney} from "@/lib/billing";
import {isAppLocale} from "@/i18n/locales";
import {verifiedRefundEvidence,type ProviderReceipt} from "./successor-provider-refund";
type NoticeKind="provider_refund_review"|"invoice_paid";
type Notice={teacherId:string;kind:NoticeKind;identity:string;amountMinor:number;currency:string;href:string};
function stableNoticeId(teacher:string,kind:NoticeKind,identity:string){
 const h=createHash("sha256").update(JSON.stringify(["ccp-provider-notice-v1",teacher,kind,identity])).digest("hex");
 return h.slice(0,8)+"-"+h.slice(8,12)+"-5"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}
/** Persist at most one in-app notice, including after a lost webhook response.
 * This is advisory UI state, not proof of a receipt or refund. */
export async function storeProviderNotice(db:SupabaseClient,input:Notice,enabled:boolean){
 if(!enabled)return;
 const {data,error}=await db.from("teachers").select("preferred_locale").eq("id",input.teacherId).single();
 if(error||!data)throw Error("Notice owner unavailable");
 const locale=isAppLocale(data.preferred_locale)?data.preferred_locale:"en";
 const amount=formatMoney(input.amountMinor,input.currency,locale);
 const copy={
  en:{refund:"Stripe refund requires review",refundBody:"Verified refund: "+amount+". Review the original receipt and allocation or prepaid entitlement before recording it.",paid:"Payment received: "+amount,paidBody:"Verified Stripe receipt recorded in the native ledger."},
  he:{refund:"החזר Stripe דורש בדיקה",refundBody:"החזר מאומת: "+amount+". בדקו את התקבול המקורי ואת ההקצאה או זכאות החבילה לפני הרישום.",paid:"התקבל תשלום: "+amount,paidBody:"תקבול Stripe מאומת נרשם ביומן הכספי."},
  ru:{refund:"Возврат Stripe требует проверки",refundBody:"Подтверждённый возврат: "+amount+". Проверьте исходное поступление и распределение или единицы пакета перед записью.",paid:"Получен платёж: "+amount,paidBody:"Подтверждённое поступление Stripe записано в финансовый реестр."},
 }[locale];
 const {error:writeError}=await db.from("notifications").upsert({
  id:stableNoticeId(input.teacherId,input.kind,input.identity),teacher_id:input.teacherId,type:input.kind,
  title:input.kind==="provider_refund_review"?copy.refund:copy.paid,
  body:input.kind==="provider_refund_review"?copy.refundBody:copy.paidBody,href:input.href,
 },{onConflict:"id",ignoreDuplicates:true});
 if(writeError)throw Error("Provider notice unavailable");
}
/** Called only after verifying the Stripe webhook signature. Re-read live
 * provider facts and bind them to an owned, already verified native receipt.
 * An unrelated payment on the teacher's Stripe account is ignored. */
export async function reviewRefundEvent(db:SupabaseClient,stripe:Stripe,teacherId:string,account:string,refundId:string,eventLive:boolean,notify:boolean){
 const refund=await stripe.refunds.retrieve(refundId);
 if(refund.id!==refundId)throw Error("Refund identity changed");
 if(refund.status!=="succeeded")return {pending:true};
 const intentId=typeof refund.payment_intent==="string"?refund.payment_intent:refund.payment_intent?.id;
 if(!intentId)return {ignored:true};
 const intent=await stripe.paymentIntents.retrieve(intentId);
 if(intent.id!==intentId||intent.livemode!==eventLive)throw Error("Refund mode mismatch");
 const {data,error}=await db.from("received_payments")
  .select("id,provider,provider_account,external_reference,currency,amount_cents,provenance")
  .eq("teacher_id",teacherId).eq("provider","stripe").eq("provider_account",account)
  .eq("external_reference",intent.id).eq("provenance","provider_verified").maybeSingle();
 if(error)throw Error("Receipt lookup unavailable");
 if(!data){
  // Stripe events are not ordered. Retry an owned checkout's refund until
  // its receipt arrives; never attach a third-party charge by guessing.
  if(intent.metadata?.teacher_id===teacherId&&intent.metadata?.invoice_id){
   const claim=await db.from("invoice_checkout_attempts").select("id").eq("teacher_id",teacherId)
    .eq("invoice_id",intent.metadata.invoice_id).eq("provider_account",account).limit(1);
   if(claim.error||claim.data?.length)throw Error("Checkout receipt not yet reconciled");
  }
  return {ignored:true};
 }
 const evidence=verifiedRefundEvidence(refund,intent,data as ProviderReceipt,account,refundId);
 const prior=await db.from("financial_reversals").select("id").eq("teacher_id",teacherId)
  .eq("received_payment_id",evidence.paymentId).eq("provider_refund_account",account)
  .eq("provider_refund_id",refundId).maybeSingle();
 if(prior.error)throw Error("Refund reconciliation unavailable");
 if(prior.data)return {reconciled:true};
 await storeProviderNotice(db,{teacherId,kind:"provider_refund_review",identity:account+":"+refundId,
  amountMinor:evidence.amountMinor,currency:evidence.currency,
  href:"/billing?"+new URLSearchParams({reviewReceipt:evidence.paymentId,reviewRefund:refundId}).toString()+"#ledger"},notify);
 return {reviewRequired:true};
}
