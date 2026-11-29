import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "../../../e2e/helpers/isolated-teacher";
import {delegatedTool} from "../../../e2e/helpers/delegated-mcp";

const web="ccp-independent-ci-web",mcp="ccp-independent-ci-mcp";
function docker(...args:string[]){
  return execFileSync("docker",args,{encoding:"utf8",timeout:40_000}).trim();
}
function checked(name:string){
  if(process.env.CI!=="true"||process.env.GITHUB_ACTIONS!=="true"||
    process.env.CCP_INDEPENDENT_RUNTIME_E2E!=="1"||
    ![web,mcp].includes(name))throw new Error("Only isolated GitHub Actions containers are supported");
  expect(docker("inspect","--format",'{{index .Config.Labels "org.chesscoachpal.synthetic-ci"}}',name)).toBe("1");
}
function identity(name:string){
  checked(name);
  return docker("inspect","--format","{{.Id}} {{.State.StartedAt}}",name);
}
function control(action:"stop"|"start",name:string){checked(name);if(action==="stop")docker("stop","--time","25",name);else docker("start",name);}
test("signed Web and MCP operations survive independent application outages",async({page,request,isolatedTeacher})=>{
  checked(web);checked(mcp);
  const tool=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const workplace=await tool("ccp_workplaces_create",{
    name:"Synthetic outage workplace",timezone:"UTC",currency:"USD",locale:"en",
    policy:{},idempotencyKey:randomUUID(),
  });
  expect(workplace.error).toBeUndefined();
  const workplaceId=workplace.data.entityId as string;
  const names=["Outage student "+randomUUID().slice(0,8),"Outage peer "+randomUUID().slice(0,8)];
  const studentIds:string[]=[];
  for(const name of names){
    const student=await tool("ccp_students_create",{name,idempotencyKey:randomUUID()});
    expect(student.error).toBeUndefined();
    const studentId=student.data.entityId as string;
    studentIds.push(studentId);
    expect((await tool("ccp_workplaces_enroll",{workplaceId,studentId,idempotencyKey:randomUUID()})).error).toBeUndefined();
  }
  const mcpBefore=identity(mcp);
  const dbBefore=docker("inspect","--format","{{.Id}} {{.State.StartedAt}}","supabase_db_chesscoachpal");
  try{
    control("stop",web);
    const title="Independent lesson "+randomUUID();
    const preview=await tool("ccp_lessons_capture_preview",{names,workplaceId,title,
      startsAt:"2094-02-05T09:00:00Z",durationMinutes:45,lessonNote:"Synthetic outage evidence"});
    expect(preview.error).toBeUndefined();
    expect(preview.data.canCommit).toBe(true);
    const payload={...preview.data.proposedSession,attendance:studentIds.map(studentId=>({studentId,status:"present"})),requestId:randomUUID(),confirmed:true};
    const receipt=await tool("ccp_lessons_capture_completed",payload);
    expect(receipt.error).toBeUndefined();
    expect(receipt.data.status).toBe("completed");
    const replay=await tool("ccp_lessons_capture_completed",payload);
    expect(replay.error).toBeUndefined();
    expect(replay.data).toMatchObject({...receipt.data,replayed:true});
    const read=await tool("ccp_sessions_details",{sessionId:receipt.data.sessionId});
    expect(read.error).toBeUndefined();
    expect(read.data.status).toBe("completed");
    expect(identity(mcp)).toBe(mcpBefore);
    expect(docker("inspect","--format","{{.Id}} {{.State.StartedAt}}","supabase_db_chesscoachpal")).toBe(dbBefore);
  }finally{
    control("start",web);
    await expect.poll(async()=>{try{return (await request.get("/icon/chesscoachpal.svg",{timeout:3000})).status()}catch{return 0}},{timeout:45_000}).toBe(200);
  }
  const webBefore=identity(web);
  try{
    control("stop",mcp);
    // Docker-provider routers may disappear when their container is down.
    // The direct Web upstream must fail closed even if Traefik falls through.
    for(const path of ["/mcp","/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp","/.well-known/oauth-authorization-server",
      "/oauth/authorize","/oauth/register","/oauth/token","/oauth/revoke"]){
      const method=["/oauth/register","/oauth/token","/oauth/revoke"].includes(path)?"POST":"GET";
      const unavailable=await request.fetch("http://127.0.0.1:3002"+path,{method,maxRedirects:0});
      expect(unavailable.status(),path).toBe(503);
      expect(unavailable.headers()["cache-control"]).toBe("no-store");
      expect(await unavailable.json()).toEqual({error:"mcp_runtime_unavailable"});
    }
    const other="Web outage student "+randomUUID().slice(0,8);
    const created=await page.request.post("/api/students",{data:{name:other,idempotencyKey:randomUUID()}});
    expect(created.status(),await created.text()).toBe(201);
    const students=await page.request.get("/api/students?query="+encodeURIComponent(other));
    expect(students.status()).toBe(200);
    expect(JSON.stringify(await students.json())).toContain(other);
    expect(identity(web)).toBe(webBefore);
    expect(docker("inspect","--format","{{.Id}} {{.State.StartedAt}}","supabase_db_chesscoachpal")).toBe(dbBefore);
  }finally{
    control("start",mcp);
    await expect.poll(async()=>{try{return (await request.get("/.well-known/oauth-protected-resource",{timeout:3000})).status()}catch{return 0}},{timeout:45_000}).toBe(200);
  }
  expect((await tool("ccp_students_search",{query:names[0]})).error).toBeUndefined();
});
