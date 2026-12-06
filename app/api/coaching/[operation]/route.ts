import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {browserApiOrigin} from "@/lib/server/http";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};

/** Identical root-object input and owner JWT to named delegated MCP tools.
 * Read-only previews also use POST to keep private data out of URLs. */
export async function POST(req:NextRequest,{params}:{params:Promise<{operation:string}>}){
 if(req.headers.get("origin")!==browserApiOrigin(req))
  return NextResponse.json({code:"FORBIDDEN",error:"Forbidden"},{status:403,headers});
 const db=await createClient(),{data:{user},error:authError}=await db.auth.getUser();
 if(authError||!user)return NextResponse.json({code:"UNAUTHORIZED",error:"Unauthorized"},{status:401,headers});
 const {operation}=await params;
 try{
  return NextResponse.json(await coachingSuccessorCall(db,operation,await req.json().catch(()=>null)),{headers});
 }catch(error){
  if(error instanceof SuccessorCommandError)
   return NextResponse.json({code:error.code,error:error.message},{status:error.status,headers});
  return NextResponse.json({code:"DATABASE_ERROR",error:"Coaching operation unavailable"},{status:503,headers});
 }
}
