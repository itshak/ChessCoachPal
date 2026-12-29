#!/usr/bin/env node
// Review-only proposed manifest; never writes the protected baseline or lock.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {readAcceptanceSource} from "./successor-acceptance-source.mjs";
import {transitionContractErrors} from "./schema-transition-contract.mjs";
const [catalogPath,typesPath]=process.argv.slice(2);
assert.ok(catalogPath&&typesPath,"Expected disposable catalog and generated types");
const base=new URL("../",import.meta.url);
const folder=new URL("openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate/",base);
const read=name=>readFileSync(new URL(name,folder));
const json=name=>JSON.parse(read(name));
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const catalog=JSON.parse(readFileSync(catalogPath,"utf8"));
const proposed=json("transition-manifest.proposed.json"),inventory=json("adoption-inventory.json");
const draft=read("assembled-draft.sql");
const sourceMode=readAcceptanceSource();
const currentManifest=JSON.parse(readFileSync(new URL("scripts/schema-transition-manifest.json",base),"utf8"));
if(sourceMode==="composed"){
 const review=JSON.parse(readFileSync(new URL("openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/composed-adoption-review.json",base),"utf8"));
 assert.equal(review.status,"owner-approved-source-lock");
 assert.equal(review.generatedTypesSha256,digest(readFileSync(typesPath)));
 const physical=catalog.tables.filter(t=>t.schema==="public"&&["r","p"].includes(t.kind));
 assert.ok(physical.every(t=>t.rls_enabled));
 const names=[...new Set([...physical.map(t=>t.name),...catalog.functions.filter(f=>f.schema==="public").map(f=>f.identity.split("(")[0])])].sort();
 assert.deepEqual(currentManifest.baselineRequiredObjects,names,"Composed required objects differ from actual catalog");
 assert.deepEqual(review.catalogCounts,Object.fromEntries(Object.entries(catalog).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length])));
 console.log(JSON.stringify({sourceMode,physicalTables:physical.length,requiredObjects:names.length,exactReviewedLock:true}));process.exit(0);
}
assert.equal(inventory.status,"review-only");
assert.equal(inventory.draftSha256,digest(draft));
assert.equal(inventory.proposedManifestSha256,digest(read("transition-manifest.proposed.json")));
assert.equal(inventory.generatedTypesSha256,digest(readFileSync(typesPath)));
const physical=catalog.tables.filter(t=>t.schema==="public"&&["r","p"].includes(t.kind));
assert.ok(physical.every(t=>t.rls_enabled),"Missing RLS on physical table");
const names=[...new Set([...physical.map(t=>t.name),...catalog.functions.filter(f=>f.schema==="public").map(f=>f.identity.split("(")[0])])].sort();
assert.deepEqual(proposed.baselineRequiredObjects,names,"Proposed manifest differs from fresh catalog");
assert.equal(inventory.physicalTables,physical.length);
assert.deepEqual(inventory.catalogCounts,Object.fromEntries(Object.entries(catalog).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length])),"Catalog section counts changed; review the structural delta");
assert.equal(inventory.requiredObjectNames,names.length);
if(sourceMode==="inactive"){
 assert.deepEqual(inventory.removedPredecessorRequiredObjects,currentManifest.baselineRequiredObjects.filter(n=>!names.includes(n)).sort());
 assert.deepEqual(inventory.retainedPredecessorRequiredObjects,currentManifest.baselineRequiredObjects.filter(n=>names.includes(n)).sort());
}else{
 assert.deepEqual(currentManifest.baselineRequiredObjects,names);
 assert.ok(inventory.removedPredecessorRequiredObjects.every(n=>!names.includes(n)));
 assert.ok(inventory.retainedPredecessorRequiredObjects.every(n=>names.includes(n)));
}
assert.deepEqual(transitionContractErrors({sqlFiles:[proposed.baseline],sql:draft.toString("utf8"),manifest:proposed}),[]);
console.log(JSON.stringify({reviewOnly:true,sourceMode,physicalTables:physical.length,requiredObjects:names.length,retiredPredecessorRequiredObjects:inventory.removedPredecessorRequiredObjects.length}));
