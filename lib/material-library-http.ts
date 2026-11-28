import "server-only";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {browserApiOrigin} from "@/lib/server/http";
import {materialLibraryByRoute} from "@/lib/material-library-operations";
import {LIBRARY_REVIEW_LIMIT} from "@/lib/material-library-review-contract";
import {dispatchMaterialLibrary} from "@/lib/server/material-library-dispatch";
function json(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
function reject(code:string,status:number){return json({ok:false,error:{code,message:code}},status);}
const statusByCode:Record<string,number>={UNAUTHENTICATED:401,FORBIDDEN:403,NOT_FOUND:404,INVALID_INPUT:400,
 CONFIRMATION_REQUIRED:400,LIMIT_EXCEEDED:413,RETRYABLE_CONFLICT:503};
const booleans=new Set(["includeArchived","descendants","includeArchivedCollection","confirmed"]);
function queryInput(req:NextRequest){
 const out:Record<string,unknown>=Object.create(null);
 for(const [key,value] of req.nextUrl.searchParams){
  if(Object.hasOwn(out,key))throw Error("duplicate");
  if(booleans.has(key)){
   if(value!=="true"&&value!=="false")throw Error("boolean");
   out[key]=value==="true";
  }else if(key==="limit"){
   if(!/^[1-9][0-9]{0,2}$/.test(value))throw Error("limit");
   out[key]=Number(value);
  }else if(key==="parentId"&&value==="null")out[key]=null;
  else out[key]=value;
 }
 return out;
}
async function boundedBody(req:NextRequest){
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return {error:"INVALID_INPUT"};
 if(Number(req.headers.get("content-length")??0)>LIBRARY_REVIEW_LIMIT)return {error:"LIMIT_EXCEEDED"};
 const reader=req.body?.getReader();if(!reader)return {error:"INVALID_INPUT"};
 const chunks:Buffer[]=[];let size=0;
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  size+=value.byteLength;
  if(size>LIBRARY_REVIEW_LIMIT){await reader.cancel();return {error:"LIMIT_EXCEEDED"};}
  chunks.push(Buffer.from(value));
 }
 try{return {input:JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown};}
 catch{return {error:"INVALID_INPUT"};}
}
export async function handleMaterialLibrary(request:NextRequest,dispatch:typeof dispatchMaterialLibrary){
 const op=materialLibraryByRoute.get(request.method+" "+request.nextUrl.pathname);
 if(!op)return reject("NOT_FOUND",404);
 try{
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return reject("UNAUTHENTICATED",401);
  // Cookie-only teacher surface, not the delegated bearer endpoint.
  if(request.method!=="GET"){
   const origin=request.headers.get("origin");
   if(origin!==browserApiOrigin(request))return reject("FORBIDDEN",403);
  }
  let input:unknown;
  if(request.method==="GET"){
   try{input=queryInput(request);}catch{return reject("INVALID_INPUT",400);}
  }else{
   const body=await boundedBody(request);
   if(body.error)return reject(body.error,body.error==="LIMIT_EXCEEDED"?413:400);
   input=body.input;
  }
  const result=await dispatch({db,teacherId:user.id,scopes:["coach:read","coach:write"]},op.name,input);
  return json(result,result.ok?200:statusByCode[result.error.code]??409);
 }catch{return reject("RETRYABLE_CONFLICT",503);}
}
