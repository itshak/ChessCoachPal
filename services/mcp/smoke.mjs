// No real accounts, database credentials or outbound provider traffic.
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {handleRequest} from "../../build/mcp/handler.mjs";
process.env.MCP_PUBLIC_ORIGIN="https://chesscoachpal.example";
const origin=process.env.MCP_PUBLIC_ORIGIN;
async function request(path,opts){return handleRequest(new Request(origin+path,opts));}
for(const path of ["/.well-known/oauth-protected-resource","/.well-known/oauth-protected-resource/mcp"]){
 const r=await request(path);
 assert.equal(r.status,200);
 assert.equal((await r.json()).resource,origin+"/mcp");
}
const discovery=await request("/.well-known/oauth-authorization-server");
assert.equal((await discovery.json()).token_endpoint,origin+"/oauth/token");
assert.equal((await request("/mcp-other")).status,404);
assert.equal((await request("/mcp")).status,405);
assert.equal((await request("/mcp",{method:"DELETE"})).status,405);
const options={method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"ping"})};
assert.equal((await request("/mcp", {...options,headers:{...options.headers,origin:"https://foreign.example"}})).status,403);
const missing=await request("/mcp",options);
assert.equal(missing.status,401);
assert.match(missing.headers.get("www-authenticate"),/resource_metadata/);
assert.equal((await request("/health/live")).status,200);
assert.equal((await request("/health/ready")).status,503);
assert.equal((await request("/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:"a".repeat(8193)})).status,400);
const timings=[];
for(let i=0;i<1100;i++){
 const start=performance.now();
 const result=await request("/.well-known/oauth-protected-resource");
 await result.text();
 if(i>=100)timings.push(performance.now()-start);
}
timings.sort((a,b)=>a-b);
console.log(JSON.stringify({runtime:process.versions.bun?"Bun "+process.versions.bun:"Node "+process.versions.node,checks:"pass",benchmark:"in-process metadata only; no HTTP listener or DB",samples:timings.length,p50_ms:timings[499],p95_ms:timings[949],rss_mib:Math.round(process.memoryUsage().rss/1048576)}));
