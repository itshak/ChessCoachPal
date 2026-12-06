import {backupImportPreviewSchema,backupImportApplySchema} from "@/lib/data-transfer";
import {NextRequest,NextResponse} from "next/server";
import {browserApiOrigin} from "@/lib/server/http";
import {createClient} from "@/lib/supabase/server";
import {
 teacherImportApply,teacherImportPreview,TeacherTransferError,
} from "@/lib/server/teacher-transfer-service";

function failure(error:unknown){
 return NextResponse.json({
   error:error instanceof TeacherTransferError?error.message:"Import failed",
   ...(error instanceof TeacherTransferError?{code:error.code}:{}),
 },{
   status:error instanceof TeacherTransferError?error.status:500,
   headers:{"Cache-Control":"no-store"},
 });
}
function invalid(){
 return NextResponse.json({code:"VALIDATION_ERROR",error:"Review the exact backup payload and required confirmation fields."},
  {status:400,headers:{"Cache-Control":"no-store"}});
}
/** The signed-in website and MCP use the same non-mutating SHA-256 preview. */
export async function PUT(req:NextRequest){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const parsed=backupImportPreviewSchema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return invalid();
 const body=parsed.data;
 try{
   const preview=teacherImportPreview(body.payload,user.id);
   return NextResponse.json(preview,{headers:{"Cache-Control":"no-store"}});
 }catch(error){return failure(error);}
}
/** Refuse unreviewed direct writes, including old raw-backup POSTs. */
export async function POST(req:NextRequest){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const parsed=backupImportApplySchema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return invalid();
 const body=parsed.data;
 try{
   return NextResponse.json(
     await teacherImportApply(db,user.id,body.payload,body.expectedSha256),
     {headers:{"Cache-Control":"no-store"}},
   );
 }catch(error){return failure(error);}
}
