import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {ManualPaymentError} from "@/lib/server/teacher-manual-payments";
async function teacher(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 return user?{db,teacherId:user.id}:null;
}
function fail(error:unknown){
 return NextResponse.json({error:error instanceof ManualPaymentError?error.message:"Payment unavailable",code:error instanceof ManualPaymentError?error.code:"DATABASE_ERROR"},{
  status:error instanceof ManualPaymentError?error.status:500,
 });
}
import {z} from "zod";
import {browserApiOrigin} from "@/lib/server/http";
import {teacherManualPaymentDelete} from "@/lib/server/teacher-manual-payments";
/** Return a mistaken manual payment; database reopens a paid invoice if needed. */
export async function DELETE(req:NextRequest,{params}:{
 params:Promise<{id:string;paymentId:string}>
}){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const auth=await teacher();
 if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {id,paymentId}=await params;
 const parsed=z.object({allocationId:z.string().uuid(),amountMinor:z.number().int().min(1).max(1000000000),reason:z.string().trim().min(8).max(1000),idempotencyKey:z.string().uuid(),confirmed:z.literal(true)}).strict().safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Review the exact allocation correction"},{status:400});
 try{return NextResponse.json(await teacherManualPaymentDelete(
  auth.db,auth.teacherId,id,paymentId,parsed.data));}
 catch(error){return fail(error);}
}
