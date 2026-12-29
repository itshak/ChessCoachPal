import {NextRequest,NextResponse} from "next/server";
import {browserApiOrigin} from "@/lib/server/http";
import {workspaceSchemaCandidateEnabled} from "@/lib/workspace-schema-candidate";
import {createClient} from "@/lib/supabase/server";
import {occurrenceRosterRequestSchema} from "@/lib/occurrence-roster-contract";
import {teacherOccurrenceRoster,OccurrenceRosterError} from "@/lib/server/occurrence-rosters";
const headers={"Cache-Control":"private, no-store"};
export async function POST(req:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!workspaceSchemaCandidateEnabled())return NextResponse.json({error:"Occurrence roster unavailable",code:"OCCURRENCE_ROSTER_UNAVAILABLE"},{status:503,headers});
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403,headers});
 const p=occurrenceRosterRequestSchema.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:"Invalid occurrence roster",code:"VALIDATION_ERROR"},{status:400,headers});
 try{return NextResponse.json(await teacherOccurrenceRoster(db,user.id,p.data),{headers});}
 catch(e){return NextResponse.json({error:e instanceof OccurrenceRosterError?e.message:"Occurrence roster unavailable",code:e instanceof OccurrenceRosterError?e.code:"DATABASE_ERROR"},{status:e instanceof OccurrenceRosterError?e.status:503,headers});}
}
