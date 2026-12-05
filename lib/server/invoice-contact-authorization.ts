import type {SupabaseClient} from "@supabase/supabase-js";
import {isAppLocale,type AppLocale} from "@/i18n/locales";
import {toLocalDateString,oneToOne} from "@/lib/schedule";

/** Explicit payer contact is not automatically entitled to a student's
 * personal information. Sending an invoice requires current teacher-attested
 * permission to receive messages for EVERY student appearing on its lines.
 * This does not issue a portal grant, login, or access to other workplaces.
 */
export interface InvoiceBillingContact {
  id:string;display_name:string;account_kind:string;contact_id:string|null;
  contacts:{id:string;display_name:string;email:string|null;
    preferred_locale:string|null;status:string}|
    {id:string;display_name:string;email:string|null;
      preferred_locale:string|null;status:string}[]|null;
}
export type ApprovedInvoiceRecipient={
  email:string;displayName:string;locale:AppLocale;
};
export async function approvedInvoiceRecipient(
  db:SupabaseClient,teacherId:string,invoiceId:string,account:InvoiceBillingContact,timezone="UTC",expectedObligations?:string[]
):Promise<ApprovedInvoiceRecipient|null>{
  const contact=oneToOne(account.contacts);
  if(!contact||contact.id!==account.contact_id||contact.status!=="active"||
    !contact.email?.trim())return null;
  const lines=await db.from("invoice_items").select("obligation_id",{count:"exact"})
    .eq("teacher_id",teacherId).eq("invoice_id",invoiceId).is("released_at",null).limit(1000);
  if(lines.error)throw new Error("Invoice recipient source unavailable");
  if(!lines.data?.length||lines.count!==lines.data.length)return null;
  const ids=[...new Set(lines.data.map(x=>x.obligation_id as string))];
  if(ids.length!==lines.data.length||expectedObligations&&
   (ids.length!==expectedObligations.length||ids.some(id=>!expectedObligations.includes(id))))return null;
  const obligations=await db.from("financial_obligations").select("id,student_id",{count:"exact"})
    .eq("teacher_id",teacherId).in("id",ids).limit(1000);
  if(obligations.error)throw new Error("Invoice recipient source unavailable");
  if(obligations.count!==ids.length||obligations.data?.length!==ids.length)return null;
  const students=new Set<string>();
  for(const item of obligations.data){
   if(item.student_id)students.add(item.student_id);
   else if(account.account_kind!=="organization")return null;
  }
  const today=toLocalDateString(new Date(),timezone);
  if(students.size){
   const {data:links,count,error}=await db.from("student_contacts")
    .select("student_id,active_from,active_to,may_receive_messages",{count:"exact"})
    .eq("teacher_id",teacherId).eq("contact_id",contact.id)
    .eq("may_receive_messages",true).in("student_id",[...students]).limit(1000);
   if(error)throw new Error("Invoice contact permission verification unavailable");
   if(count!==links?.length)return null;
   const permitted=new Set((links??[]).filter(link=>
    (!link.active_from||link.active_from<=today)&&
    (!link.active_to||link.active_to>=today)).map(link=>link.student_id));
   if([...students].some(id=>!permitted.has(id)))return null;
  }
  return {email:contact.email.trim(),displayName:contact.display_name,
    locale:isAppLocale(contact.preferred_locale)?contact.preferred_locale:"en"};
}
