import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import type {SupabaseClient} from "@supabase/supabase-js";
import {insertTestBillingAccount} from "./canonical-payer";

/** Synthetic identity setup may use the disposable fixture administrator.
 * Every financial write uses the actual signed teacher RPC, including
 * the purchase source and the document. No direct invoice/ledger DML.
 */
export async function nativeInvoiceSources(admin:SupabaseClient,teacher:SupabaseClient,input:{
 amounts:number[];source?:"period"|"package";currency?:"USD"|"ILS";email?:string;locale?:"en"|"he"|"ru";notes?:string;name?:string;
}){
 // This helper only provisions synthetic local Supabase fixtures.
 const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
 if(!["127.0.0.1","localhost","[::1]"].includes(url.hostname))throw Error("Native invoice fixtures require a disposable loopback database");
 const user=await teacher.auth.getUser();
 expect(user.error).toBeNull();
 const teacherId=user.data.user!.id,currency=input.currency??"USD";
 const day=new Date(Date.now()-86400000*2).toISOString().slice(0,10);
 const account=await insertTestBillingAccount(admin,{teacherId,displayName:input.name??"Synthetic invoice payer "+randomUUID(),email:input.email,preferredLocale:input.locale});
 expect(account.error).toBeNull();
 const billingAccountId=account.data!.id,contactId=account.data!.contactId;
 const studentId=randomUUID(),workplaceId=randomUUID();
 const packages:string[]=[];let periodCount=0;
 expect((await admin.from("students").insert({id:studentId,teacher_id:teacherId,name:"Synthetic invoice learner "+randomUUID()})).error).toBeNull();
 expect((await admin.from("workplaces").insert({id:workplaceId,teacher_id:teacherId,name:"Synthetic invoice venue "+randomUUID(),timezone:"UTC",currency})).error).toBeNull();
 expect((await admin.from("workplace_enrollments").insert({teacher_id:teacherId,workplace_id:workplaceId,student_id:studentId,starts_on:day})).error).toBeNull();
 if(contactId)expect((await admin.from("student_contacts").insert({teacher_id:teacherId,contact_id:contactId,student_id:studentId,relationship_label:"Synthetic authorized payer",may_receive_messages:true})).error).toBeNull();
 expect((await admin.from("student_billing_assignments").insert({teacher_id:teacherId,workplace_id:workplaceId,student_id:studentId,billing_account_id:billingAccountId,effective_from:day})).error).toBeNull();
 async function addCharge(amount:number){
  if(input.source==="period"){
   const venue=periodCount++===0?workplaceId:randomUUID();
   if(venue!==workplaceId){
    expect((await admin.from("workplaces").insert({id:venue,teacher_id:teacherId,name:"Synthetic extra contract "+randomUUID(),timezone:"UTC",currency})).error).toBeNull();
    expect((await admin.from("workplace_enrollments").insert({teacher_id:teacherId,workplace_id:venue,student_id:studentId,starts_on:day})).error).toBeNull();
    expect((await admin.from("student_billing_assignments").insert({teacher_id:teacherId,workplace_id:venue,student_id:studentId,billing_account_id:billingAccountId,effective_from:day})).error).toBeNull();
   }
   const terms=await teacher.rpc("ccp_coaching_save_agreement_version",{
    p_agreement:null,p_expected_revision:0,p_workplace:venue,p_student:studentId,p_group:null,p_series:null,p_session:null,
    p_role:"participant_charge",p_payer_mode:"assignment",p_account:null,p_currency:currency,p_model:"term",
    p_from:day,p_to:day,p_period_start:day,p_period_end:day,p_note:"Synthetic reviewed contract fee",p_credit_policy:null,
    p_attended:true,p_no_show:false,p_timely_cancel:false,p_late_cancel:false,p_teacher_cancel:false,p_makeup:false,
    p_components:[{kind:"fixed_course",role:"standalone",eligibility:"all_qualifying",amountMinor:amount,periodCadence:"contract_period",extraAllQualifyingConfirmed:false}],
    p_close_previous:null,p_request:randomUUID(),p_confirmed:true});
   expect(terms.error,"Native contract terms").toBeNull();
   const scope={p_version:terms.data.version.id,p_student:studentId,p_group:null,p_start:day,p_end:day};
   const preview=await teacher.rpc("ccp_coaching_preview_period",scope);
   expect(preview.error,"Native contract review").toBeNull();
   const posted=await teacher.rpc("ccp_coaching_post_period",{...scope,p_expected_hash:preview.data.previewHash,p_request:randomUUID(),p_confirmed:true});
   expect(posted.error,"Native period posting").toBeNull();expect(posted.data.obligation.amount_cents).toBe(amount);
   return posted.data.obligation.id as string;
  }
  const result=await teacher.rpc("ccp_coaching_create_credit_package",{
   p_student:studentId,p_workplace:workplaceId,p_account:billingAccountId,p_group:null,p_scope:"private",p_unit:"lesson_count",
   p_quantity:1,p_deduction:1,p_block_minutes:null,p_required_duration:null,p_duration_basis:null,p_rounding:null,
   p_currency:currency,p_price_minor:amount,p_purchase_on:day,p_starts_on:day,p_expires_on:null,p_cancellation_deduction:null,
   p_no_show:false,p_timely_cancel:false,p_late_cancel:false,p_teacher_cancel:false,p_makeup:false,p_request:randomUUID(),p_confirmed:true});
  expect(result.error,"Native purchase fixture").toBeNull();
  expect(result.data.purchaseObligation.amount_cents).toBe(amount);
  packages.push(result.data.package.id);
  return result.data.purchaseObligation.id as string;
 }
 const obligationIds:string[]=[];
 for(const amount of input.amounts)obligationIds.push(await addCharge(amount));
 const scope={billingAccountId,currency,periodStart:day,periodEnd:day};
 return {teacherId,contactId,studentId,workplaceId,scope,obligationIds,packages,addCharge,db:teacher,admin};
}
export async function nativeInvoiceFixture(admin:SupabaseClient,teacher:SupabaseClient,input:Parameters<typeof nativeInvoiceSources>[2]){
 const sources=await nativeInvoiceSources(admin,teacher,input);
 const {scope,obligationIds}=sources;
 const invoice=await teacher.rpc("ccp_coaching_create_invoice_document",{p_account:scope.billingAccountId,p_currency:scope.currency,p_start:scope.periodStart,p_end:scope.periodEnd,
  p_obligations:obligationIds,p_notes:input.notes??"",p_request:randomUUID(),p_confirmed:true});
 expect(invoice.error,"Native invoice fixture").toBeNull();
 return {...sources,id:invoice.data.invoice.id as string};
}
export const invoiceTestOrigin=new URL(process.env.PLAYWRIGHT_BASE_URL??"http://localhost:3000").origin;
export const reviewedKey=()=>({idempotencyKey:randomUUID(),confirmed:true as const});
