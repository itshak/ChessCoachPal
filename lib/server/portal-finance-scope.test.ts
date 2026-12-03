import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {PortalContext} from "./portal-scope-service";
import {portalScopedInvoices,trustedPortalCheckoutUrl} from "./portal-finance-scope";
const secret="A".repeat(43);
const context={grant:{permissions:new Set(["finance"]),billingAccountId:"payer"}} as unknown as PortalContext;
const row={id:"00000000-0000-4000-8000-000000000001",periodStart:"2026-11-01",periodEnd:"2026-11-30",status:"sent",kind:"prepaid_purchase",subtotalCents:3718,paidCents:1000,currency:"USD",checkoutUrl:"https://checkout.stripe.com/c/pay/cs_test_fixture"};
describe("native guest finance",()=>{
 it("rechecks the original grant secret via a single trusted read, without trusting IDs",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:[row],error:null});
  const db={rpc} as unknown as SupabaseClient;
  expect(await portalScopedInvoices(db,context,secret)).toEqual([row]);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("ccp_coaching_portal_invoices",{p_secret:secret});
 });
 it("denies missing, malformed and revoked grants",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:null,error:{code:"42501"}});
  const db={rpc} as unknown as SupabaseClient;
  expect(await portalScopedInvoices(db,{grant:{permissions:new Set()}} as unknown as PortalContext,secret)).toEqual([]);
  expect(await portalScopedInvoices(db,context,"invalid")).toEqual([]);
  expect(await portalScopedInvoices(db,context,secret)).toEqual([]);
  expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("rejects inconsistent balances and unexpected fields rather than rendering partial evidence",async()=>{
  const rpc=vi.fn();
  const db={rpc} as unknown as SupabaseClient;
  for(const bad of [{...row,paidCents:5000},{...row,status:"paid"},{...row,teacherId:"private"},{...row,status:"draft"}]){
   rpc.mockResolvedValueOnce({data:[bad],error:null});
   await expect(portalScopedInvoices(db,context,secret)).rejects.toThrow("Scoped invoices");
  }
 });
 it("accepts only exact HTTPS Stripe checkout origin",()=>{
  expect(trustedPortalCheckoutUrl(row.checkoutUrl)).toBe(row.checkoutUrl);
  for(const url of [null,"http://checkout.stripe.com/c/pay/test","https://checkout.stripe.com.example.invalid/path",
   "https://case@checkout.stripe.com/c/pay/test","https://checkout.stripe.com:444/c/pay/test","not a URL"])
   expect(trustedPortalCheckoutUrl(url)).toBeNull();
 });
});
