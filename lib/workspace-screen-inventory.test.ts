import {describe,expect,it} from "vitest";
import {existsSync,readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
const root=process.cwd();
const inventory=JSON.parse(readFileSync(join(root,"openspec/changes/2026-11-29-rebuild-coach-workspaces-from-first-principles/screen-coverage.json"),"utf8")) as {
 routes:{path:string;purpose:string;defaultVisible:string;conditional:string;pending:string;acceptance:string}[];
 operationGroups:{destination:string;apiRoutes:{path:string;tools:string[];evidence:string|null}[]}[];
 gatewayTools:{tool:string;destination:string}[];
};
const registry=JSON.parse(readFileSync(join(root,"scripts/mcp-website-parity.json"),"utf8")) as {apiRoutes:{path:string;existingTools?:string[];evidenceTest?:string}[]};
function pages(dir:string):string[]{
 return readdirSync(join(root,dir),{withFileTypes:true}).flatMap(entry=>{
  const path=dir+"/"+entry.name;
  return entry.isDirectory()?pages(path):entry.name==="page.tsx"?[path]:[];
 });
}
describe("workspace redesign source inventory (not visual acceptance)",()=>{
 it("has an explicit disposition for each actual page",()=>{
  expect(inventory.routes.map(r=>r.path).sort()).toEqual(pages("app").sort());
  for(const r of inventory.routes){
   expect(r.purpose.length).toBeGreaterThan(0);
   expect(r.defaultVisible.length).toBeGreaterThan(0);
   expect(r.conditional.length).toBeGreaterThan(0);
   expect(r.pending.length).toBeGreaterThan(0);
  }
 });
 it("keeps relocated API/tool/test references grounded in the canonical parity registry",()=>{
  expect([...new Set(inventory.operationGroups.flatMap(group=>group.apiRoutes.map(entry=>entry.path)))].sort()).toEqual(registry.apiRoutes.map(entry=>entry.path).sort());
  for(const group of inventory.operationGroups){
   expect(group.apiRoutes.length,group.destination).toBeGreaterThan(0);
   for(const entry of group.apiRoutes){
    const actual=registry.apiRoutes.find(r=>r.path===entry.path);
    expect(actual,entry.path).toBeDefined();
    expect(entry.tools).toEqual(actual?.existingTools??[]);
    expect(entry.evidence).toBe(actual?.evidenceTest??null);
    expect(existsSync(join(root,entry.path))).toBe(true);
    if(entry.evidence)expect(existsSync(join(root,entry.evidence))).toBe(true);
   }
  }
 });
 it("maps every reviewed gateway tool to a workflow destination",()=>{
  const gateway=registry.apiRoutes.find(r=>r.path==="app/api/agent/v1/route.ts");
  expect(inventory.gatewayTools.map(x=>x.tool).sort()).toEqual([...(gateway?.existingTools??[])].sort());
  for(const entry of inventory.gatewayTools)expect(entry.destination.length).toBeGreaterThan(0);
 });
});
