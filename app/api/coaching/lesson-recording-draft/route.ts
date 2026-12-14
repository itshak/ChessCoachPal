import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {recordingDraftRequestSchema} from "@/lib/lesson-recording-draft-contract";
import {teacherRecordingDraftRead,teacherRecordingDraftSave,teacherRecordingDraftDiscard,RecordingDraftError} from "@/lib/server/lesson-recording-draft";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({error:"Recording draft unavailable",code:"DRAFT_UNAVAILABLE"},{status:503,headers});
 const parsed=recordingDraftRequestSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Invalid recording draft",code:"VALIDATION_ERROR"},{status:400,headers});
 try{
  const a=parsed.data;
  return NextResponse.json(a.action==="read"?await teacherRecordingDraftRead(db,a.input):a.action==="save"?await teacherRecordingDraftSave(db,a.input):await teacherRecordingDraftDiscard(db,a.input),{headers});
 }catch(e){
  return NextResponse.json({error:e instanceof RecordingDraftError?e.message:"Recording draft unavailable",code:e instanceof RecordingDraftError?e.code:"DRAFT_UNAVAILABLE"},{status:e instanceof RecordingDraftError?e.status:503,headers});
 }
}
