// Only a disposable loopback database may be used. Never point at production.
import assert from "node:assert/strict";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {createServerClient,parseCookieHeader,serializeCookieHeader} from "@supabase/ssr";
import {handleRequest} from "../../build/mcp/handler.mjs";
const dbUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(dbUrl,"http://127.0.0.1:18439");
assert.equal(process.env.CCP_SYNTHETIC_REHEARSAL,"1");
const proxy=process.env.CCP_SYNTHETIC_PROXY_URL;
assert.ok(!proxy||["http://127.0.0.1:18440","http://localhost:18440"].includes(proxy));
const origin=proxy??"https://chesscoachpal.example";
process.env.MCP_PUBLIC_ORIGIN=origin;
const admin=createClient(dbUrl,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const cookieMap=new Map();
const browser=createServerClient(dbUrl,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{
 ...(proxy&&!process.env.CCP_SYNTHETIC_FULL_WEB?{cookieOptions:{name:"sb-gateway-auth-token"}}:{}),
 cookies:{getAll:()=>Array.from(cookieMap,([name,value])=>({name,value})),setAll(values){for(const {name,value} of values)cookieMap.set(name,value);}}
});
const email="synthetic-"+randomUUID()+"@example.invalid";
const password=randomBytes(32).toString("base64url");
function cookieHeader(){return Array.from(cookieMap,([n,v])=>serializeCookieHeader(n,v,{}).split(";")[0]).join("; ");}
function updateCookies(response){for(const h of response.headers.getSetCookie()){for(const {name,value} of parseCookieHeader(h.split(";")[0]))cookieMap.set(name,value);}}
async function req(path,opts={}){return proxy?fetch(origin+path,{...opts,redirect:"manual"}):handleRequest(new Request(origin+path,opts));}
async function form(path,fields,headers={}){return req(path,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded",...headers},body:new URLSearchParams(fields)});}
let id;
try{
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
 assert.equal(created.error,null,"synthetic create identity");
 id=created.data.user.id;
 const profile=await admin.from("teachers").insert({id,email,display_name:"Synthetic standalone",preferred_locale:"en",onboarding_tour_completed_at:new Date().toISOString()});
 assert.equal(profile.error,null,"synthetic profile");
 if(process.env.CCP_SYNTHETIC_FULL_WEB!=="1"){
  const signed=await browser.auth.signInWithPassword({email,password});
  assert.equal(signed.error,null,"browser sign-in");
  assert.ok(cookieMap.size);
 }
 if(!proxy){const ready=await req("/health/ready"); assert.equal(ready.status,200,"dependency readiness");}
 const browserMode=process.env.CCP_SYNTHETIC_BROWSER==="1";
 const redirect=browserMode?origin+"/oauth/synthetic-callback":"http://127.0.0.1:18999/callback";
 const registration=await req("/oauth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_name:"Synthetic runtime",redirect_uris:[redirect],token_endpoint_auth_method:"none"})});
 assert.equal(registration.status,201,"register");
 const {client_id}=await registration.json();
 const verifier=randomBytes(48).toString("base64url");
 const fields={client_id,redirect_uri:redirect,response_type:"code",resource:origin+"/mcp",code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url"),state:"synthetic-state-123",scope:"coach:read coach:write"};
 let code;
 if(browserMode){
  assert.ok(proxy,"browser must use synthetic proxy");
  const {chromium}=await import("@playwright/test");
  const browser=await chromium.launch({headless:true,executablePath:process.env.CCP_SYNTHETIC_CHROMIUM});
  try{
   const context=await browser.newContext();
   const page=await context.newPage();
   if(process.env.CCP_SYNTHETIC_FULL_WEB==="1"){
    await page.goto(origin+"/login");
    await page.locator('form input[type="email"]').fill(email);
    await page.locator('form input[type="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL("**/dashboard",{timeout:20000});
    console.log("browser consent actual Web login complete");
   }else{
    await context.addCookies(Array.from(cookieMap,([name,value])=>({name,value:encodeURIComponent(value),url:origin})));
    await page.goto(origin+"/health");
    await page.evaluate(async()=>{await navigator.serviceWorker.register("/sw.js",{scope:"/"});await navigator.serviceWorker.ready;});
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    console.log("browser consent service worker active");
   }
   page.on("request",r=>{if(new URL(r.url()).pathname==="/oauth/authorize"&&r.method()==="POST")console.log("browser consent POST",JSON.stringify({origin:r.headers().origin,contentType:r.headers()["content-type"]}));});
   page.on("response",r=>{if(new URL(r.url()).pathname==="/oauth/authorize")console.log("browser consent response",r.request().method(),r.status(),Boolean(r.headers().location));});
   await page.goto(origin+"/oauth/authorize?"+new URLSearchParams(fields));
   assert.equal(await page.locator("button[value=approve]").isEnabled(),true,"browser signed consent");
   console.log("browser consent csrf cookie exists",(await context.cookies(origin+"/oauth/authorize")).some(x=>x.name==="agent_oauth_consent_csrf"));
   await page.locator("button[value=approve]").click();
   try{await page.waitForURL(u=>u.pathname==="/oauth/synthetic-callback"&&u.searchParams.has("code"),{waitUntil:"commit",timeout:10000});}
   catch(e){console.log("browser consent final heading",await page.locator("h1").first().textContent().catch(()=>null));throw e;}
   code=new URL(page.url()).searchParams.get("code");
  }finally{await browser.close();}
 }else{
  const consent=await req("/oauth/authorize?"+new URLSearchParams(fields),{headers:{cookie:cookieHeader()}});
  assert.equal(consent.status,200,"consent GET");
  updateCookies(consent);
  const html=await consent.text();
  const csrf=html.match(/name="csrf" value="([^"]+)"/)?.[1]; assert.ok(csrf);
  const forbidden=await form("/oauth/authorize",{...fields,csrf,decision:"approve"},{cookie:cookieHeader(),origin:"https://foreign.example"});
  assert.equal(forbidden.status,403,"foreign consent denied");
  const decision=await form("/oauth/authorize",{...fields,csrf,decision:"approve"},{cookie:cookieHeader(),origin});
  assert.equal(decision.status,303,"consent POST");
  code=new URL(decision.headers.get("location")).searchParams.get("code");
 }
 assert.ok(code);
 const tokenFields={client_id,redirect_uri:redirect,resource:fields.resource,grant_type:"authorization_code",code,code_verifier:verifier};
 const wrong=await form("/oauth/token",{...tokenFields,code_verifier:"A".repeat(64)});
 assert.equal(wrong.status,400,"wrong PKCE");
 const exchange=await form("/oauth/token",tokenFields);assert.equal(exchange.status,200,"exchange");
 const tokens=await exchange.json();
 assert.equal((await form("/oauth/token",tokenFields)).status,400,"replayed code");
 async function rpc(method,params={},access=tokens.access_token){
  const response=await req("/mcp",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+access},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
  assert.equal(response.status,200,method);
  return (await response.json()).result;
 }
 assert.equal((await rpc("initialize")).protocolVersion,"2025-06-18");
 const list=await rpc("tools/list");assert.ok(list.tools.length>200);
 const name="Synthetic student "+randomUUID();
 const mutation=await rpc("tools/call",{name:"ccp_students_create",arguments:{name,idempotencyKey:randomUUID()}});
 assert.equal(mutation.isError,false,"student write");
 const read=await admin.from("students").select("id,name").eq("name",name).maybeSingle();
 assert.equal(read.error,null);assert.equal(read.data?.name,name,"DB readback");
 const search=await rpc("tools/call",{name:"ccp_students_search",arguments:{query:name}});
 assert.equal(search.isError,false,"student search");assert.ok(JSON.stringify(search.structuredContent).includes(name),"student readback MCP");
 const refreshed=await form("/oauth/token",{grant_type:"refresh_token",client_id,resource:fields.resource,refresh_token:tokens.refresh_token});
 assert.equal(refreshed.status,200,"refresh");
 const newTokens=await refreshed.json();await rpc("ping",{},newTokens.access_token);
 assert.equal((await form("/oauth/revoke",{client_id,token:newTokens.access_token,token_type_hint:"access_token"})).status,200,"revoke");
 const rejected=await req("/mcp",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+newTokens.access_token},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"ping"})});
 assert.equal(rejected.status,401,"revoked grant");
 console.log(JSON.stringify({runtime:process.versions.bun?"Bun "+process.versions.bun:"Node "+process.versions.node,transport:proxy?"traefik-http":"in-process",registered:true,consent:true,pkce:true,replayDenied:true,tools:list.tools.length,writeReadback:true,refresh:true,revoke:true}));
}finally{
 if(id)await admin.auth.admin.deleteUser(id);
}
