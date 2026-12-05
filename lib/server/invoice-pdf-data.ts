import type { SupabaseClient } from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {z} from "zod";
import {readInvoiceSnapshot,TeacherBillingError} from "@/lib/server/teacher-billing-read-service";
import { getPolicy } from "@/lib/server/scheduling";
import { buildInvoicePdf } from "@/lib/server/invoice-pdf";
import { oneToOne,DEFAULT_POLICY } from "@/lib/schedule";
import {isAppLocale} from "@/i18n/locales";
import type {InvoiceBillingContact} from "@/lib/server/invoice-contact-authorization";

/**
 * Shared invoice -> PDF assembly. The send path (email attachment) and the
 * download route both need the same invoice/guardian/line-item/policy query,
 * so they live here to keep a sent invoice retrievable and the two PDFs
 * identical.
 */

type TeacherPolicy = Awaited<ReturnType<typeof getPolicy>>;

export interface InvoicePdfItemRow {
  description: string;
  quantity: number;
  unit_cents: number;
  amount_cents: number;
  sort_order: number;
}

export interface InvoicePdfInvoiceRow {
  id: string;
  status: string;
  revision: number;
  previewHash:string;
  obligationIds:string[];
  paidCents:number;
  balanceCents:number;
  currency: string;
  period_start: string;
  period_end: string;
  subtotal_cents: number;
  notes: string | null;
  sent_at: string | null;
  billing_accounts: InvoiceBillingContact | InvoiceBillingContact[] | null;
  invoice_items: InvoicePdfItemRow[] | null;
}

export interface InvoicePdfBundle {
  invoice: InvoicePdfInvoiceRow;
  billingAccount: InvoiceBillingContact;
  policy: TeacherPolicy;
  items: InvoicePdfItemRow[];
  pdfBytes: Uint8Array;
  filename: string;
}

export type LoadInvoicePdfErrorCode =
  | "not_found"
  | "not_draft"
  | "no_items"
  | "no_billing_account"
  | "pdf_failed"
  | "db_error";

/** Codes a non-draft-gated caller (e.g. the download route) can receive. */
export type DownloadableInvoicePdfErrorCode = Exclude<
  LoadInvoicePdfErrorCode,
  "not_draft"
>;

export interface LoadInvoicePdfOk {
  ok: true;
  data: InvoicePdfBundle;
}

export type LoadInvoicePdfFailure<
  C extends LoadInvoicePdfErrorCode = LoadInvoicePdfErrorCode,
> = { ok: false; code: C };

export type LoadInvoicePdfResult = LoadInvoicePdfOk | LoadInvoicePdfFailure;

const money=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const frozenRenderSchema=z.object({
 format:z.literal(1),businessName:z.string(),familyName:z.string(),locale:z.enum(["en","he","ru"]),
 issueOn:z.iso.date(),currency:z.string(),currencyExponent:z.union([z.literal(0),z.literal(2),z.literal(3)]),
 paymentInstructions:z.string(),paymentProvider:z.enum(["manual","stripe"]),paymentQrCode:z.string().nullable(),
}).strict();
const approvedSnapshotSchema=z.object({
 invoiceId:z.string().uuid(),accountId:z.string().uuid(),currency:z.string(),revision:z.number().int().positive(),
 periodStart:z.iso.date(),periodEnd:z.iso.date(),notes:z.string(),
 balance:z.object({net_due:money,net_allocated:money,outstanding:money}),
 items:z.array(z.object({lineId:z.string().uuid(),obligationId:z.string().uuid(),description:z.string(),displayMinor:money,netDue:money,netAllocated:money})).min(1),
 pendingSources:z.array(z.unknown()).length(0),
}).refine(x=>x.items.every(i=>i.netDue===i.displayMinor)&&x.items.reduce((a,i)=>a+i.displayMinor,0)===x.balance.net_due&&
 x.balance.net_due-x.balance.net_allocated===x.balance.outstanding,"Inconsistent issued invoice evidence");
