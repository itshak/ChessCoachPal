import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {randomUUID} from "node:crypto";
import {expect} from "@playwright/test";
import {isolatedTeacherTest as test} from "./helpers/isolated-teacher";
import {delegatedTool} from "./helpers/delegated-mcp";

test("PARITY:PARITY-all-teacher-route-field-action-contract discovers every teacher MCP operation and roundtrips chess fields",async({page,request,isolatedTeacher})=>{
  const call=await delegatedTool(page,request,"coach:read coach:write",isolatedTeacher);
  const headers={origin:new URL(page.url()).origin};
  const catalogue=await call.listTools();
  const byName=new Map(catalogue.map(tool=>[tool.name,tool]));
  const inventory=JSON.parse(readFileSync(resolve("scripts/mcp-website-parity.json"),"utf8"));
  const routes=(inventory.apiRoutes as Array<{
    path:string;kind:string;parity:string;existingTools:string[];activation?:string;
  }>).filter(x=>x.kind==="teacher");
  expect(routes.length).toBeGreaterThanOrEqual(138);
  expect(new Set(routes.map(route=>route.path)).size).toBe(routes.length);
  expect(byName.size).toBeGreaterThan(100);
  expect(byName.size).toBe(catalogue.length);
  for(const route of routes){
    expect(route.parity,route.path).toBe("mcp");
    expect(route.existingTools.length,route.path).toBeGreaterThan(0);
    if(route.activation!==undefined){
      expect(route.activation).toBe("disposable-workspace-schema-candidate");
      expect(["app/api/lichess/import/route.ts","app/api/coaching/lesson-handover/route.ts","app/api/coaching/lesson-recording-draft/route.ts","app/api/coaching/lesson-completion/materials/route.ts","app/api/students/journal/route.ts","app/api/students/custom-ratings/route.ts","app/api/coaching/occurrence-rosters/route.ts"]).toContain(route.path);
      const enabled=process.env.CCP_WORKSPACE_SCHEMA_CANDIDATE==="true";
      if(!enabled){
        for(const name of route.existingTools){
          expect(byName.has(name),name+" must stay hidden before activation").toBe(false);
          expect((await call(name,{})).error?.code).toBe("NOT_FOUND");
        }
        const href=route.path.replace(/^app/,"").replace(/\/route\.ts$/,"");
        if(route.path==="app/api/lichess/import/route.ts")expect((await page.request.get(href)).status()).toBe(503);
        expect((await page.request.post(href,{data:{}})).status()).toBe(503);
        continue;
      }
    }
    for(const name of route.existingTools){
      expect(byName.has(name),route.path+" -> missing deployed "+name).toBe(true);
      expect(byName.get(name)?.inputSchema).toBeDefined();
    }
  }
  // Source audit additionally establishes the shared imported operation for
  // every teacher endpoint; the individually named E2E matrix exercises each.
  // This acceptance independently confirms runtime OAuth discovery and a
  // representative full chess-specific profile field update/clear contract.
  const editSchema=byName.get("ccp_students_profile_edit")!.inputSchema! as {
    properties?:Record<string,{properties?:Record<string,unknown>}>
  };
  const changes=editSchema.properties?.changes?.properties??{};
  for(const field of ["nameAliases","strength","lichessUsername",
    "chesscomUsername","lichessRating","chesscomRating","chessGoals",
    "teacherNotes"])
    expect(Object.hasOwn(changes,field),"student edit field "+field).toBe(true);
  // Lifecycle status is deliberately NOT a generic profile edit. Its
  // review/commit pair must still be independently advertised by MCP.
  expect(Object.hasOwn(changes,"archived")).toBe(false);
  expect(Object.hasOwn(changes,"defaultRateCents")).toBe(false);
  expect(Object.hasOwn(changes,"travelFeeCents")).toBe(false);
  expect(byName.has("ccp_students_lifecycle_preview")).toBe(true);
  expect(byName.has("ccp_students_lifecycle_commit")).toBe(true);
  const newName="Parity catalog learner "+randomUUID().slice(0,8);
  const created=await call("ccp_students_create",{
    name:newName,idempotencyKey:randomUUID(),
  });
  expect(created.error).toBeUndefined();
  const studentId=created.data.entityId as string;
  const alias="Player "+randomUUID().slice(0,8);
  const website=await page.request.put("/api/students/"+studentId,{headers,data:{
    nameAliases:[alias],strength:7,lichessUsername:"PlayerLichess",
    chesscomUsername:"PlayerChessCom",lichessRating:1710,
    chesscomRating:1820,chessGoals:"Endgames and tactics",
  }});
  expect(website.status(),await website.text()).toBe(200);
  const model=await call("ccp_students_profile",{studentId});
  expect(model.error).toBeUndefined();
  expect(model.data).toMatchObject({
    id:studentId,name:newName,name_aliases:[alias],strength:7,
    lichess_username:"PlayerLichess",chesscom_username:"PlayerChessCom",
    lichess_rating:1710,chesscom_rating:1820,
    chess_goals:"Endgames and tactics",
  });
  const corrected=await call("ccp_students_profile_edit",{
    studentId,expectedUpdatedAt:model.data.updated_at,
    changes:{nameAliases:[],strength:8,lichessUsername:null,
      chesscomUsername:null,lichessRating:null,chesscomRating:null},
    confirmed:true,
  });
  expect(corrected.error).toBeUndefined();
  const siteRead=await page.request.get("/api/students/"+studentId);
  expect(siteRead.status(),await siteRead.text()).toBe(200);
  expect(await siteRead.json()).toMatchObject({
    id:studentId,name:newName,name_aliases:[],strength:8,
    lichess_username:null,chesscom_username:null,
    lichess_rating:null,chesscom_rating:null,
  });
});
