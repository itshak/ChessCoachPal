import "server-only";
import * as transport from "@/lib/server/mcp-http/transport";
import * as authorization from "@/lib/server/mcp-http/authorize";
import * as registration from "@/lib/server/mcp-http/register";
import * as token from "@/lib/server/mcp-http/token";
import * as revocation from "@/lib/server/mcp-http/revoke";
import * as protectedResource from "@/lib/server/mcp-http/protected-resource";
import * as authorizationServer from "@/lib/server/mcp-http/authorization-server";
import {createServiceClient} from "@/lib/supabase/service-client";
import {encryptSession,oauthOrigin} from "@/lib/server/agent-oauth-core";
import {LIBRARY_REVIEW_LIMIT} from "@/lib/material-library-review-contract";

export const MAX_HTTP_BODY_BYTES=LIBRARY_REVIEW_LIMIT+16*1024;

type Handler=(req:Request)=>Response|Promise<Response>;
const routes:Readonly<Record<string,Readonly<Record<string,Handler>>>>={
  "/mcp":{POST:transport.POST,GET:transport.GET,DELETE:transport.DELETE},
  "/oauth/authorize":{GET:authorization.GET,POST:authorization.POST},
  "/oauth/register":{POST:registration.POST},
  "/oauth/token":{POST:token.POST},
  "/oauth/revoke":{POST:revocation.POST},
  "/.well-known/oauth-protected-resource":{GET:protectedResource.GET},
  "/.well-known/oauth-protected-resource/mcp":{GET:protectedResource.GET},
  "/.well-known/oauth-authorization-server":{GET:authorizationServer.GET},
};
const noStore={"Cache-Control":"no-store"};
export function checkRuntimeConfiguration(){
  oauthOrigin();
  for(const key of ["NEXT_PUBLIC_SUPABASE_URL","NEXT_PUBLIC_SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","MCP_SESSION_ENCRYPTION_KEY"]){
    if(!process.env[key])throw new Error("MCP required runtime configuration missing: "+key);
  }
  // Validate the key format without accessing a real session or logging secrets.
  encryptSession({access_token:"readiness",refresh_token:"readiness"});
}
async function readiness(){
  try{
    checkRuntimeConfiguration();
    const signal=AbortSignal.timeout(4000);
    const url=new URL("/auth/v1/health",process.env.NEXT_PUBLIC_SUPABASE_URL!);
    const [auth,db]=await Promise.all([
      fetch(url,{headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!},signal,redirect:"error"}),
      createServiceClient().from("agent_oauth_clients").select("id",{head:true}).limit(0).abortSignal(signal),
    ]);
    await auth.body?.cancel();
    if(!auth.ok||db.error)throw new Error("Dependency unavailable");
    return Response.json({status:"ready"},{headers:noStore});
  }catch{return Response.json({status:"not_ready"},{status:503,headers:noStore});}
}
export async function handleRequest(req:Request):Promise<Response>{
  try{
    const path=new URL(req.url).pathname;
    if(path==="/health/live"&&req.method==="GET")return Response.json({status:"alive"},{headers:noStore});
    if(path==="/health/ready"&&req.method==="GET")return readiness();
    // Exact path match only. No catch-all business API or Web reverse proxy.
    const methods=Object.hasOwn(routes,path)?routes[path]:undefined;
    if(!methods)return Response.json({error:"not_found"},{status:404,headers:noStore});
    const handler=Object.hasOwn(methods,req.method)?methods[req.method]:undefined;
    if(!handler)return new Response(null,{status:405,headers:{...noStore,Allow:path==="/mcp"?"POST":Object.keys(methods).join(", ")}});
    const response=await handler(req);
    response.headers.set("X-Content-Type-Options","nosniff");
    // Supabase session updates and OAuth responses may never be cached.
    if(!path.startsWith("/.well-known/"))response.headers.set("Cache-Control","no-store");
    return response;
  }catch{
    return Response.json({error:"server_unavailable"},{status:503,headers:noStore});
  }
}