const claimSchema=z.object({document_revision:z.number().int().positive(),document_hash:z.string().regex(/^[a-f0-9]{64}$/),
 state:z.enum(["sending","delivered"]),pdf_sha256:z.string().regex(/^[a-f0-9]{64}$/).nullable(),pdf_base64:z.string().max(2796204).nullable()});
async function loadFrozenDocument(db:SupabaseClient,teacherId:string,invoiceId:string,forSend:boolean){
 const {data:raw,error}=await db.from("invoice_delivery_claims").select("document_revision,document_hash,state,pdf_sha256,pdf_base64")
  .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("state",forSend?"sending":"delivered").maybeSingle();
 const claim=claimSchema.safeParse(raw);
 if(error||!claim.success||claim.data.state!==(forSend?"sending":"delivered"))throw Error("Approved document unavailable");
 const {data:row,error:revisionError}=await db.from("invoice_document_revisions").select("snapshot,render_payload,snapshot_hash")
  .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("revision",claim.data.document_revision)
  .eq("snapshot_hash",claim.data.document_hash).maybeSingle();
 const render=frozenRenderSchema.safeParse(row?.render_payload),snapshot=approvedSnapshotSchema.safeParse(row?.snapshot);
 if(revisionError||!render.success||!snapshot.success||row?.snapshot_hash!==claim.data.document_hash||
  snapshot.data.invoiceId!==invoiceId||snapshot.data.revision!==claim.data.document_revision||render.data.currency!==snapshot.data.currency||
  (!forSend&&(!claim.data.pdf_sha256||!claim.data.pdf_base64)))throw Error("Approved document evidence invalid");
 return {claim:claim.data,render:render.data,snapshot:snapshot.data};
}
export interface LoadInvoicePdfOptions {
  invoiceId: string;
  teacherId: string;
  requireDraft?: boolean;
}

/**
 * Load an invoice (scoped to its teacher) and build its PDF in memory. Not
 * status-gated by default, so sent/paid invoices stay downloadable; pass
 * `requireDraft` for the send path.
 */
