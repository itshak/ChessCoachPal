#!/usr/bin/env node
// Select the exact reviewed source for disposable tests, never a live database.
// The activated canonical baseline may differ from the inactive draft only
// by its reviewed two-line header. A third source is an error, not a fallback.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {transitionContractErrors} from "./schema-transition-contract.mjs";
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
export function selectSuccessorAcceptanceSource({draft,baseline,proposed,manifest,review,inventory}){
 assert.equal(digest(draft),review.draft_sha256,"Draft differs from assembly review");
 assert.equal(digest(draft),inventory.draftSha256,"Draft differs from adoption review");
 assert.deepEqual(transitionContractErrors({sqlFiles:[proposed.baseline],sql:draft,manifest:proposed}),[]);
 assert.deepEqual(transitionContractErrors({sqlFiles:[manifest.baseline],sql:baseline,manifest}),[]);
 if(digest(baseline)===review.baseline_sha256)return "inactive";
 const header="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n";
 const activated="-- ChessCoachPal canonical pre-v1 baseline (ADR-0040 coaching schema successor).\n-- Single fresh-install schema; do not add incremental pre-v1 migrations.\n";
 assert.ok(draft.startsWith(header),"Unexpected reviewed draft header");
 assert.equal(baseline,activated+draft.slice(header.length),"Activated baseline differs from reviewed draft body");
 assert.deepEqual(manifest,{...proposed,baselineSha256:digest(baseline)},"Activated manifest differs from reviewed proposed manifest");
 return "activated";
}
export function readAcceptanceSource(root=new URL("../",import.meta.url)){
 const folder=new URL("openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate/",root);
 const read=(url,name)=>readFileSync(new URL(name,url),"utf8");
 const proposed=JSON.parse(read(folder,"transition-manifest.proposed.json"));
 const manifestBytes=read(root,"scripts/schema-transition-manifest.json");
 const manifest=JSON.parse(manifestBytes);
 // ADR-0042: exact newly admitted source. No automatic successor acceptance.
 const composed=JSON.parse(read(root,"openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/composed-adoption-review.json"));
 const baseline=read(root,"supabase/migrations/"+manifest.baseline);
 if(digest(baseline)===composed.baselineSha256){
  assert.equal(digest(manifestBytes),composed.manifestSha256,"Composed manifest differs from exact review");
  assert.equal(digest(read(root,"scripts/schema-freeze-lock.json")),composed.lockSha256,"Composed lock differs from exact review");
  assert.deepEqual(transitionContractErrors({sqlFiles:[manifest.baseline],sql:baseline,manifest}),[]);
  return "composed";
 }
 assert.equal(manifest.baseline,proposed.baseline);
 return selectSuccessorAcceptanceSource({
  draft:read(folder,"assembled-draft.sql"),baseline:read(root,"supabase/migrations/"+manifest.baseline),
  proposed,manifest,review:JSON.parse(read(folder,"assembly-review.json")),inventory:JSON.parse(read(folder,"adoption-inventory.json")),
 });
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)console.log(readAcceptanceSource());
