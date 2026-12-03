import {describe,expect,it,vi} from "vitest";
import type Stripe from "stripe";
import type {SupabaseClient} from "@supabase/supabase-js";
const mocks=vi.hoisted(()=>({account:vi.fn(),refund:vi.fn(),intent:vi.fn(),write:vi.fn()}));
vi.mock("@/lib/payments",()=>({createStripeClient:()=>({accounts:{retrieveCurrent:mocks.account},refunds:{retrieve:mocks.refund},paymentIntents:{retrieve:mocks.intent}})}));
vi.mock("@/lib/server/scheduling",()=>({getPolicy:async()=>({stripe_secret_key:"synthetic-only"})}));
vi.mock("@/lib/supabase/service-client",()=>({createServiceClient:()=>({rpc:mocks.write})}));
import {verifiedRefundEvidence,providerRefundPreview,providerRefundCommit} from "./successor-provider-refund";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const receipt={id:id(1),provider:"stripe",provider_account:"acct_synthetic",external_reference:"pi_synthetic",currency:"USD",amount_cents:4800,provenance:"provider_verified"};
const refund={id:"re_synthetic",status:"succeeded",payment_intent:"pi_synthetic",currency:"usd",amount:1200,created:1800000000} as Stripe.Refund;
const intent={id:"pi_synthetic",status:"succeeded",amount_received:4800,currency:"usd"} as Stripe.PaymentIntent;
const input={paymentId:receipt.id,refundId:refund.id};
const commit={...input,amountMinor:1200,currency:"USD",package:{packageId:id(2),allocationId:id(3),quantity:1,expectedBalance:4},reason:"Reviewed synthetic refund",idempotencyKey:id(4),confirmed:true};
function client(row:typeof receipt|null){
 const query={select(){return query;},eq(){return query;},maybeSingle:async()=>({data:row,error:null})};
 return {from:()=>query} as unknown as SupabaseClient;
}
describe("verified provider refund evidence",()=>{
 it("accepts exact succeeded evidence and rejects pending, foreign, mismatched and excessive refunds",()=>{
  expect(verifiedRefundEvidence(refund,intent,receipt,receipt.provider_account,refund.id)).toMatchObject({paymentId:receipt.id,amountMinor:1200,currency:"USD"});
  for(const wrong of [{...refund,status:"pending"},{...refund,payment_intent:"pi_other"},{...refund,currency:"eur"},{...refund,amount:4801}]){
   expect(()=>verifiedRefundEvidence(wrong as Stripe.Refund,intent,receipt,receipt.provider_account,refund.id)).toThrow();
  }
  expect(()=>verifiedRefundEvidence(refund,intent,receipt,"acct_other",refund.id)).toThrow();
  expect(()=>verifiedRefundEvidence(refund,{...intent,amount_received:100},receipt,receipt.provider_account,refund.id)).toThrow();
 });
 it("requires owner scope and confirmation before touching the provider",async()=>{
  vi.clearAllMocks();
  await expect(providerRefundPreview(client(null),id(5),input)).rejects.toMatchObject({status:404});
  await expect(providerRefundCommit(client(receipt),id(5),{...commit,confirmed:false})).rejects.toMatchObject({status:400});
  expect(mocks.account).not.toHaveBeenCalled();expect(mocks.write).not.toHaveBeenCalled();
 });
 it("reviews without a write, reverifies on confirm, and passes the exact refund/package evidence",async()=>{
  vi.clearAllMocks();mocks.account.mockResolvedValue({id:receipt.provider_account});mocks.refund.mockResolvedValue(refund);mocks.intent.mockResolvedValue(intent);mocks.write.mockResolvedValue({data:{replayed:false},error:null});
  expect(await providerRefundPreview(client(receipt),id(5),input)).toMatchObject({amountMinor:1200});
  expect(mocks.write).not.toHaveBeenCalled();
  await expect(providerRefundCommit(client(receipt),id(5),{...commit,amountMinor:1201})).rejects.toMatchObject({code:"STALE_REFUND_REVIEW"});
  expect(mocks.write).not.toHaveBeenCalled();
  expect(await providerRefundCommit(client(receipt),id(5),commit)).toEqual({replayed:false});
  expect(mocks.write).toHaveBeenCalledExactlyOnceWith("ccp_coaching_reconcile_verified_refund",{
   p_teacher:id(5),p_payment:id(1),p_provider_account:receipt.provider_account,p_intent:intent.id,p_refund:refund.id,
   p_amount:1200,p_currency:"USD",p_refunded_at:new Date(refund.created*1000).toISOString(),p_package:id(2),p_allocation:id(3),p_quantity:1,p_expected_balance:4,p_reason:commit.reason,p_request:id(4)
  });
 });
});
