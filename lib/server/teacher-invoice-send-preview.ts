import type {SupabaseClient} from "@supabase/supabase-js";
import {getPolicy} from "@/lib/server/scheduling";
import {buildInvoiceEmailContent} from "@/lib/server/invoice-email-content";
import {isValidPaymentQrDataUrl} from "@/lib/payment-qr";
import {isAppLocale} from "@/i18n/locales";
import {createHash} from "node:crypto";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
export class InvoiceSendPreviewError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
export async function teacherInvoiceSendPreview(db:SupabaseClient,teacherId:string,invoiceId:string,includeRecipients=false){
 let data:{invoice:{invoiceId:string;accountId:string;revision:number;previewHash:string;periodStart:string;periodEnd:string;currency:string;previewTotalMinor:number;previewOutstandingMinor:number;balance:{net_allocated:number};items:unknown[];pendingSources:unknown[]};recipient:{email:string;contactId:string;locale:string}|null;recipientHash:string|null;recipientCount:number};
 try{data=await coachingSuccessorCall(db,"invoice.deliveryPreview",{invoiceId,includeRecipient:true}) as typeof data;}
 catch(e){if(e instanceof SuccessorCommandError)throw new InvoiceSendPreviewError(e.status,e.code,e.message);throw e;}
 const inv=data.invoice;
 const [policy,contact]=await Promise.all([getPolicy(db,teacherId),db.from("contacts").select("display_name").eq("teacher_id",teacherId).eq("id",data.recipient?.contactId??"00000000-0000-0000-0000-000000000000").maybeSingle()]);
 if(contact.error||!contact.data||!data.recipient)throw new InvoiceSendPreviewError(409,"RECIPIENT_UNAVAILABLE","Approved recipient unavailable");
 const locale=isAppLocale(data.recipient.locale)?data.recipient.locale:"en";
 const content=buildInvoiceEmailContent({locale,familyGreetingName:contact.data.display_name,businessName:policy.business_name,
  periodStart:inv.periodStart,periodEnd:inv.periodEnd,currency:inv.currency,subtotalCents:inv.previewTotalMinor,
  paidCents:inv.balance.net_allocated,balanceCents:inv.previewOutstandingMinor,paymentInstructions:policy.payment_instructions,
  paymentProvider:policy.payment_provider,hasPaymentQrCode:isValidPaymentQrDataUrl(policy.payment_qr_code),checkoutUrl:null});
 const recipients=[data.recipient.email];
 return {invoiceId:inv.invoiceId,invoiceRevision:inv.revision,previewHash:inv.previewHash,
  recipientHash:includeRecipients?data.recipientHash:null,
  approvalDigest:includeRecipients?createHash("sha256").update(JSON.stringify([inv.previewHash,data.recipientHash,content.subject,content.text])).digest("hex"):null,
  periodStart:inv.periodStart,periodEnd:inv.periodEnd,currency:inv.currency,subtotalCents:inv.previewTotalMinor,
  paidCents:inv.balance.net_allocated,balanceCents:inv.previewOutstandingMinor,itemCount:inv.items.length+inv.pendingSources.length,
  recipientCount:1,deliveryPossible:true,locale,messageSubject:content.subject,messagePreview:content.text,
  pdfReady:inv.pendingSources.length===0,portalLinkIncluded:false,...(includeRecipients?{recipients}:{})};
}
