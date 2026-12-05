import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import type Stripe from "stripe";

vi.mock("@/lib/server/scheduling",()=>({
 getPolicy:async()=>({payment_provider:"stripe",stripe_secret_key:"synthetic-secret",business_name:"Chess Studio"}),
}));
vi.mock("@/lib/payments",()=>({
 createStripeClient:()=>({accounts:{retrieveCurrent:async()=>{throw new Error("Provider internal synthetic-secret");}}}),
}));
import {teacherBillingCheckout} from "@/lib/server/teacher-billing-operations";
import {verifiedCheckoutReceipt} from "@/lib/server/successor-stripe";
const invoice="00000000-0000-4000-8000-000000000001";
const teacher="00000000-0000-4000-8000-000000000002";
const payer="00000000-0000-4000-8000-000000000003";
const hash="a".repeat(64);
const approval={expectedHash:hash,confirmed:true,confirmedExternal:true};
const snapshot={invoiceId:invoice,accountId:payer,status:"draft",revision:1,currency:"USD",
 periodStart:"2045-01-01",periodEnd:"2045-01-31",previewHash:hash,pendingSources:[],balance:{outstanding:5000}};

describe("successor checkout provider secrecy and review",()=>{
 const db={
  rpc:vi.fn(async()=>({data:snapshot,error:null})),
  from(table:string){
   expect(table).toBe("billing_accounts");
   const q={select(){return q;},eq(){return q;},single:async()=>({data:{display_name:"Synthetic payer"},error:null})};
   return q;
  },
 } as unknown as SupabaseClient;
 it("requires confirmed reviewed preview before provider access",async()=>{
  expect((await teacherBillingCheckout(db,teacher,invoice,"https://example.com",{})).status).toBe(400);
  expect((await teacherBillingCheckout(db,teacher,invoice,"https://example.com",{...approval,expectedHash:"b".repeat(64)})).status).toBe(409);
 });
 it("returns generic model-safe errors without disclosing upstream provider strings",async()=>{
  const response=await teacherBillingCheckout(db,teacher,invoice,"https://example.com",approval);
  expect(response.status).toBe(502);
  const value=await response.json();
  expect(value.error).toContain("Checkout provider unavailable");
  expect(JSON.stringify(value)).not.toContain("synthetic-secret");
  expect(JSON.stringify(value)).not.toContain("Provider internal");
 });
 it("requires a paid, matched checkout and a succeeded exact-currency intent",()=>{
  const attempt={checkout_session_id:"cs_test_synthetic",expected_amount_minor:5000,currency:"USD"};
  const session={id:attempt.checkout_session_id,status:"complete",payment_status:"paid",mode:"payment",
   metadata:{teacher_id:teacher,invoice_id:invoice},amount_total:5000,currency:"usd",
   payment_intent:"pi_test_synthetic",livemode:false} as unknown as Stripe.Checkout.Session;
  const intent={id:"pi_test_synthetic",status:"succeeded",amount_received:5000,currency:"usd",livemode:false} as Stripe.PaymentIntent;
  expect(verifiedCheckoutReceipt(session,intent,attempt,teacher,invoice)).toEqual({paymentIntent:intent.id,amountMinor:5000,currency:"USD"});
  for(const changed of [{...session,payment_status:"unpaid" as const},{...session,amount_total:4999},{...session,metadata:{teacher_id:"foreign",invoice_id:invoice}}])
   expect(()=>verifiedCheckoutReceipt(changed,intent,attempt,teacher,invoice)).toThrow();
  expect(()=>verifiedCheckoutReceipt(session,{...intent,amount_received:0},attempt,teacher,invoice)).toThrow();
  expect(()=>verifiedCheckoutReceipt(session,{...intent,currency:"eur"},attempt,teacher,invoice)).toThrow();
 });
});
