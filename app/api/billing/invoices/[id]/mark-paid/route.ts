import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {ManualPaymentError} from "@/lib/server/teacher-manual-payments";
import {successorCommands} from "@/lib/server/coaching-successor-service";
import {browserApiOrigin} from "@/lib/server/http";
const manualPaymentSchema=successorCommands["invoice.recordPayment"].schema.omit({invoiceId:true});
async function teacher(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 return user?{db,teacherId:user.id}:null;
}
function fail(error:unknown){
 return NextResponse.json({error:error instanceof ManualPaymentError?error.message:"Payment unavailable",code:error instanceof ManualPaymentError?error.code:"DATABASE_ERROR"},{
  status:error instanceof ManualPaymentError?error.status:500,
 });
}
import {teacherManualPaymentRecord,type ManualPaymentInput} from "@/lib/server/teacher-manual-payments";
/** Record a manually collected payment; never charge a card or send email. */
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const auth=await teacher();
 if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 const input=manualPaymentSchema.safeParse(await req.json().catch(()=>null));
 if(!input.success)
  return NextResponse.json({error:"Invalid payment request",code:"VALIDATION_ERROR"},{status:400});
 try{return NextResponse.json(await teacherManualPaymentRecord(
  auth.db,auth.teacherId,(await params).id,input.data as ManualPaymentInput));}
 catch(error){return fail(error);}
}
