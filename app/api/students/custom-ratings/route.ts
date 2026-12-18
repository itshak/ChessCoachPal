import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {customRatingRequestSchema} from "@/lib/custom-rating-contract";
import {teacherCustomRatingRead,teacherCustomRatingCreate,teacherCustomRatingRecord,CustomRatingError} from "@/lib/server/student-custom-ratings";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({error:"Custom ratings unavailable",code:"RATINGS_UNAVAILABLE"},{status:503,headers});
 const parsed=customRatingRequestSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Invalid custom rating request"},{status:400,headers});
 try{
  const a=parsed.data;
  return NextResponse.json(a.action==="read"?await teacherCustomRatingRead(db,user.id,a.input):a.action==="create"?await teacherCustomRatingCreate(db,a.input):await teacherCustomRatingRecord(db,user.id,a.input),{headers});
 }catch(e){return NextResponse.json({error:e instanceof CustomRatingError?e.message:"Custom ratings unavailable",code:e instanceof CustomRatingError?e.code:"RATINGS_UNAVAILABLE"},{status:e instanceof CustomRatingError?e.status:503,headers});}
}
