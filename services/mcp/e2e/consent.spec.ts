import {createHash,randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "../../../e2e/helpers/isolated-teacher";

test("standalone signed browser consent diagnosis",async({page,request,isolatedTeacher})=>{
  const origin="http://localhost:3000",redirect=origin+"/oauth/synthetic-callback";
  const verifier=randomUUID()+randomUUID();
  const registration=await request.post("/oauth/register",{data:{
    client_name:"Independent consent fixture",redirect_uris:[redirect],token_endpoint_auth_method:"none",
  }});
  expect(registration.status()).toBe(201);
  const {client_id}=await registration.json();
  await page.goto("/login");
  await page.locator('form input[type="email"]').fill(isolatedTeacher.email);
  await page.locator('form input[type="password"]').fill(isolatedTeacher.password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/dashboard",{timeout:20_000});
  const qs=new URLSearchParams({client_id,redirect_uri:redirect,response_type:"code",
    resource:origin+"/mcp",code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url"),
    state:"standalone-consent-"+randomUUID(),scope:"coach:read coach:write"});
  const response=await page.goto("/oauth/authorize?"+qs);
  expect(response?.status()).toBe(200);
  const cookies=await page.context().cookies(origin+"/oauth/authorize");
  expect(cookies.some(c=>c.name==="agent_oauth_consent_csrf")).toBe(true);
  const submit=page.getByRole("button",{name:"Authorize",exact:true});
  await expect(submit).toBeEnabled();
  const [post]=await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname==="/oauth/authorize"&&r.request().method()==="POST"),
    submit.click(),
  ]);
  const headers=await post.request().allHeaders();
  const location=post.headers().location;
  // Diagnostics are booleans and status only; do not print cookie/token/code/URL.
  console.log("Standalone consent",JSON.stringify({status:post.status(),sameOrigin:headers.origin===origin,
    formEncoded:headers["content-type"]?.startsWith("application/x-www-form-urlencoded")??false,
    csrfCookie:headers.cookie?.includes("agent_oauth_consent_csrf=")??false,
    redirectToCallback:location?new URL(location,origin).pathname==="/oauth/synthetic-callback":false}));
  if(post.status()!==303){
    const html=await post.text();
    const heading=html.match(/<h1>([^<]*)<\/h1>/)?.[1];
    throw new Error("Consent rejected: HTTP "+post.status()+"; "+(heading??"no heading"));
  }
  await page.waitForURL(u=>u.pathname==="/oauth/synthetic-callback"&&u.searchParams.has("code"),{waitUntil:"commit",timeout:20_000});
  const code=new URL(page.url()).searchParams.get("code");
  expect(code).toBeTruthy();
  const token=await request.post("/oauth/token",{form:{grant_type:"authorization_code",client_id,redirect_uri:redirect,
    code:code!,code_verifier:verifier,resource:origin+"/mcp"}});
  expect(token.status()).toBe(200);
});
