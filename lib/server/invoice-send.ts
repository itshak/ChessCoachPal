import "server-only";
import {randomUUID,createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {sendEmail} from "@/lib/email";
import {loadInvoicePdf} from "@/lib/server/invoice-pdf-data";
import {approvedInvoiceRecipient} from "@/lib/server/invoice-contact-authorization";
import {isValidPaymentQrDataUrl} from "@/lib/payment-qr";
import {buildInvoiceEmailContent} from "@/lib/server/invoice-email-content";
import {teacherInvoiceSendPreview} from "@/lib/server/teacher-invoice-send-preview";
import {createServiceClient} from "@/lib/supabase/service-client";

export interface SendInvoiceResult {
 ok:boolean;error?:string;emailed?:boolean;emailError?:string;
 checkoutUrl?:string|null;checkoutError?:string;
}
export const invoiceSendApprovalSchema=z.object({
 approvalDigest:z.string().regex(/^[a-f0-9]{64}$/),idempotencyKey:z.string().uuid(),
 confirmed:z.literal(true),confirmedEmail:z.literal(true),
}).strict();
const claimSchema=z.object({claimId:z.string().uuid(),attemptId:z.string().uuid(),invoiceId:z.string().uuid(),
 revision:z.number().int().positive(),documentHash:z.string(),recipientHash:z.string(),recipient:z.object({email:z.string().email(),contactId:z.string().uuid(),locale:z.string()})});

/** No external action without the exact reviewed destination and document.
 * A failed or ambiguous transport never marks an invoice sent. */
export async function sendInvoice(db:SupabaseClient,opts:{
 invoiceId:string;teacherId:string;teacherEmail?:string|null;origin:string;approval?:unknown;
}):Promise<SendInvoiceResult>{
 const {invoiceId,teacherId,teacherEmail}=opts;
 const approval=invoiceSendApprovalSchema.safeParse(opts.approval);
 const fail=(error:string):SendInvoiceResult=>({ok:false,error});
 if(!approval.success)return fail("Review the exact invoice and recipient before confirming delivery");
 const config=process.env.EMAIL_PROVIDER;
 if(config!=="smtp"&&config!=="resend"||config==="resend"&&!process.env.RESEND_API_KEY)
  return fail("Email transport is not configured");
 let preview:Awaited<ReturnType<typeof teacherInvoiceSendPreview>>;
 try{preview=await teacherInvoiceSendPreview(db,teacherId,invoiceId,true);}
 catch{return fail("Invoice not ready for delivery");}
 if(!preview.deliveryPossible||preview.approvalDigest!==approval.data.approvalDigest||preview.recipients?.length!==1)
  return fail("Invoice or recipient changed; review again");
 const {data:approved,error:approveError}=await db.rpc("ccp_coaching_issue_invoice",{
  p_invoice:invoiceId,p_expected_hash:preview.previewHash,p_request:approval.data.idempotencyKey,p_confirmed:true,
 });
 if(approveError||!approved?.deliveryClaimId)return fail("Invoice approval changed; refresh and review");
 const service=createServiceClient(),attempt=randomUUID(),claimId=approved.deliveryClaimId as string;
 const {data,error}=await service.rpc("ccp_coaching_claim_invoice_delivery",{p_teacher:teacherId,p_claim:claimId,p_attempt:attempt});
 const claim=claimSchema.safeParse(data);
 if(error||!claim.success||claim.data.claimId!==claimId||claim.data.attemptId!==attempt||claim.data.invoiceId!==invoiceId)
  return fail("Delivery claim unavailable; reconcile before retrying");
 const resolve=async(outcome:"delivered"|"failed"|"uncertain",reference:string|null,pdfHash:string|null=null)=>{
  const response=await service.rpc("ccp_coaching_resolve_invoice_delivery",{p_teacher:teacherId,p_claim:claimId,p_attempt:attempt,p_outcome:outcome,p_transport_reference:reference,p_pdf_sha256:pdfHash});
  return !response.error&&response.data?.state===outcome;
 };
 let invoked=false;
 try{
  const loaded=await loadInvoicePdf(db,{invoiceId,teacherId,requireDraft:true});
  if(!loaded.ok)throw Error("Document unavailable");
  const {invoice,billingAccount,policy,pdfBytes,filename}=loaded.data;
  const recipient=await approvedInvoiceRecipient(db,teacherId,invoiceId,billingAccount,policy.timezone,invoice.obligationIds);
  if(claim.data.recipientHash!==preview.recipientHash||invoice.revision!==claim.data.revision||invoice.previewHash!==claim.data.documentHash||
   !recipient||recipient.email!==claim.data.recipient.email||recipient.email!==preview.recipients[0]||
   billingAccount.contact_id!==claim.data.recipient.contactId||recipient.locale!==claim.data.recipient.locale)
   throw Error("Reviewed document or recipient changed");
  const content=buildInvoiceEmailContent({locale:recipient.locale,familyGreetingName:recipient.displayName,businessName:policy.business_name,
   periodStart:invoice.period_start,periodEnd:invoice.period_end,currency:invoice.currency,
   subtotalCents:invoice.subtotal_cents,paidCents:invoice.paidCents,balanceCents:invoice.balanceCents,
   paymentInstructions:policy.payment_instructions,paymentProvider:policy.payment_provider,
   hasPaymentQrCode:isValidPaymentQrDataUrl(policy.payment_qr_code),checkoutUrl:null});
  if(content.subject!==preview.messageSubject||content.text!==preview.messagePreview)
   throw Error("Reviewed message changed");
  // Persist the exact attachment before crossing the transport boundary.
  const pdfHash=createHash("sha256").update(pdfBytes).digest("hex");
  if(pdfBytes.byteLength>2097152)throw Error("Document exceeds the archived PDF limit");
  const staged=await service.rpc("ccp_coaching_stage_invoice_pdf",{p_teacher:teacherId,p_claim:claimId,p_attempt:attempt,
   p_pdf_base64:Buffer.from(pdfBytes).toString("base64"),p_pdf_sha256:pdfHash});
  if(staged.error||staged.data?.claimId!==claimId||staged.data?.pdfSha256!==pdfHash)throw Error("Document archive unavailable");
  // BCC and checkout are separate, explicit external actions. Neither is inferred.
  invoked=true;
  const result=await sendEmail({to:[recipient.email],subject:content.subject,text:content.text,html:content.html,
   locale:recipient.locale,fromName:policy.business_name?policy.business_name+" (via ChessCoachPal)":undefined,
   replyTo:teacherEmail??undefined,idempotencyKey:"ccp-invoice-"+attempt,
   attachments:[{filename,content:pdfBytes,contentType:"application/pdf"}]});
  if(!result.sent){await resolve("uncertain",null);return fail("Email outcome uncertain; reconcile before retrying");}
  // This records successful transport acceptance, not proof of inbox delivery.
  if(!await resolve("delivered",config+"-accepted:"+attempt,pdfHash))return fail("Email accepted; recording delivery requires reconciliation");
  return {ok:true,emailed:true,checkoutUrl:null};
 }catch{
  try{await resolve(invoked?"uncertain":"failed",null);}catch{/* leave fence intact */}
  return fail(invoked?"Email outcome uncertain; reconcile before retrying":"Reviewed invoice or recipient changed; no email sent");
 }
}
