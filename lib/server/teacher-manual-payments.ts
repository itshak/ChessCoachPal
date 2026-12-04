import type {SupabaseClient} from "@supabase/supabase-js";
import {coachingSuccessorCall,SuccessorCommandError,type SuccessorInput} from "@/lib/server/coaching-successor-service";
type Db=SupabaseClient;
export class ManualPaymentError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(s:number,c:string,m:string)=>new ManualPaymentError(s,c,m);
export type ManualPaymentInput=Omit<SuccessorInput<"invoice.recordPayment">,"invoiceId">;
async function native(db:Db,op:string,input:unknown){
 try{return await coachingSuccessorCall(db,op,input);}
 catch(e){if(e instanceof SuccessorCommandError)throw fail(e.status===403?404:e.status,e.status===403?"NOT_FOUND":e.status===409?"CONFLICT":e.status===400?"VALIDATION_ERROR":e.code,e.message);throw e;}
}
export async function teacherManualPaymentRecord(db:Db,teacherId:string,id:string,input:ManualPaymentInput){
 const {data,error}=await db.from("invoices").select("id").eq("teacher_id",teacherId).eq("id",id).maybeSingle();
 if(error)throw fail(503,"DATABASE_ERROR","Invoice unavailable");
 if(!data)throw fail(404,"NOT_FOUND","Invoice not found");
 return native(db,"invoice.recordPayment",{...input,invoiceId:id});
}
export type AllocationCorrection={allocationId:string;amountMinor:number;reason:string;idempotencyKey:string;confirmed:true};
/** An allocation correction is not a cash refund or a deleted receipt.
 * Verify the immutable allocation belongs to the supplied receipt and document. */
export async function teacherManualPaymentDelete(db:Db,teacherId:string,invoiceId:string,paymentId:string,review:AllocationCorrection){
 const {data,error}=await db.from("payment_allocations").select("id,obligation_id").eq("teacher_id",teacherId).eq("received_payment_id",paymentId).eq("id",review.allocationId).maybeSingle();
 if(error)throw fail(503,"DATABASE_ERROR","Allocation unavailable");
 if(!data)throw fail(404,"NOT_FOUND","Allocation not found");
 const line=await db.from("invoice_items").select("id").eq("teacher_id",teacherId).eq("invoice_id",invoiceId).eq("obligation_id",data.obligation_id).limit(1);
 if(line.error)throw fail(503,"DATABASE_ERROR","Invoice unavailable");
 if(!line.data?.length)throw fail(404,"NOT_FOUND","Allocation is not linked to this invoice");
 return native(db,"finance.reverse",{kind:"allocation_reversal",targetId:review.allocationId,amountMinor:review.amountMinor,reason:review.reason,idempotencyKey:review.idempotencyKey,confirmed:review.confirmed});
}
