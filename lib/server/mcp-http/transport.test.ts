import {beforeEach,describe,expect,it,vi} from "vitest";
import {boundedBody} from "./bounded-body";
const mocks=vi.hoisted(()=>({authorizeBearer:vi.fn(),runTool:vi.fn()}));
vi.mock("@/lib/server/agent-oauth",()=>({
 authorizeBearer:mocks.authorizeBearer,
 clientById:vi.fn(),cookieTeacher:vi.fn(),createAuthorizationCode:vi.fn(),
 exchangeCode:vi.fn(),refreshGrant:vi.fn(),
}));
vi.mock("@/lib/server/agent-tools",()=>({
 exposedTools:[{name:"test_read"},{name:"test_write"}],
 toolScopeByName:new Map([["test_read","coach:read"],["test_write","coach:write"]]),
 runTool:mocks.runTool,
}));
import {handleRequest} from "@/services/mcp/handler";
import {LIBRARY_REVIEW_LIMIT} from "@/lib/material-library-review-contract";
const origin="https://chesscoachpal.example";
const auth={db:{},teacherId:"teacher",clientId:"client",scopes:["coach:read"]};
function rpc(method:string,params:unknown={},headers:Record<string,string>={}){
 return new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer synthetic",...headers},
 body:JSON.stringify({jsonrpc:"2.0",id:7,method,params})});
}
beforeEach(()=>{
 vi.stubEnv("MCP_PUBLIC_ORIGIN",origin);
 mocks.authorizeBearer.mockReset().mockResolvedValue(auth);
 mocks.runTool.mockReset().mockResolvedValue({data:{receipt:"ok"}});
});
describe("standalone Fetch MCP transport",()=>{
 it("advertises both exact metadata paths and issuer independently of Web",async()=>{
  for(const path of ["/.well-known/oauth-protected-resource","/.well-known/oauth-protected-resource/mcp"]){
   const response=await handleRequest(new Request(origin+path));
   expect(response.status).toBe(200);
   expect((await response.json()).resource).toBe(origin+"/mcp");
  }
  const response=await handleRequest(new Request(origin+"/.well-known/oauth-authorization-server"));
  expect((await response.json()).token_endpoint).toBe(origin+"/oauth/token");
  expect((await handleRequest(new Request(origin+"/mcp-other"))).status).toBe(404);
  expect((await handleRequest(new Request(origin+"/oauth/synthetic-callback"))).status).toBe(404);
 });
 it("denies wrong origins and missing grants before dispatch",async()=>{
  expect((await handleRequest(rpc("ping",{}, {origin:"https://foreign.example"}))).status).toBe(403);
  expect(mocks.authorizeBearer).not.toHaveBeenCalled();
  mocks.authorizeBearer.mockResolvedValueOnce(null);
  const denied=await handleRequest(rpc("ping"));
  expect(denied.status).toBe(401);
  expect(denied.headers.get("WWW-Authenticate")).toContain(origin+"/.well-known/oauth-protected-resource");
  expect(denied.headers.get("Cache-Control")).toBe("no-store");
  expect(mocks.runTool).not.toHaveBeenCalled();
 });
 it("preserves initialize/list/call/notification/method behavior",async()=>{
  const init=await handleRequest(rpc("initialize"));
  expect((await init.json()).result.protocolVersion).toBe("2025-06-18");
  const list=await handleRequest(rpc("tools/list"));
  expect((await list.json()).result.tools).toEqual([{name:"test_read"}]);
  const call=await handleRequest(rpc("tools/call",{name:"test_read",arguments:{key:"value"}}));
  expect((await call.json()).result.structuredContent).toEqual({data:{receipt:"ok"}});
  expect(mocks.runTool).toHaveBeenCalledWith(auth.db,auth.teacherId,"test_read",{key:"value"},auth.scopes,auth.clientId);
  const notice=await handleRequest(new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})}));
  expect(notice.status).toBe(202);
  for(const method of ["GET","DELETE","PATCH"]){
   const response=await handleRequest(new Request(origin+"/mcp",{method}));
   expect(response.status).toBe(405);
   expect(response.headers.get("Allow")).toBe("POST");
  }
 });
 it("enforces regular and large material bounds, and safe JSON errors",async()=>{
  expect((await handleRequest(rpc("ping",{},{"content-type":"text/plain"}))).status).toBe(415);
  expect((await handleRequest(rpc("ping",{extra:"x".repeat(321*1024)}))).status).toBe(413);
  expect((await handleRequest(rpc("ping",{extra:"x".repeat(LIBRARY_REVIEW_LIMIT+16*1024)}))).status).toBe(413);
  const invalid=await handleRequest(new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json"},body:"not json"}));
  expect(invalid.status).toBe(400);
  mocks.runTool.mockRejectedValueOnce(new Error("secret must not escape"));
  const failed=await handleRequest(rpc("tools/call",{name:"test_read"}));
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("secret");
 });
 it("rejects chunked OAuth requests larger than the declared limit",async()=>{
  const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(8192));controller.enqueue(new Uint8Array(1));controller.close();}});
  const request=new Request(origin+"/oauth/token",{method:"POST",body,duplex:"half",headers:{"content-type":"application/x-www-form-urlencoded"}} as RequestInit);
  expect((await handleRequest(request)).status).toBe(400);
  expect(await boundedBody(new Request(origin,{method:"POST",body:"abc"}),3)).toBe("abc");
 });
});
