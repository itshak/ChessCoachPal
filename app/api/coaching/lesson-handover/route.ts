import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {lessonHandoverRequestSchema} from "@/lib/lesson-handover-contract";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {teacherLessonHandoverRead,teacherLessonHandoverSave,teacherLessonHandoverAcknowledge,LessonHandoverError} from "@/lib/server/lesson-handover";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({error:"Lesson handover is unavailable",code:"HANDOVER_UNAVAILABLE"},{status:503,headers});
 const parsed=lessonHandoverRequestSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Invalid handover request",code:"VALIDATION_ERROR"},{status:400,headers});
 try{
  const a=parsed.data;
  const result=a.action==="read"?await teacherLessonHandoverRead(db,a.input):a.action==="save"?await teacherLessonHandoverSave(db,a.input):await teacherLessonHandoverAcknowledge(db,a.input);
  return NextResponse.json(result,{headers});
 }catch(e){
  return NextResponse.json({error:e instanceof LessonHandoverError?e.message:"Lesson handover unavailable",code:e instanceof LessonHandoverError?e.code:"HANDOVER_UNAVAILABLE"},{status:e instanceof LessonHandoverError?e.status:503,headers});
 }
}
