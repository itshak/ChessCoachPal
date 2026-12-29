import {randomUUID} from "node:crypto";
import {NextRequest} from "next/server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {afterEach,expect,it,vi} from "vitest";

vi.mock("@/lib/supabase/server",()=>({
  createClient:async()=>({auth:{getUser:async()=>({data:{user:{id:"fixture"}}})}}),
}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules()});

it("exposes current custom rating validation and MCP discovery together",async()=>{
  vi.stubEnv("CI","false");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.invalid");
  const {POST}=await import("@/app/api/students/custom-ratings/route");
  const {exposedTools,toolScopeByName,runTool}=await import("@/lib/server/agent-tools");
  const response=await POST(new NextRequest("http://localhost/api/students/custom-ratings",{method:"POST",body:"{}"}));
  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toContain("no-store");
  for(const [name,scope] of [
    ["ccp_student_custom_ratings_read","coach:read"],
    ["ccp_student_custom_rating_source_create","coach:write"],
    ["ccp_student_custom_rating_record","coach:write"],
  ]){
    expect(exposedTools.some(t=>t.name===name)).toBe(true);
    expect(toolScopeByName.get(name)).toBe(scope);
    const result=await runTool({} as SupabaseClient,randomUUID(),name,{},["coach:read"],"test");
    expect(result).toMatchObject({error:{code:scope==="coach:write"?"FORBIDDEN":"VALIDATION_ERROR"}});
  }
},15000);
