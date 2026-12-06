import type {SupabaseClient} from "@supabase/supabase-js";
import {coachingSuccessorCall,SuccessorCommandError,type SuccessorInput} from "@/lib/server/coaching-successor-service";
type Db=SupabaseClient;
export class CreditServiceError extends Error {
 constructor(public status:number,public code:string,message:string){super(message);}
}
const fail=(s:number,c:string,m:string)=>new CreditServiceError(s,c,m);
export type CreateCreditInput=SuccessorInput<"package.create">;
async function native(db:Db,operation:string,input:unknown){
 try{return await coachingSuccessorCall(db,operation,input);}
 catch(error){if(error instanceof SuccessorCommandError)throw fail(error.status===403?404:error.status,error.code,error.message);throw error;}
}
export async function teacherCreditPackagesList(db:Db,_teacherId:string,studentId?:string,offset=0,limit=30){
 return native(db,"package.list",{studentId:studentId??null,workplaceId:null,offset,limit});
}
export async function teacherCreditPackageCreate(db:Db,_teacherId:string,input:CreateCreditInput){
 return native(db,"package.create",input);
}
export async function teacherCreditPackageExpiry(db:Db,_teacherId:string,id:string,expiresOn:string,
 review:{expectedBalance:number;requestId:string;reason:string}){
 return native(db,"package.adjust",{packageId:id,kind:"expiry_extension",quantity:0,newExpiry:expiresOn,expectedBalance:review.expectedBalance,idempotencyKey:review.requestId,reason:review.reason,confirmed:true});
}
/** Return requires an explicitly reviewed current settlement, not a deletion.
 * An old redemption ID alone is not sufficient authorization. */
export async function teacherCreditRedemptionReturn(db:Db,teacherId:string,id:string,review:SuccessorInput<"settlement.reverse">){
 const {data,error}=await db.from("credit_redemptions").select("decision_id,session_id,student_id").eq("teacher_id",teacherId).eq("id",id).maybeSingle();
 if(error)throw fail(503,"DATABASE_ERROR","Unable to verify redemption");
 if(!data)throw fail(404,"NOT_FOUND","Redemption not found");
 if(data.decision_id!==review.expectedDecision||data.session_id!==review.sessionId||data.student_id!==review.studentId)throw fail(409,"CONFLICT","Review exact settlement and learner");
 return native(db,"settlement.reverse",review);
}
