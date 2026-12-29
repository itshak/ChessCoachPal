import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {lichessImportRequestSchema,lichessSnapshotInputSchema} from "@/lib/lichess-import-contract";
import {teacherLichessImportPreview,teacherLichessImportCommit,teacherLichessSnapshotReplay,lichessImportAvailable} from "@/lib/server/lichess-study-import";
import {LichessConnectionError} from "@/lib/server/lichess-connections";

const headers={"Cache-Control":"private, no-store"};
function unavailable(){return NextResponse.json({error:"Study import is not available",code:"IMPORT_UNAVAILABLE"},{status:503,headers})}
function failure(e:unknown){return NextResponse.json({error:e instanceof LichessConnectionError?e.message:"Study import unavailable",
 code:e instanceof LichessConnectionError?e.code:"IMPORT_UNAVAILABLE"},{status:e instanceof LichessConnectionError?e.status:503,headers})}
export async function POST(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!lichessImportAvailable())return unavailable();
 const parsed=lichessImportRequestSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:"Invalid study import request",code:"VALIDATION_ERROR"},{status:400,headers});
 try{
  const {action,input}=parsed.data;
  const data=action==="preview"?await teacherLichessImportPreview(user.id,input):await teacherLichessImportCommit(db,input);
  return NextResponse.json(data,{headers});
 }catch(e){return failure(e)}
}
export async function GET(request:NextRequest){
 const db=await createClient(),{data:{user}}=await db.auth.getUser();
 if(!user)return NextResponse.json({error:"Unauthorized"},{status:401,headers});
 if(!lichessImportAvailable())return unavailable();
 const params=request.nextUrl.searchParams,raw=params.get("contentRevision");
 if(params.size!==2||params.getAll("materialId").length!==1||params.getAll("contentRevision").length!==1||!raw||!/^[1-9]\d*$/.test(raw))
  return NextResponse.json({error:"Invalid snapshot request",code:"VALIDATION_ERROR"},{status:400,headers});
 const parsed=lichessSnapshotInputSchema.safeParse({materialId:params.get("materialId"),contentRevision:Number(raw)});
 if(!parsed.success)return NextResponse.json({error:"Invalid snapshot request",code:"VALIDATION_ERROR"},{status:400,headers});
 try{return NextResponse.json(await teacherLichessSnapshotReplay(user.id,parsed.data,"browser"),{headers})}catch(e){return failure(e)}
}
