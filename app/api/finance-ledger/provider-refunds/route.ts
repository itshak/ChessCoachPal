import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {browserApiOrigin} from "@/lib/server/http";
import {providerRefundPreview,providerRefundCommit,providerRefundList} from "@/lib/server/successor-provider-refund";
import {SuccessorCommandError} from "@/lib/server/coaching-successor-service";
export async function POST(req:NextRequest){
 const headers={"Cache-Control":"no-store"};
 if(req.headers.get("origin")!==browserApiOrigin(req))return NextResponse.json({error:"Forbidden"},{status:403,headers});
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 const raw=await req.json().catch(()=>null);
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return NextResponse.json({error:"Invalid input"},{status:400,headers});
 const {operation,...input}=raw;
 try{
  if(operation==="list")return NextResponse.json(await providerRefundList(db,user.id,input),{headers});
  if(operation==="preview")return NextResponse.json(await providerRefundPreview(db,user.id,input),{headers});
  if(operation==="commit")return NextResponse.json(await providerRefundCommit(db,user.id,input),{headers});
  return NextResponse.json({error:"Unknown refund operation"},{status:400,headers});
 }catch(e){
  if(e instanceof SuccessorCommandError)return NextResponse.json({code:e.code,error:e.message},{status:e.status,headers});
  return NextResponse.json({error:"Refund reconciliation unavailable"},{status:503,headers});
 }
}