export function loadInvoicePdf(
  supabase: SupabaseClient,
  opts: LoadInvoicePdfOptions & { requireDraft: true }
): Promise<LoadInvoicePdfOk | LoadInvoicePdfFailure>;
export function loadInvoicePdf(
  supabase: SupabaseClient,
  opts: LoadInvoicePdfOptions & { requireDraft?: false }
): Promise<LoadInvoicePdfOk | LoadInvoicePdfFailure<DownloadableInvoicePdfErrorCode>>;
export async function loadInvoicePdf(
  supabase: SupabaseClient,
  opts: LoadInvoicePdfOptions
): Promise<LoadInvoicePdfResult> {
  const { invoiceId, teacherId, requireDraft = false } = opts;

  let snapshot:Awaited<ReturnType<typeof readInvoiceSnapshot>>;
  try{snapshot=await readInvoiceSnapshot(supabase,invoiceId);}
  catch(error){return {ok:false,code:error instanceof TeacherBillingError&&error.status===404?"not_found":"db_error"};}
  if(requireDraft&&snapshot.status!=="draft")return {ok:false,code:"not_draft"};
  // Draft PDFs use current reviewed data. Sent/void-issued documents and
  // the trusted delivery attempt use the exact approved immutable revision.
  let frozen:Awaited<ReturnType<typeof loadFrozenDocument>>|null=null;
  if(requireDraft||snapshot.status!=="draft"){
   try{frozen=await loadFrozenDocument(supabase,teacherId,invoiceId,requireDraft);}
   catch{return {ok:false,code:"db_error"};}
   if(frozen.snapshot.accountId!==snapshot.accountId||
    (requireDraft&&(snapshot.previewHash!==frozen.claim.document_hash||snapshot.revision!==frozen.claim.document_revision)))
    return {ok:false,code:"db_error"};
  }
  const document=frozen?.snapshot??snapshot;
  if(document.pendingSources.length||!document.items.length)return {ok:false,code:"no_items"};
  if(document.items.some(i=>i.displayMinor!==i.netDue))return {ok:false,code:"db_error"};
  const {data,error}=await supabase.from("billing_accounts")
    .select("id,display_name,account_kind,contact_id,contacts(id,display_name,email,preferred_locale,status)")
    .eq("teacher_id",teacherId).eq("id",snapshot.accountId).maybeSingle();
  if(error)return {ok:false,code:"db_error"};
  if(!data)return {ok:false,code:"no_billing_account"};
  const billingAccount=data as unknown as InvoiceBillingContact;
  const items=document.items.map((i,index)=>({
   description:i.description,quantity:1,unit_cents:i.displayMinor,amount_cents:i.displayMinor,sort_order:index,
  }));
  const invoice:InvoicePdfInvoiceRow={
   id:snapshot.invoiceId,status:snapshot.status,revision:snapshot.revision,previewHash:snapshot.previewHash,
   currency:document.currency,period_start:document.periodStart,period_end:document.periodEnd,
   subtotal_cents:document.balance.net_due,paidCents:document.balance.net_allocated,balanceCents:document.balance.outstanding,
   notes:document.notes,sent_at:snapshot.sentAt,billing_accounts:billingAccount,invoice_items:items,
   obligationIds:document.items.map(i=>i.obligationId),
  };
  const currentPolicy=frozen&&!requireDraft?DEFAULT_POLICY:await getPolicy(supabase,teacherId);
  const policy:TeacherPolicy=frozen?{...currentPolicy,business_name:frozen.render.businessName,
   payment_instructions:frozen.render.paymentInstructions,payment_provider:frozen.render.paymentProvider,payment_qr_code:frozen.render.paymentQrCode}:currentPolicy;
  const alreadyPaidCents=invoice.paidCents;
  let pdfBytes: Uint8Array;
  try {
    // Issued documents are retrieved, never reconstructed with a newer renderer.
    pdfBytes = frozen?.claim.pdf_base64?Buffer.from(frozen.claim.pdf_base64,"base64"):await buildInvoicePdf({
      locale: frozen?frozen.render.locale:isAppLocale(oneToOne(billingAccount.contacts)?.preferred_locale)
        ? oneToOne(billingAccount.contacts)!.preferred_locale as "en"|"he"|"ru"
        : "en",
      businessName: policy.business_name,
      familyName: frozen?.render.familyName??billingAccount.display_name,
      issueOn:frozen?.render.issueOn,currencyExponent:frozen?.render.currencyExponent,
      periodStart: invoice.period_start,
      periodEnd: invoice.period_end,
      currency: invoice.currency,
      items: items.map((i) => ({
        description: i.description,
        quantity: i.quantity,
        unitCents: i.unit_cents,
        amountCents: i.amount_cents,
      })),
      subtotalCents: invoice.subtotal_cents,
      paidCents: alreadyPaidCents,
      paymentInstructions: policy.payment_instructions,
      paymentQrCode:
        policy.payment_provider === "manual" &&
        alreadyPaidCents < invoice.subtotal_cents ? policy.payment_qr_code : null,
      notes: invoice.notes ?? undefined,
    });
  } catch (err) {
    console.error(
      "Invoice PDF build failed:",
      err instanceof Error ? err.message : err
    );
    return { ok: false, code: "pdf_failed" };
  }

  if(frozen?.claim.pdf_base64&&(pdfBytes.byteLength>2097152||Buffer.from(pdfBytes).subarray(0,5).toString()!=="%PDF-"))return {ok:false,code:"pdf_failed"};
  if(frozen?.claim.pdf_sha256&&createHash("sha256").update(pdfBytes).digest("hex")!==frozen.claim.pdf_sha256)
    return {ok:false,code:"pdf_failed"};
  return {
    ok: true,
    data: {
      invoice,
      billingAccount,
      policy,
      items,
      pdfBytes,
      filename: `invoice-${invoice.period_start}.pdf`,
    },
  };
}
