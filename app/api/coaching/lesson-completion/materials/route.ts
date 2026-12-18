import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {multiMaterialPreviewInput,multiMaterialCommitInput} from "@/lib/server/lesson-multiple-materials-contract";
import {teacherMultiMaterialPreview,teacherMultiMaterialCommit} from "@/lib/server/lesson-multiple-materials";
import {NextRequest,NextResponse} from "next/server";
import {browserApiOrigin} from "@/lib/server/http";
import {createClient} from "@/lib/supabase/server";
import {DailyCloseError} from "@/lib/server/daily-lesson-close";
const headers={"Cache-Control":"private, no-store"};
const invalid=()=>NextResponse.json({code:"VALIDATION_ERROR",error:"Invalid reviewed lesson completion"},{status:400,headers});
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({code:"MULTI_MATERIAL_UNAVAILABLE",error:"Multiple-material recording unavailable"},{status:503,headers});
 if(request.headers.get("origin")!==browserApiOrigin(request))return NextResponse.json({error:"Forbidden"},{status:403,headers});
 const body:unknown=await request.json().catch(()=>null);
 if(!body||typeof body!=="object"||Array.isArray(body))return invalid();
 const {action,...input}=body as Record<string,unknown>;
 try{
    if (action === "previewMaterials" || action === "commitMaterials") {
      if(!workspaceSchemaCandidateEnabled())return NextResponse.json({code:"MULTI_MATERIAL_UNAVAILABLE",error:"Multiple-material recording unavailable"},{status:503,headers});
      if(action==="previewMaterials"){
        const parsed=multiMaterialPreviewInput.safeParse(input);if(!parsed.success)return invalid();
        return NextResponse.json(await teacherMultiMaterialPreview(db,user.id,parsed.data),{headers});
      }
      const parsed=multiMaterialCommitInput.safeParse(input);if(!parsed.success)return invalid();
      return NextResponse.json(await teacherMultiMaterialCommit(db,parsed.data),{headers});
    }
  return invalid();
 }catch(error){
  return NextResponse.json({code:error instanceof DailyCloseError?error.code:"DATABASE_ERROR",error:error instanceof DailyCloseError?error.message:"Unable to verify exact lesson completion"},{status:error instanceof DailyCloseError?error.status:503,headers});
 }
}
