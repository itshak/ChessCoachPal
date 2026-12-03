import {EXACT_SPONSOR_BILLING_REVIEW} from "@/lib/server/canonical-billing";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash,randomUUID} from "node:crypto";
import {getPolicy} from "@/lib/server/scheduling";
import {deriveCanonicalPeriodItems,getInvoicedParticipantKeys} from "@/lib/server/canonical-billing";
import {loadCanonicalCreditInputs} from "@/lib/server/canonical-credits";
import {sumAmountCents} from "@/lib/billing";
import {successorCheckout} from "@/lib/server/successor-stripe";
import {sendInvoice} from "@/lib/server/invoice-send";
import {teacherInvoiceSendPreview} from "@/lib/server/teacher-invoice-send-preview";
import {teacherInvoiceDelete,teacherInvoiceVoid} from "@/lib/server/teacher-invoice-actions";
const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type RegenerateOptions={expectedUpdatedAt?:string;idempotencyKey?:string};
function billingConflict(error:{message:string}|null){
  return /23505|23514|REQUEST_CONFLICT|STALE_INVOICE_REVISION|INVOICE_ALREADY_COMMITTED|INVOICE_REGENERATION_BLOCKED|INVOICE_TOTAL_BELOW_PAID/.test(error?.message??"");
}
function validRequestId(value:unknown){
  return value===undefined||(typeof value==="string"&&UUID_RE.test(value));
}

