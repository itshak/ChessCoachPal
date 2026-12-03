import {describe,it,expect,vi} from "vitest";
import type Stripe from "stripe";
import type {SupabaseClient} from "@supabase/supabase-js";
import {reviewRefundEvent,storeProviderNotice} from "./provider-payment-notices";
const teacher="00000000-0000-4000-8000-000000000001",payment="00000000-0000-4000-8000-000000000002";
const account="acct_synthetic",intentId="pi_synthetic",refundId="re_synthetic";
function fixture(opts:{receipt?:boolean;reconciled?:boolean;status?:string;livemode?:boolean;claimed?:boolean;writeError?:boolean}={}){
 const receipt={id:payment,provider:"stripe",provider_account:account,external_reference:intentId,currency:"USD",amount_cents:4000,provenance:"provider_verified"};
 const rows:Record<string,unknown>={teachers:{preferred_locale:"en"},received_payments:opts.receipt===false?null:receipt,financial_reversals:opts.reconciled?{id:"reversal"}:null,invoice_checkout_attempts:opts.claimed?[{id:"claimed"}]:[]};
 const writes:Record<string,unknown>[]=[];
 const upsert=vi.fn(async(row:Record<string,unknown>)=>{writes.push(row);return {error:opts.writeError?{message:"unavailable"}:null};});
 const queries:Record<string,ReturnType<typeof vi.fn>>={};
 const db={from(name:string){
  const q={select(){return q;},eq:vi.fn(()=>q),maybeSingle:async()=>({data:rows[name],error:null}),single:async()=>({data:rows[name],error:null}),limit:async()=>({data:rows[name],error:null}),upsert};queries[name]=q.eq;return q;
 }};
 const stripe={refunds:{retrieve:vi.fn(async()=>({id:refundId,status:opts.status??"succeeded",payment_intent:intentId,currency:"usd",amount:1000,created:1800000000}))},
 paymentIntents:{retrieve:vi.fn(async()=>({id:intentId,status:"succeeded",amount_received:4000,currency:"usd",livemode:opts.livemode??true,metadata:{teacher_id:teacher,invoice_id:payment}}))}};
 return {db:db as unknown as SupabaseClient,stripe:stripe as unknown as Stripe,upsert,writes,queries};
}
describe("verified provider advisory notices",()=>{
 it("deduplicates retries by exact owner/provider identity, without writing money",async()=>{
  const f=fixture();
  for(let n=0;n<2;n++)expect(await reviewRefundEvent(f.db,f.stripe,teacher,account,refundId,true,true)).toEqual({reviewRequired:true});
  expect(f.writes).toHaveLength(2);
  expect(f.writes[0]).toEqual(f.writes[1]);
  expect(f.writes[0]).toMatchObject({teacher_id:teacher,type:"provider_refund_review",href:"/billing?reviewReceipt="+payment+"&reviewRefund="+refundId+"#ledger"});
  expect(f.upsert.mock.calls[0][0].title).toBe("Stripe refund requires review");
  expect(f.queries.received_payments).toHaveBeenCalledWith("teacher_id",teacher);
  expect(f.queries.received_payments).toHaveBeenCalledWith("provider_account",account);
 });
 it("never notifies for unreconciled foreign payments, pending refunds, disabled bell or reconciled history",async()=>{
  for(const opts of [{receipt:false},{status:"pending"},{reconciled:true}]){
   const f=fixture(opts);await reviewRefundEvent(f.db,f.stripe,teacher,account,refundId,true,true);expect(f.upsert).not.toHaveBeenCalled();
  }
  const f=fixture();await reviewRefundEvent(f.db,f.stripe,teacher,account,refundId,true,false);expect(f.upsert).not.toHaveBeenCalled();
 });
 it("requests retry on event-order races and unavailable notification persistence",async()=>{
  const delayed=fixture({receipt:false,claimed:true});
  await expect(reviewRefundEvent(delayed.db,delayed.stripe,teacher,account,refundId,true,true)).rejects.toThrow("not yet reconciled");
  const wrong=fixture({livemode:false});
  await expect(reviewRefundEvent(wrong.db,wrong.stripe,teacher,account,refundId,true,true)).rejects.toThrow("mode mismatch");
  const unavailable=fixture({writeError:true});
  await expect(reviewRefundEvent(unavailable.db,unavailable.stripe,teacher,account,refundId,true,true)).rejects.toThrow("notice unavailable");
 });
 it("has a separate idempotent receipt notice identity",async()=>{
  const f=fixture();await storeProviderNotice(f.db,{teacherId:teacher,kind:"invoice_paid",identity:account+":"+intentId,amountMinor:4000,currency:"USD",href:"/billing/"+payment},true);
  expect(f.writes[0]).toMatchObject({type:"invoice_paid",title:"Payment received: $40.00"});
 });
});
