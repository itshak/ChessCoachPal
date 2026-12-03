import {NextRequest,NextResponse} from "next/server";
import {createServiceClient} from "@/lib/supabase/server";
import {getPolicy} from "@/lib/server/scheduling";
import {constructWebhookEvent,createStripeClient} from "@/lib/payments";
import {verifiedCheckoutReceipt} from "@/lib/server/successor-stripe";
import type Stripe from "stripe";
import {reviewRefundEvent,storeProviderNotice} from "@/lib/server/provider-payment-notices";

/** A signed event is a notification, not proof of cash. Re-read the exact
 * claimed provider session and succeeded intent before posting one receipt. */
export async function POST(req:NextRequest,{params}:{params:Promise<{teacherId:string}>}){
 const {teacherId}=await params;
 const db=createServiceClient(),policy=await getPolicy(db,teacherId);
 if(!policy.stripe_secret_key||!policy.stripe_webhook_secret)return NextResponse.json({error:"Webhook unavailable"},{status:400});
 const signature=req.headers.get("stripe-signature");
 if(!signature)return NextResponse.json({error:"Missing signature"},{status:400});
 let event:Stripe.Event;
 try{event=constructWebhookEvent(await req.text(),signature,policy.stripe_webhook_secret,policy.stripe_secret_key);}
 catch{return NextResponse.json({error:"Invalid signature"},{status:400});}
 const retry=()=>NextResponse.json({error:"Provider reconciliation required"},{status:503});
 if(event.type==="refund.created"||event.type==="refund.updated"){
  try{
   const stripe=createStripeClient(policy.stripe_secret_key),account=(await stripe.accounts.retrieveCurrent()).id;
   if(!account.startsWith("acct_")||(event.account&&event.account!==account))return retry();
   return NextResponse.json({received:true,...await reviewRefundEvent(db,stripe,teacherId,account,event.data.object.id,event.livemode,policy.notify_in_app)});
  }catch{return retry();}
 }
 if(event.type!=="checkout.session.completed"&&event.type!=="checkout.session.async_payment_succeeded"&&event.type!=="checkout.session.expired")
  return NextResponse.json({received:true,ignored:true});
 const announced=event.data.object;
 const invoiceId=announced.metadata?.invoice_id;
 if(!invoiceId||announced.metadata?.teacher_id!==teacherId)return NextResponse.json({received:true,ignored:true});
 try{
  const stripe=createStripeClient(policy.stripe_secret_key);
  const account=(await stripe.accounts.retrieveCurrent()).id;
  if(!account.startsWith("acct_")||(event.account&&event.account!==account))return retry();
  const attempt=await db.from("invoice_checkout_attempts").select("checkout_session_id,expected_amount_minor,currency,state")
   .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("provider_account",account)
   .eq("checkout_session_id",announced.id).maybeSingle();
  if(attempt.error||!attempt.data)return retry();
  const session=await stripe.checkout.sessions.retrieve(announced.id);
  if(session.id!==announced.id||session.livemode!==event.livemode||session.mode!=="payment"||
   session.metadata?.teacher_id!==teacherId||session.metadata?.invoice_id!==invoiceId||
   session.amount_total!==attempt.data.expected_amount_minor||session.currency?.toUpperCase()!==attempt.data.currency)return retry();
  if(event.type==="checkout.session.expired"){
   if(session.status!=="expired"||session.payment_status!=="unpaid")return retry();
   const result=await db.rpc("ccp_coaching_expire_verified_checkout",{p_teacher:teacherId,p_provider_account:account,p_checkout_session:session.id});
   return result.error?retry():NextResponse.json({received:true});
  }
  if(session.status!=="complete")return retry();
  if(session.payment_status!=="paid")return NextResponse.json({received:true,pending:true});
  const intentId=typeof session.payment_intent==="string"?session.payment_intent:session.payment_intent?.id;
  if(!intentId)return retry();
  const intent=await stripe.paymentIntents.retrieve(intentId);
  const receipt=verifiedCheckoutReceipt(session,intent,attempt.data,teacherId,invoiceId);
  const result=await db.rpc("ccp_coaching_complete_verified_checkout",{
   p_teacher:teacherId,p_invoice:invoiceId,p_provider_account:account,p_checkout_session:session.id,
   p_payment_intent:receipt.paymentIntent,p_amount_minor:receipt.amountMinor,p_currency:receipt.currency,
   p_received_at:new Date(event.created*1000).toISOString(),
  });
  if(result.error||typeof result.data?.paymentId!=="string")return retry();
  await storeProviderNotice(db,{teacherId,kind:"invoice_paid",identity:account+":"+receipt.paymentIntent,
   amountMinor:receipt.amountMinor,currency:receipt.currency,href:"/billing/"+invoiceId},policy.notify_in_app);
  return NextResponse.json({received:true});
 }catch{return retry();}
}