/** Shared website/delegated MCP financial domain services. */
function sponsorBillingReview(){
 return Response.json({code:EXACT_SPONSOR_BILLING_REVIEW,
  error:"This lesson requires an explicit finance review before invoice or prepaid credit processing."},
  {status:409,headers:{"Cache-Control":"no-store"}});
}
export async function teacherBillingGenerate(supabase:SupabaseClient,teacherId:string,
 body:{periodStart?:string;periodEnd?:string;commit?:boolean;idempotencyKey?:string}):Promise<Response>{
  if(typeof body!=="object"||body===null||Array.isArray(body)||
    Object.keys(body).some(key=>!["periodStart","periodEnd","commit","idempotencyKey"].includes(key))||
    (body.commit!==undefined&&typeof body.commit!=="boolean")||
    !validRequestId(body.idempotencyKey)){
    return Response.json({error:"Invalid billing generation request"},{status:400});
  }
  const periodStart = typeof body.periodStart==="string"?body.periodStart:"";
  const periodEnd = typeof body.periodEnd==="string"?body.periodEnd:"";
  if (!DATE_RE.test(periodStart) || !DATE_RE.test(periodEnd)) {
    return Response.json(
      { error: "Choose a start and end date" },
      { status: 400 }
    );
  }
  if (periodEnd < periodStart) {
    return Response.json(
      { error: "End date must be on or after the start date" },
      { status: 400 }
    );
  }

  // Repeated browser/MCP requests must replay BEFORE recalculating lesson
  // eligibility (the first successful commit consumed those lessons/credits).
  const requestId=body.commit?(body.idempotencyKey??randomUUID()):null;
  if(body.commit&&body.idempotencyKey){
    const {data:prior,error:lookupError}=await supabase.rpc(
      "ccp_invoice_generation_receipt",{
        p_period_start:periodStart,p_period_end:periodEnd,
        p_request_id:body.idempotencyKey,
      });
    if(lookupError) return Response.json({
      error:billingConflict(lookupError)?"Idempotency key used for another billing request":
        "Unable to check billing generation receipt",
    },{status:billingConflict(lookupError)?409:500});
    if(prior) return Response.json(prior);
  }
  const policy = await getPolicy(supabase, teacherId);
  let result;
  try {
    const [excludeParticipantKeys, travelInvoicedParticipantKeys, credits] =
      await Promise.all([
        getInvoicedParticipantKeys(supabase, teacherId),
        getInvoicedParticipantKeys(supabase, teacherId, { kind: "travel" }),
        loadCanonicalCreditInputs(supabase, teacherId, policy.timezone),
      ]);
    result = await deriveCanonicalPeriodItems(
      supabase,
      teacherId,
      periodStart,
      periodEnd,
      policy,
      { excludeParticipantKeys, travelInvoicedParticipantKeys, credits }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if(message===EXACT_SPONSOR_BILLING_REVIEW)return sponsorBillingReview();
    return Response.json({ error: message }, { status: 500 });
  }

  const { items, skippedAlreadyInvoiced, newRedemptions, creditedByBillingAccount } =
    result;
  // Charges are per immutable (sessionId,studentId) roster identity.
  // A group teaching occurrence is never duplicated in the instructor ledger.
  const groups = new Map<string, typeof items>();
  for(const item of items){
    const group=groups.get(item.billingAccountId)??[];
    group.push(item);
    groups.set(item.billingAccountId,group);
  }
  const accountIds = [...groups.keys()];
  const {data:accounts,error:accountError}=accountIds.length
    ? await supabase.from("billing_accounts").select("id,display_name,status")
        .eq("teacher_id",teacherId).in("id",accountIds)
    : {data:[],error:null};
  if(accountError||accounts?.length!==accountIds.length||
      accounts.some(x=>x.status!=="active"))
    return Response.json({error:"A billing account is missing or archived; review payer assignments"},
      {status:409});
  const nameById=new Map((accounts??[]).map(a=>[a.id,a.display_name]));
  const drafts = accountIds.map((billingAccountId) => {
    const lineItems = groups.get(billingAccountId)!;
    return {
      billingAccountId,
      billingAccountName: nameById.get(billingAccountId) ?? "Billing account",
      periodStart,
      periodEnd,
      currency: policy.currency,
      subtotalCents: sumAmountCents(lineItems),
      missingRateCount: lineItems.filter((i) => i.missingRate).length,
      creditedLessonCount: creditedByBillingAccount.get(billingAccountId) ?? 0,
      items: lineItems,
    };
  });

  if (!body.commit) {
    return Response.json({
      periodStart,
      periodEnd,
      drafts,
      totalBillingAccounts: drafts.length,
      totalCents: drafts.reduce((s, d) => s + d.subtotalCents, 0),
      skippedAlreadyInvoiced,
      creditsToUse: newRedemptions.size,
    });
  }

  if (drafts.length === 0 && newRedemptions.size === 0) {
    // Another client may have committed after our initial replay lookup but
    // before this invoice preview. Recheck the receipt before saying empty.
    if(body.idempotencyKey){
      const {data:replayed,error:replayError}=await supabase.rpc(
        "ccp_invoice_generation_receipt",{
          p_period_start:periodStart,p_period_end:periodEnd,
          p_request_id:body.idempotencyKey,
        });
      if(replayError) return Response.json({
        error:"Billing generation request conflicts with an existing receipt",
      },{status:billingConflict(replayError)?409:500});
      if(replayed) return Response.json(replayed);
    }
    return Response.json({
      error: skippedAlreadyInvoiced > 0
        ? "All billable lessons in this period are already on another invoice"
        : "No billable lessons in this period",
    }, {status:400});
  }

  // The database validates teacher/billing-account/lesson ownership and writes ALL
  // related invoices, lines and credit redemptions in one transaction.
  // Any failure rolls back the complete period rather than leaving partly
  // issued invoices or spent credits visible to the website or MCP.
  const {data:committed,error:commitError}=await supabase.rpc(
    "ccp_canonical_invoice_generation_commit",{
      p_period_start:periodStart,p_period_end:periodEnd,p_drafts:drafts,
      p_redemptions:[...newRedemptions].map(([key,packageId])=>{
        const [sessionId,studentId]=key.split(":");
        return {sessionId,studentId,packageId};
      }),
      p_request_id:requestId,
    });
  if(commitError){
    if(commitError.message===EXACT_SPONSOR_BILLING_REVIEW)return sponsorBillingReview();
    const conflict=billingConflict(commitError);
    return Response.json({
      error:conflict?"Lessons have already been invoiced; refresh the preview":
        "Invoice creation failed and was rolled back",
    },{status:conflict?409:500});
  }
  return Response.json({...committed,skippedAlreadyInvoiced});
}

export async function teacherBillingRegenerate(supabase:SupabaseClient,teacherId:string,id:string,
 options:RegenerateOptions={}):Promise<Response>{
  if(Object.keys(options).some(key=>!["expectedUpdatedAt","idempotencyKey"].includes(key))||
     !validRequestId(options.idempotencyKey)||
     (options.expectedUpdatedAt!==undefined&&
       (typeof options.expectedUpdatedAt!=="string"||
        !Number.isFinite(Date.parse(options.expectedUpdatedAt))))){
    return Response.json({error:"Invalid regeneration revision or request ID"},{status:400});
  }
  // If the caller supplied its original invoice revision, look for the
  // immutable receipt before reading the now-modified invoice.
  if(options.idempotencyKey&&options.expectedUpdatedAt){
    const {data:prior,error:priorError}=await supabase.rpc(
      "ccp_invoice_regeneration_receipt",{
        p_invoice_id:id,p_expected_updated_at:options.expectedUpdatedAt,
        p_request_id:options.idempotencyKey,
      });
    if(priorError) return Response.json({
      error:billingConflict(priorError)?"Idempotency key used for another request":
        "Unable to check invoice regeneration receipt",
    },{status:billingConflict(priorError)?409:500});
    if(prior) return Response.json(prior);
  }
  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, status, billing_account_id, period_start, period_end, currency, updated_at, stripe_checkout_session_id, stripe_checkout_url, stripe_payment_intent_id")
    .eq("id", id)
    .eq("teacher_id", teacherId)
    .single();

  if (!invoice) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  if(options.idempotencyKey&&options.expectedUpdatedAt&&
      (invoice.status!=="draft"||
       Date.parse(options.expectedUpdatedAt)!==Date.parse(invoice.updated_at))){
    // A concurrent first commit may have completed after our early receipt
    // lookup. Return its immutable response even if the draft has changed.
    const {data:late,error:lateError}=await supabase.rpc(
      "ccp_invoice_regeneration_receipt",{
        p_invoice_id:id,p_expected_updated_at:options.expectedUpdatedAt,
        p_request_id:options.idempotencyKey,
      });
    if(lateError) return Response.json({
      error:"Regeneration request conflicts with an existing receipt",
    },{status:billingConflict(lateError)?409:500});
    if(late)return Response.json(late);
  }
  if (invoice.status !== "draft") {
    return Response.json(
      { error: "Only draft invoices can be regenerated" },
      { status: 400 }
    );
  }
  if(options.expectedUpdatedAt&&options.expectedUpdatedAt!==invoice.updated_at){
    // Compare real instants, since serialized Postgres timestamps may differ
    // in precision/offset from an otherwise equivalent ISO timestamp.
    if(Date.parse(options.expectedUpdatedAt)!==Date.parse(invoice.updated_at))
      return Response.json({error:"Invoice was edited; review the latest draft"},{status:409});
  }
  if (invoice.stripe_checkout_session_id || invoice.stripe_checkout_url ||
      invoice.stripe_payment_intent_id) {
    return Response.json({
      error: "Reconcile or expire the existing checkout session before regenerating this invoice",
    }, { status: 409 });
  }

  const { data: creditPackage } = await supabase
    .from("credit_packages")
    .select("id")
    .eq("invoice_id", id)
    .maybeSingle();
  if (creditPackage) {
    return Response.json(
      { error: "Prepaid credit invoices have no lessons to regenerate" },
      { status: 400 }
    );
  }

  const policy = await getPolicy(supabase, teacherId);

  try {
    const [excludeParticipantKeys, travelInvoicedParticipantKeys, credits] =
      await Promise.all([
        getInvoicedParticipantKeys(supabase, teacherId, { exceptInvoiceId: id }),
        getInvoicedParticipantKeys(supabase, teacherId, {
          exceptInvoiceId: id,
          kind: "travel",
        }),
        loadCanonicalCreditInputs(supabase, teacherId, policy.timezone),
      ]);
    const { items, newRedemptions } = await deriveCanonicalPeriodItems(
      supabase,
      teacherId,
      invoice.period_start,
      invoice.period_end,
      policy,
      {
        billingAccountId: invoice.billing_account_id,
        excludeParticipantKeys,
        travelInvoicedParticipantKeys,
        credits,
      }
    );

    // Regeneration never clears the original lines until EVERY new line,
    // redemption and subtotal is known to be valid. One RPC gives both MCP
    // and browser the same all-or-nothing transaction.
    const {data:regenerated,error:regenError}=await supabase.rpc(
      "ccp_canonical_invoice_regenerate_atomic",{
        p_invoice_id:id,p_items:items,
        p_redemptions:[...newRedemptions].map(([key,packageId])=>{
          const [sessionId,studentId]=key.split(":");
          return {sessionId,studentId,packageId};
        }),
        p_expected_updated_at:options.expectedUpdatedAt??invoice.updated_at,
        p_request_id:options.idempotencyKey??randomUUID(),
      });
    if(regenError){
      if(regenError.message===EXACT_SPONSOR_BILLING_REVIEW)return sponsorBillingReview();
      const conflict=billingConflict(regenError);
      return Response.json({
        error:conflict?"Invoice changed or lessons were already billed; refresh first":
          "Invoice regeneration failed; original lines were preserved",
      },{status:conflict?409:500});
    }
    return Response.json(regenerated);
  } catch (err) {
    if(err instanceof Error&&err.message===EXACT_SPONSOR_BILLING_REVIEW)return sponsorBillingReview();
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function teacherBillingCheckout(db:SupabaseClient,teacherId:string,id:string,origin:string,input?:unknown):Promise<Response>{
 return successorCheckout(db,teacherId,id,origin,input);
}

const ACTIONS = ["send","delete","void"] as const;
type BulkAction=(typeof ACTIONS)[number];
const BULK_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function verifiedBulkIds(ids:unknown):ids is string[]{
 return Array.isArray(ids)&&ids.length>=1&&ids.length<=50&&
  ids.every(id=>typeof id==="string"&&BULK_ID.test(id))&&
  new Set(ids).size===ids.length;
}
/** Privacy-safe, nonmutating, owner-scoped preview with exact recipient
 * fingerprint. Both channels use the same snapshot before external email. */
export async function teacherBillingBulkPreview(
 db:SupabaseClient,teacherId:string,ids:unknown,
 includeRecipients=false,
):Promise<Response>{
 if(!verifiedBulkIds(ids))
  return Response.json({error:"Select 1–50 distinct invoice IDs"},{status:400});
 const results=[];
 for(const id of ids){
  try{
   const item=await teacherInvoiceSendPreview(db,teacherId,id,true);
   if(!item.deliveryPossible){
     results.push({id,ok:false,error:"Billing account has no approved email recipients"});
   }else{
     results.push({id,ok:true,preview:item});
   }
  }catch{
   // Do not reveal whether an invoice belongs to a different teacher.
   results.push({id,ok:false,error:"Invoice unavailable or not sendable"});
  }
 }
 const fingerprint=results.map(item=>({
  id:item.id,ok:item.ok,
  ...(item.ok?{preview:item.preview}:{}),
 }));
 const previewDigest=createHash("sha256").update(JSON.stringify(fingerprint))
   .digest("hex");
 const failed=results.filter(x=>!x.ok).length;
 return Response.json({
  ok:failed===0,ids,
  // A digest is authorization to proceed after reviewing all destinations.
  // The anonymized preview deliberately cannot mint that authorization.
  previewDigest:includeRecipients?previewDigest:null,
  readyCount:results.length-failed,
  failedCount:failed,
  results:results.map(item=>({
   id:item.id,ok:item.ok,
   ...(item.ok?{preview:includeRecipients?item.preview:{
    ...item.preview,recipients:undefined,
   }}:{error:item.error}),
  })),
 },{headers:{"Cache-Control":"no-store"}});
}

export async function teacherBillingBulk(supabase:SupabaseClient,teacherId:string,
 teacherEmail:string|undefined,origin:string,body:{
  action?:string;ids?:unknown;confirmedEmail?:boolean;previewDigest?:string,
 }):Promise<Response>{
  if(!body||typeof body!=="object"||Array.isArray(body)||
    Object.keys(body).some(k=>!["action","ids","confirmedEmail","previewDigest"].includes(k))||
    !verifiedBulkIds(body.ids)||!ACTIONS.includes(body.action as BulkAction))
    return Response.json({error:"Invalid invoice bulk request"},{status:400});
  const action=body.action as BulkAction;
  const ids=body.ids;
  const approvals=new Map<string,string>();
  if(action==="send"){
    if(body.confirmedEmail!==true||
       typeof body.previewDigest!=="string"||
       !/^[0-9a-f]{64}$/i.test(body.previewDigest))
      return Response.json({
       error:"Review all family email recipients and confirm sending before bulk delivery",
      },{status:400});
    const previewResponse=await teacherBillingBulkPreview(
      supabase,teacherId,ids,true);
    if(!previewResponse.ok)
      return Response.json({error:"Unable to verify invoice recipients"},{status:409});
    const preview=await previewResponse.json() as {
      ok:boolean;previewDigest:string;results:Array<{id:string;ok:boolean;preview?:{approvalDigest:string|null}}>,
    };
    if(!preview.ok||preview.previewDigest!==body.previewDigest)
      return Response.json({
       error:"Invoice, amount or recipient list changed; review again before sending",
      },{status:409});
    for(const row of preview.results)if(row.ok&&row.preview?.approvalDigest)approvals.set(row.id,row.preview.approvalDigest);
  }
  const results: { id: string; ok: boolean; error?: string }[] = [];

  for (const id of ids) {
    if (action === "send") {
      const result = await sendInvoice(supabase, {
        invoiceId: id,
        teacherId: teacherId,
        teacherEmail: teacherEmail,
        origin,approval:{approvalDigest:approvals.get(id),idempotencyKey:randomUUID(),confirmed:true,confirmedEmail:true},
      });
      results.push({
        id,
        ok: result.ok,
        error:
          result.error ??
          result.emailError ??
          result.checkoutError,
      });
      continue;
    }

    // Reuse the same credit/paid-status guards as the single-invoice API.
    // A per-invoice failure does not hide successful changes to other IDs.
    try {
      if (action === "delete") await teacherInvoiceDelete(supabase, teacherId, id);
      else await teacherInvoiceVoid(supabase, teacherId, id);
      results.push({ id, ok: true });
    } catch (error) {
      results.push({ id, ok: false, error: error instanceof Error ? error.message : "Invoice action failed" });
    }
  }

  const succeeded = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);

  return Response.json({
    ok: failed.length === 0,
    succeeded,
    failed,
    results,
  });
}
