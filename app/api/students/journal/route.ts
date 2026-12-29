import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {studentJournalRequestSchema} from "@/lib/student-journal-contract";
import {teacherStudentJournalRead,teacherStudentJournalWrite,StudentJournalError} from "@/lib/server/student-journal";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({error:"Student journal unavailable",code:"JOURNAL_UNAVAILABLE"},{status:503,headers});
 const parsed=studentJournalRequestSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Invalid journal request",code:"VALIDATION_ERROR"},{status:400,headers});
 try{
  const a=parsed.data;
  return NextResponse.json(a.action==="read"?await teacherStudentJournalRead(db,a.input):await teacherStudentJournalWrite(db,a.input),{headers});
 }catch(e){
  return NextResponse.json({error:e instanceof StudentJournalError?e.message:"Student journal unavailable",code:e instanceof StudentJournalError?e.code:"JOURNAL_UNAVAILABLE"},{status:e instanceof StudentJournalError?e.status:503,headers});
 }
}
