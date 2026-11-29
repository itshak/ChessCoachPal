import {handleRequest,checkRuntimeConfiguration,MAX_HTTP_BODY_BYTES} from "../../build/mcp/handler.mjs";

try{checkRuntimeConfiguration();}catch{
  console.error("MCP runtime configuration invalid");
  process.exit(1);
}
const port=Number(process.env.PORT??3001);
if(!Number.isSafeInteger(port)||port<1||port>65535)throw new Error("Invalid PORT");
const server=Bun.serve({
  hostname:"0.0.0.0",
  port,
  maxRequestBodySize:MAX_HTTP_BODY_BYTES,
  idleTimeout:30,
  fetch:handleRequest,
  error:()=>Response.json({error:"server_unavailable"},{status:503,headers:{"Cache-Control":"no-store"}}),
});
console.log("Standalone MCP listening");
let draining=false;
async function stop(){
  if(draining)return;
  draining=true;
  const deadline=setTimeout(()=>{void server.stop(true);},20000);
  try{await server.stop(false);}finally{clearTimeout(deadline);}
}
process.once("SIGTERM",stop);
process.once("SIGINT",stop);
