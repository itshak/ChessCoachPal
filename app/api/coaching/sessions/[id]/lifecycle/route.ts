import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {browserApiOrigin} from "@/lib/server/http";
import {coachingSuccessorCall,SuccessorCommandError} from "@/lib/server/coaching-successor-service";
type Context={params:Promise<{id:string}>};
export async function PATCH(req:NextRequest,{params}:Context){
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403});
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
 const body=await req.json().catch(()=>null);
 if(!body||typeof body!=="object"||Array.isArray(body)||"sessionId" in body)return NextResponse.json({error:"Invalid reviewed session command"},{status:400});
 const {operation,...input}=body;
 if(operation!=="lesson.observe"&&operation!=="session.reschedule")return NextResponse.json({error:"Invalid reviewed session operation"},{status:400});
 try{return NextResponse.json(await coachingSuccessorCall(db,operation,{...input,sessionId:(await params).id}),{headers:{"Cache-Control":"no-store"}});}
 catch(error){return NextResponse.json({code:error instanceof SuccessorCommandError?error.code:"DATABASE_ERROR",error:error instanceof SuccessorCommandError?error.message:"Unable to update teaching session"},{status:error instanceof SuccessorCommandError?error.status:503});}
}
