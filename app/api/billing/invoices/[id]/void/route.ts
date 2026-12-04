import { NextRequest, NextResponse } from "next/server";
import {successorCommands} from "@/lib/server/coaching-successor-service";
import {browserApiOrigin} from "@/lib/server/http";
import { createClient } from "@/lib/supabase/server";
import {teacherInvoiceVoid,InvoiceActionError} from "@/lib/server/teacher-invoice-actions";
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const parsed=successorCommands["invoice.void"].schema.omit({invoiceId:true})
   .safeParse(await req.json().catch(()=>({})));
 if(!parsed.success)return NextResponse.json({
   error:"Invalid invoice void request",code:"VALIDATION_ERROR",
 },{status:400});
 try{return NextResponse.json(await teacherInvoiceVoid(
   db,user.id,(await params).id,parsed.data));}
 catch(error){return NextResponse.json({error:error instanceof InvoiceActionError?error.message:"Cannot void invoice",code:error instanceof InvoiceActionError?error.code:"DATABASE_ERROR"},{
  status:error instanceof InvoiceActionError?error.status:500,
 });}
}
