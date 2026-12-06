import {coachingSuccessorCall,successorCommands,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
import type {SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";

/**
 * Native immutable ledger. The shared SQL RPCs serialize approvals, receipts,
 * allocations and reversals; neither the UI nor an MCP model can insert directly
 * or infer that an invoice/lesson is evidence of received money.
 */
export const financialObligationApproveSchema=successorCommands["occurrence.post"].schema;
export const receivedPaymentRecordSchema=successorCommands["receipt.record"].schema;
export const paymentAllocationSchema=successorCommands["receipt.allocate"].schema;
export const financialReversalSchema=successorCommands["finance.reverse"].schema;

export class FinanceLedgerError extends Error{
 constructor(public status:number,public code:string,message:string){super(message);}
}
const publicCodes=new Set([
 "INVALID_OBLIGATION_APPROVAL","AGREEMENT_NOT_ACTIVE_OR_OWNED",
 "STALE_AGREEMENT_REVISION","FIXED_PERIOD_MONTH_REQUIRED",
 "PRIVATE_SERIES_AGREEMENT_REVIEW_REQUIRED","GROUP_AGREEMENT_REVIEW_REQUIRED",
 "EXACT_SPONSOR_REVIEW_REQUIRED","EXACT_AGREEMENT_REVIEW_REQUIRED","EXACT_AGREEMENT_SESSION_MISMATCH","EXACT_AGREEMENT_READ_COMMITTED_REQUIRED",
 "CANONICAL_SESSION_REQUIRED","COMPLETED_SESSION_NOT_OWNED",
 "AGREEMENT_GROUP_MISMATCH","AGREEMENT_DATE_MISMATCH",
 "UNCONFIRMED_OR_NO_SHOW_ATTENDANCE","AGREEMENT_STUDENT_NOT_ATTENDED",
 "PARTICIPANT_CHARGE_REQUIRES_ATTENDED_STUDENT",
 "EXPLICIT_PAYER_ASSIGNMENT_REQUIRED","COACH_OCCURRENCE_HAS_NO_STUDENT_CHARGE",
 "OBLIGATION_AMOUNT_CHANGED_REPREVIEW","OBLIGATION_REQUEST_CONFLICT",
 "INVALID_PAYMENT_CONFIRMATION","BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED",
 "PAYMENT_REQUEST_CONFLICT","INVALID_ALLOCATION_CONFIRMATION",
 "PAYMENT_NOT_OWNED","OBLIGATION_NOT_OWNED",
 "PAYMENT_COUNTERPARTY_OR_CURRENCY_MISMATCH","PAYMENT_OVERALLOCATION",
 "ALLOCATION_REQUEST_CONFLICT","INVALID_FINANCIAL_REVERSAL",
 "ALLOCATION_NOT_OWNED","ALLOCATION_REVERSAL_EXCEEDS_POSTED_AMOUNT",
 "PAYMENT_REFUND_EXCEEDS_UNALLOCATED_BALANCE",
 "OBLIGATION_CORRECTION_EXCEEDS_UNSETTLED_BALANCE",
 "REVERSAL_REQUEST_CONFLICT","UNAUTHORIZED",
]);
export function financeLedgerDbError(error:{code?:string;message:string}):never{
 const code=[...publicCodes].find(x=>error.message.includes(x));
 if(code){
  const status=code==="UNAUTHORIZED"||code.endsWith("_NOT_OWNED")||
   code==="AGREEMENT_NOT_ACTIVE_OR_OWNED"||
   code==="BILLING_ACCOUNT_NOT_ACTIVE_OR_OWNED"?403:
   code.startsWith("INVALID_")||code==="FIXED_PERIOD_MONTH_REQUIRED"||
   code==="CANONICAL_SESSION_REQUIRED"?400:409;
  const exactReview=code==="GROUP_AGREEMENT_REVIEW_REQUIRED"
   ?"Review the applicable group agreement before posting these coach earnings. If multiple group agreements apply, resolve the overlap before approving. Nothing was posted."
   :code==="EXACT_SPONSOR_REVIEW_REQUIRED"
    ?"Review the exact sponsor agreement before approving a charge for this participant and lesson."
    :code==="EXACT_AGREEMENT_REVIEW_REQUIRED"
    ?"An exact agreement covers this lesson. Review the completed lesson and its agreement before choosing new approval terms."
    :code==="EXACT_AGREEMENT_SESSION_MISMATCH"
      ?"This agreement applies only to a different completed lesson. No earning was posted."
      :null;
  throw new FinanceLedgerError(status,code,exactReview??code.replaceAll("_"," ").toLowerCase());
 }
 if(error.code==="23505")throw new FinanceLedgerError(409,"FINANCIAL_CONFLICT",
  "A financial source or request was already posted; refresh and review");
 if(error.code==="23514")throw new FinanceLedgerError(409,"FINANCIAL_CONSTRAINT",
  "The financial request conflicts with an immutable ledger constraint");
 if(error.code==="42501")throw new FinanceLedgerError(403,"FORBIDDEN",
  "This financial record is not available to the current teacher");
 throw new FinanceLedgerError(500,"DATABASE_ERROR","Financial record unavailable");
}
type Approval=z.input<typeof financialObligationApproveSchema>;
type Payment=z.input<typeof receivedPaymentRecordSchema>;
type Allocation=z.input<typeof paymentAllocationSchema>;
type Reversal=z.input<typeof financialReversalSchema>;

export async function financialObligationApprove(db:SupabaseClient,_teacherId:string,input:Approval){
 return successorFinance(db,"occurrence.post",input);
}
async function successorFinance(db:SupabaseClient,operation:"occurrence.post"|"receipt.record"|"receipt.allocate"|"finance.reverse",input:unknown){
 try{return await coachingSuccessorCall(db,operation,input);}
 catch(error){
  if(error instanceof SuccessorCommandError)throw new FinanceLedgerError(error.status,error.code,error.message);
  throw error;
 }
}
export async function receivedPaymentRecord(db:SupabaseClient,_teacherId:string,input:Payment){
 return successorFinance(db,"receipt.record",input);
}
export async function paymentAllocate(db:SupabaseClient,_teacherId:string,input:Allocation){
 return successorFinance(db,"receipt.allocate",input);
}
export async function financialReverse(db:SupabaseClient,_teacherId:string,input:Reversal){
 return successorFinance(db,"finance.reverse",input);
}
/** Bounded, tenant-scoped readback; never exposes hashes, tokens or credentials. */
export async function financeLedgerList(db:SupabaseClient,teacherId:string){
 const [obligations,payments,allocations,reversals,versions,sessions,students,groups,workplaces]=await Promise.all([
  db.from("financial_obligations")
   .select("id,workplace_id,billing_account_id,agreement_version_id,session_id,student_id,period_start,period_end,kind,amount_cents,currency,liability_decision_id,period_assessment_id,created_at")
   .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("received_payments")
   .select("id,billing_account_id,currency,amount_cents,received_at,method,method_label,provenance,external_reference,created_at")
   .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("payment_allocations")
   .select("id,received_payment_id,obligation_id,amount_cents,created_at")
   .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("financial_reversals")
   .select("id,kind,allocation_id,received_payment_id,obligation_id,amount_cents,reason,effective_at,operation_request_id,created_at")
   .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("compensation_agreement_versions").select("id,agreement_id,agreement_role,model,revision,currency,effective_from,workplace_id")
   .eq("teacher_id",teacherId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("teaching_sessions").select("id,title,starts_at,actual_starts_at,status,workplace_id,student_id,group_id")
   .eq("teacher_id",teacherId).in("status",["completed","cancelled"]).order("starts_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  db.from("students").select("id,name").eq("teacher_id",teacherId).order("name").order("id").limit(100),
  db.from("class_groups").select("id,name,workplace_id").eq("teacher_id",teacherId).order("name").order("id").limit(100),
  db.from("workplaces").select("id,name,currency").eq("teacher_id",teacherId).order("name").order("id").limit(100),
 ]);
 const error=[obligations,payments,allocations,reversals,versions,sessions,students,groups,workplaces].map(x=>x.error).find(Boolean);
 if(error)financeLedgerDbError(error);
 const sessionIds=(sessions.data??[]).map(x=>x.id as string);
 const [roster,terms]=sessionIds.length?await Promise.all([
  db.from("session_participants").select("session_id,student_id").eq("teacher_id",teacherId).in("session_id",sessionIds)
   .order("session_id").order("student_id").limit(5000),
  db.from("session_financial_terms_snapshots").select("session_id,student_id,role,version_id,review_revision")
   .eq("teacher_id",teacherId).in("session_id",sessionIds)
   .order("review_revision",{ascending:false}).order("session_id").order("role").order("student_id").limit(5000),
 ]):[{data:[],error:null},{data:[],error:null}];
 if(roster.error||terms.error)financeLedgerDbError(roster.error??terms.error!);
 const versionIds=[...new Set([...(versions.data??[]).map(x=>x.id as string),...(terms.data??[]).flatMap(x=>x.version_id?[x.version_id as string]:[])])];
 const components=versionIds.length?await db.from("compensation_agreement_components")
  .select("id,version_id,kind,component_role,eligibility,amount_minor,rate_basis_points")
  .eq("teacher_id",teacherId).in("version_id",versionIds).order("ordinal").order("version_id").order("id").limit(5000):{data:[],error:null};
 if(components.error)financeLedgerDbError(components.error);
 return {
  versions:versions.data??[],sessions:sessions.data??[],students:students.data??[],groups:groups.data??[],
  workplaces:workplaces.data??[],participants:roster.data??[],terms:terms.data??[],components:components.data??[],
  obligations:obligations.data??[],
  receivedPayments:payments.data??[],
  allocations:allocations.data??[],
  reversals:reversals.data??[],
  limitPerCategory:100,
  note:"Gross obligation and received-payment amounts are separate. Apply recorded reversals and allocations to determine net open balances; no invoice or tax receipt is implied.",
 };
}
