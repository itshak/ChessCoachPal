import {randomUUID} from "node:crypto";
import {NextRequest} from "next/server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {afterEach,expect,it,vi} from "vitest";

vi.mock("@/lib/supabase/server",()=>({
  createClient:async()=>({auth:{getUser:async()=>({data:{user:{id:"fixture"}}})}}),
}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules()});

it.each([false,true])("gates custom rating validation and MCP discovery together (candidate %s)",async enabled=>{
  vi.stubEnv("CI","true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
  vi.stubEnv("CCP_WORKSPACE_SCHEMA_CANDIDATE",String(enabled));
  const {POST}=await import("@/app/api/students/custom-ratings/route");
  const {exposedTools,toolScopeByName,runTool}=await import("@/lib/server/agent-tools");
  const response=await POST(new NextRequest("http://localhost/api/students/custom-ratings",{method:"POST",body:"{}"}));
  expect(response.status).toBe(enabled?400:503);
  expect(response.headers.get("cache-control")).toContain("no-store");
  for(const [name,scope] of [
    ["ccp_student_custom_ratings_read","coach:read"],
    ["ccp_student_custom_rating_source_create","coach:write"],
    ["ccp_student_custom_rating_record","coach:write"],
  ]){
    expect(exposedTools.some(t=>t.name===name)).toBe(enabled);
    expect(toolScopeByName.get(name)).toBe(enabled?scope:undefined);
    const result=await runTool({} as SupabaseClient,randomUUID(),name,{},["coach:read"],"test");
    expect(result).toMatchObject({error:{code:!enabled?"NOT_FOUND":scope==="coach:write"?"FORBIDDEN":"VALIDATION_ERROR"}});
  }
},15000);
