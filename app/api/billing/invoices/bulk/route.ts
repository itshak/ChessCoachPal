import {bulkInvoicePreviewSchema,bulkInvoiceCommitSchema} from "@/lib/billing-bulk-contract";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {
 teacherBillingBulk,teacherBillingBulkPreview,
} from "@/lib/server/teacher-billing-operations";
async function teacher(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 return user?{db,id:user.id,email:user.email}:null;
}
function failure(error:unknown){
 return NextResponse.json({error:error instanceof Error?error.message:"Billing operation unavailable"},{status:500});
}
import {browserApiOrigin,requestOrigin} from "@/lib/server/http";
export async function POST(req:NextRequest){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const auth=await teacher();if(!auth)return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await req.json().catch(()=>null);
 if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"Invalid JSON"},{status:400});
 const invalid=()=>NextResponse.json({code:"VALIDATION_ERROR",error:"Review the exact invoice batch and confirm the required fields."},{status:400,headers:{"Cache-Control":"no-store"}});
 if(body.action==="preview"){
   const input=Object.fromEntries(Object.entries(body).filter(([key])=>key!=="action"));
   const parsed=bulkInvoicePreviewSchema.safeParse(input);
   if(!parsed.success)return invalid();
   return teacherBillingBulkPreview(auth.db,auth.id,parsed.data.ids,parsed.data.includeRecipients);
 }
 const parsed=bulkInvoiceCommitSchema.safeParse(body);
 if(!parsed.success)return invalid();
 const {ids,action,confirmedEmail,previewDigest}=parsed.data;
 try{return await teacherBillingBulk(auth.db,auth.id,auth.email,requestOrigin(req),{ids,action,confirmedEmail,previewDigest});}
 catch(error){return failure(error);}
}
