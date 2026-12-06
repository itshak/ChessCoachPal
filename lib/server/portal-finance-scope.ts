import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import type {PortalContext} from "./portal-scope-service";

/** Only an exact HTTPS Stripe origin is a valid external handoff. */
export function trustedPortalCheckoutUrl(value:string|null):string|null{
 if(!value)return null;
 try{
  const url=new URL(value);
  return url.protocol==="https:"&&url.hostname==="checkout.stripe.com"&&!url.port&&!url.username&&!url.password?url.href:null;
 }catch{return null;}
}
const amount=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const scopedInvoice=z.object({
 id:z.uuid(),periodStart:z.iso.date(),periodEnd:z.iso.date(),status:z.enum(["sent","paid"]),
 kind:z.enum(["lesson_invoice","prepaid_purchase"]),subtotalCents:amount,paidCents:amount,
 currency:z.string().regex(/^[A-Z]{3}$/),checkoutUrl:z.string().nullable()
}).strict().refine(v=>v.periodStart<=v.periodEnd&&v.paidCents<=v.subtotalCents&&
 (v.status==="paid")===(v.paidCents===v.subtotalCents));
export type ScopedInvoice=z.infer<typeof scopedInvoice>;
/** Reauthorize the original secret and compute all invoice balances in one
 * SQL snapshot. Never infer a guest scope from caller-supplied entity IDs. */
export async function portalScopedInvoices(db:SupabaseClient,ctx:PortalContext,secret:string):Promise<ScopedInvoice[]>{
 if(!ctx.grant.permissions.has("finance")||!ctx.grant.billingAccountId)return [];
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret))return [];
 const {data,error}=await db.rpc("ccp_coaching_portal_invoices",{p_secret:secret});
 if(error?.code==="42501")return [];
 const parsed=z.array(scopedInvoice).max(12).safeParse(data);
 if(error||!parsed.success)throw new Error("Scoped invoices are temporarily unavailable");
 return parsed.data.map(v=>({...v,checkoutUrl:v.status==="sent"?trustedPortalCheckoutUrl(v.checkoutUrl):null}));
}
