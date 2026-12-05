import {describe,it,expect,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
const adapters=vi.hoisted(()=>({provider:vi.fn(),service:vi.fn()}));
vi.mock("@/lib/payments",()=>({buildCheckoutSessionParams:()=>({mode:"payment"}),createStripeClient:adapters.provider}));
vi.mock("@/lib/server/scheduling",()=>({getPolicy:async()=>({payment_provider:"stripe",stripe_secret_key:"synthetic-only",business_name:"Synthetic studio"})}));
vi.mock("@/lib/supabase/service-client",()=>({createServiceClient:adapters.service}));
import {successorCheckout} from "./successor-stripe";

const teacher="00000000-0000-4000-8000-000000000001",invoice="00000000-0000-4000-8000-000000000002";
const payer="00000000-0000-4000-8000-000000000003",attemptId="00000000-0000-4000-8000-000000000004";
const account="acct_synthetic",sessionId="cs_test_synthetic",url="https://checkout.stripe.com/c/pay/"+sessionId;
const approval={expectedHash:"a".repeat(64),confirmed:true,confirmedExternal:true};
type State="open"|"rejected"|"rejected_expired";
function fixture(opts:{recorded?:State;throwClaim?:boolean;wrongEvidence?:boolean;failExpiry?:boolean}={}){
 const snapshot={invoiceId:invoice,accountId:payer,status:"draft",revision:1,currency:"USD",
  periodStart:"2026-12-01",periodEnd:"2026-12-01",previewHash:approval.expectedHash,pendingSources:[],balance:{outstanding:6100}};
 let row:Record<string,unknown>|null=null;
 let status="open";
 const observed=()=>({id:sessionId,mode:"payment",metadata:{teacher_id:teacher,invoice_id:invoice},amount_total:6100,currency:"usd",
  status,payment_status:"unpaid",url});
 const retrieve=vi.fn(async()=>({...observed(),...(opts.wrongEvidence?{amount_total:6200}:{})}));
 const expire=vi.fn(async()=>{if(opts.failExpiry)throw Error("Synthetic lost expiry");status="expired";return observed();});
 const create=vi.fn(async()=>observed());
 adapters.provider.mockReturnValue({accounts:{retrieveCurrent:async()=>({id:account})},checkout:{sessions:{retrieve,expire,create}}});
 const rpc=vi.fn(async(name:string,input:Record<string,unknown>)=>{
  if(name==="ccp_coaching_claim_verified_checkout"){
   if(opts.recorded)row={id:attemptId,teacher_id:teacher,invoice_id:invoice,provider_account:account,checkout_session_id:sessionId,
    checkout_url:url,expected_amount_minor:6100,invoice_revision:1,currency:"USD",state:opts.recorded};
   if(opts.throwClaim)throw Error("Synthetic lost transaction reply");
   return {data:null,error:{message:"Synthetic ambiguous response"}};
  }
  if(name==="ccp_coaching_expire_verified_checkout"&&row?.state==="rejected"&&status==="expired"){
   expect(input.p_checkout_session).toBe(sessionId);row={...row,state:"rejected_expired"};return {data:{checkout:row},error:null};
  }
  throw Error("Unexpected service command "+name);
 });
 adapters.service.mockReturnValue({rpc});
 const db={
  rpc:async()=>({data:snapshot,error:null}),
  from(table:string){
   const filters:Record<string,unknown>={};
   const rows=()=>row&&Object.entries(filters).every(([key,value])=>row![key]===value)?[row]:[];
   const query={select:()=>query,eq:(key:string,value:unknown)=>{filters[key]=value;return query;},order:()=>query,
    limit:async()=>({data:rows(),error:null}),maybeSingle:async()=>({data:rows()[0]??null,error:null}),
    single:async()=>({data:table==="billing_accounts"?{display_name:"Synthetic payer"}:null,error:null})};
   return query;
  },
 } as unknown as SupabaseClient;
 return {run:()=>successorCheckout(db,teacher,invoice,"http://localhost:3000",approval),rpc,create,retrieve,expire,row:()=>row};
}
describe("checkout claim reconciliation",()=>{
 it("never expires an ambiguous claim without durable rejection",async()=>{
  for(const throwClaim of [false,true]){
   const f=fixture({throwClaim});
   expect((await f.run()).status).toBe(503);
   expect(f.expire).not.toHaveBeenCalled();
   expect(f.rpc).toHaveBeenCalledTimes(1);
  }
 });
 it("recovers the published link after a lost successful claim reply",async()=>{
  const f=fixture({recorded:"open",throwClaim:true});
  const result=await f.run();
  expect(result.status).toBe(200);expect(await result.json()).toEqual({url,sessionId});
  expect(f.expire).not.toHaveBeenCalled();
  expect(f.rpc).toHaveBeenCalledTimes(1);
 });
 it("expires only an exact durably rejected session after verified provider readback",async()=>{
  const f=fixture({recorded:"rejected",throwClaim:true});
  const result=await f.run();expect(result.status).toBe(409);
  expect(f.expire).toHaveBeenCalledTimes(1);expect(f.expire).toHaveBeenCalledWith(sessionId);
  expect(f.retrieve).toHaveBeenCalledTimes(2);expect(f.row()?.state).toBe("rejected_expired");
  expect(JSON.stringify(await result.json())).not.toContain(url);
 });
 it("retains a rejection if provider evidence is mismatched or expiry not verified",async()=>{
  for(const opts of [{wrongEvidence:true},{failExpiry:true}]){
   const f=fixture({recorded:"rejected",...opts});
   expect((await f.run()).status).toBe(503);expect(f.row()?.state).toBe("rejected");
   expect(f.rpc).toHaveBeenCalledTimes(1);
   if(opts.wrongEvidence)expect(f.expire).not.toHaveBeenCalled();
  }
 });
});
