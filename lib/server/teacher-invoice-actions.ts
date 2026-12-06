import type {SupabaseClient} from "@supabase/supabase-js";
import {sendInvoice,invoiceSendApprovalSchema} from "@/lib/server/invoice-send";
import {coachingSuccessorCall,SuccessorCommandError,type SuccessorInput} from "@/lib/server/coaching-successor-service";
export class InvoiceActionError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
type Db=SupabaseClient;
const fail=(status:number,code:string,message:string)=>new InvoiceActionError(status,code,message);
async function ownedInvoice(db:Db,teacherId:string,id:string){
 const {data,error}=await db.from("invoices").select("id").eq("teacher_id",teacherId).eq("id",id).maybeSingle();
 if(error)throw fail(503,"DATABASE_ERROR","Unable to inspect invoice");
 if(!data)throw fail(404,"NOT_FOUND","Invoice not found");
}
async function native(db:Db,op:string,input:unknown){
 try{return await coachingSuccessorCall(db,op,input);}
 catch(e){if(e instanceof SuccessorCommandError)throw fail(e.status===403?404:e.status,e.status===403?"NOT_FOUND":e.status===409?"CONFLICT":e.status===400?"VALIDATION_ERROR":e.code,e.status===403?"Invoice unavailable":e.message);throw e;}
}
// Document history is immutable. Void releases links; only whole-account
// erasure may delete financial evidence.
export async function teacherInvoiceDelete(db:Db,teacherId:string,id:string){
 const {data,error}=await db.from("invoices").select("id").eq("teacher_id",teacherId).eq("id",id).maybeSingle();
 if(error)throw fail(503,"DATABASE_ERROR","Unable to inspect invoice");
 if(!data)throw fail(404,"NOT_FOUND","Invoice not found");
 throw fail(409,"DOCUMENT_HISTORY_IMMUTABLE","Void a reviewed document instead of deleting its history");
}
export async function teacherInvoiceVoid(db:Db,teacherId:string,id:string,review:Omit<SuccessorInput<"invoice.void">,"invoiceId">){
 await ownedInvoice(db,teacherId,id);
 return native(db,"invoice.void",{...review,invoiceId:id});
}
export type InvoiceDraftEdit=Omit<SuccessorInput<"invoice.saveDraft">,"invoiceId">;
export async function teacherInvoiceDraftUpdate(db:Db,teacherId:string,id:string,input:InvoiceDraftEdit){
 if(!input.expectedHash)throw fail(400,"VALIDATION_ERROR","Review the current invoice before editing");
 await ownedInvoice(db,teacherId,id);
 return native(db,"invoice.saveDraft",{...input,invoiceId:id});
}
export async function teacherInvoiceSend(db:Db,teacherId:string,id:string,
 teacherEmail:string|undefined,origin:string,approval?:unknown){
 if(!invoiceSendApprovalSchema.safeParse(approval).success)throw fail(400,"VALIDATION_ERROR","Review the exact invoice and recipient before confirming delivery");
 await ownedInvoice(db,teacherId,id);
 const result=await sendInvoice(db,{invoiceId:id,teacherId,teacherEmail,origin,approval});
 if(!result.ok)throw fail(result.error==="Not found"?404:409,
  result.error==="Not found"?"NOT_FOUND":"CONFLICT",result.error??"Unable to send invoice");
 return result;
}
