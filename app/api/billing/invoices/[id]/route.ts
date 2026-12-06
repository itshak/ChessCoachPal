import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {teacherInvoiceDelete,teacherInvoiceDraftUpdate,InvoiceActionError,type InvoiceDraftEdit} from "@/lib/server/teacher-invoice-actions";
import { teacherInvoiceDetail,safeInvoice,TeacherBillingError } from "@/lib/server/teacher-billing-read-service";
import {successorCommands} from "@/lib/server/coaching-successor-service";
import {browserApiOrigin} from "@/lib/server/http";
const invoiceDraftEditSchema=successorCommands["invoice.saveDraft"].schema.omit({invoiceId:true});

export async function GET(_req:NextRequest,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
  try{
    const invoice=await teacherInvoiceDetail(db,user.id,id);
    return NextResponse.json(safeInvoice(invoice,true),{headers:{"Cache-Control":"no-store"}});
  }
  catch(error){return NextResponse.json({error:error instanceof TeacherBillingError?error.message:"Invoice unavailable"},{
    status:error instanceof TeacherBillingError?error.status:500,
  });}
}

function actionFailure(error:unknown) {
  return NextResponse.json({error:error instanceof InvoiceActionError?error.message:"Invoice action failed",code:error instanceof InvoiceActionError?error.code:"DATABASE_ERROR"},{
    status:error instanceof InvoiceActionError?error.status:500,
  });
}
export async function PUT(req:NextRequest,{params}:{params:Promise<{id:string}>}){
  if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
  const body=await req.json().catch(()=>null);
  const parsed=invoiceDraftEditSchema.safeParse(body);
  if(!parsed.success)
    return NextResponse.json({error:"Invalid draft invoice edit",code:"VALIDATION_ERROR"},{status:400});
  try{return NextResponse.json(await teacherInvoiceDraftUpdate(
    db,user.id,(await params).id,parsed.data as InvoiceDraftEdit));}
  catch(error){return actionFailure(error);}
}
export async function DELETE(req:NextRequest,{params}:{params:Promise<{id:string}>}){
  if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
  try{return NextResponse.json(await teacherInvoiceDelete(db,user.id,(await params).id));}
  catch(error){return actionFailure(error);}
}
