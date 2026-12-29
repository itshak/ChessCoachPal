import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {selectSuccessorAcceptanceSource,readAcceptanceSource} from "./successor-acceptance-source.mjs";
const h=s=>createHash("sha256").update(s).digest("hex");
const header="-- INACTIVE CONSTRUCTION DRAFT. NOT AN APPROVED BASELINE.\n-- Do not install, test against live data, or activate from this file.\n";
const active="-- ChessCoachPal canonical pre-v1 baseline (ADR-0040 coaching schema successor).\n-- Single fresh-install schema; do not add incremental pre-v1 migrations.\n";
const body="CREATE TABLE public.students(id uuid);\n";
const draft=header+body, baseline="CREATE TABLE public.teachers(id uuid);\n";
const make=(sql,name)=>({schemaVersion:2,mode:"single-canonical-baseline",operatorCutoverRequired:true,baseline:"20261107000000_chesscoachpal_baseline.sql",baselineSha256:h(sql),baselineRequiredObjects:[name]});
const proposed=make(draft,"students");
const input={draft,baseline,proposed,manifest:make(baseline,"teachers"),review:{draft_sha256:h(draft),baseline_sha256:h(baseline)},inventory:{draftSha256:h(draft)}};
const activated={...input,baseline:active+body,manifest:{...proposed,baselineSha256:h(active+body)}};
test("selects reviewed inactive or activated source",()=>{
 assert.equal(selectSuccessorAcceptanceSource(input),"inactive");
 assert.equal(selectSuccessorAcceptanceSource(activated),"activated");
 assert.ok(["inactive","activated","composed"].includes(readAcceptanceSource()));
});
test("rejects changed source even when its manifest checksum is updated",()=>{
 const bad=active+body+"CREATE TABLE public.unreviewed(id uuid);\n";
 assert.throws(()=>selectSuccessorAcceptanceSource({...activated,baseline:bad,manifest:{...activated.manifest,baselineSha256:h(bad)}}),/differs from reviewed draft body/);
});
test("rejects changed manifest or review digest",()=>{
 assert.throws(()=>selectSuccessorAcceptanceSource({...activated,manifest:{...activated.manifest,baselineRequiredObjects:["students","students"]}}),/manifest differs/);
 assert.throws(()=>selectSuccessorAcceptanceSource({...input,inventory:{draftSha256:"0".repeat(64)}}),/adoption review/);
});
