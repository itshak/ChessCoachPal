#!/usr/bin/env bash
# ADR-0020 candidate-only structural comparison, no live DB or upgrade.
set -euo pipefail
umask 077
[[ "${CI:-}" == "true" && "${CCP_SYNTHETIC_SCHEMA:-}" == "1" && -n "${RUNNER_TEMP:-}" ]] || exit 2
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" ]] || exit 2
root="$(pwd)"
[[ "$(sed -n 's/^project_id = "\([^"]*\)"/\1/p' "$root/supabase/config.toml" | head -1)" == chesscoachpal ]] || exit 2
old=7230fb806e44a5a4e866557fc9355ed108645ea1
baseline=supabase/migrations/20261107000000_chesscoachpal_baseline.sql
scratch="$(mktemp -d)"
out="$RUNNER_TEMP/material-library-catalog"
mkdir -p "$out" "$scratch/previous" "$scratch/candidate"
cleanup(){
 for d in "$scratch/previous" "$scratch/candidate"; do
  if [[ -d "$d/supabase" ]]; then (cd "$d" && supabase stop --no-backup >/dev/null 2>&1) || true; fi
 done
 rm -rf "$scratch"
}
trap cleanup EXIT
git merge-base --is-ancestor "$old" HEAD
cp -a "$root/supabase" "$scratch/previous/"
cp -a "$root/supabase" "$scratch/candidate/"
git show "$old:$baseline" > "$scratch/previous/$baseline"
echo 'cd80acc4b18b9f21cbad2c6c419128cd45fa6a094390271f278db5407e4b3a9f  '"$scratch/previous/$baseline" | sha256sum -c -
expected="$(node -p 'require("./scripts/schema-transition-manifest.json").baselineSha256')"
echo "$expected  $scratch/candidate/$baseline" | sha256sum -c -
# Extend the existing metadata-only query to the private library schema.
# No key bytes, data rows, or auth/storage contents are ever selected.
sed -E "s/(n\.nspname|schemaname)='public'/\1 IN ('public','ccp_library_internal')/g" "$root/scripts/schema-freeze-metadata.sql" > "$scratch/metadata.sql"
for kind in previous candidate; do
 echo "==> fresh disposable $kind install"
 (
  cd "$scratch/$kind"
  supabase start
  supabase db reset --yes
  { printf 'BEGIN READ ONLY;\n'; cat "$scratch/metadata.sql"; printf 'ROLLBACK;\n'; } |
   docker exec -i supabase_db_chesscoachpal psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 > "$out/$kind.json"
  supabase stop --no-backup
 )
done
status=0
node "$root/scripts/compare-schema-freeze.mjs" "$out/previous.json" "$out/candidate.json" > "$out/delta.json" || status=$?
[[ "$status" == 1 ]] || { echo "Expected intentional catalog delta, comparison status $status"; exit 1; }
node --input-type=module - "$out/delta.json" <<'JS'
import {readFileSync} from 'node:fs';
const {differences}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const tables=new Set(['material_library_state','material_library_collections','material_library_memberships','material_library_receipts']);
const allowed=d=>{
 const [schema,kind,identity]=JSON.parse(d.id);
 if(schema==='ccp_library_internal')return d.change==='unexpected_in_target';
 if(schema!=='public')return false;
 if(d.section==='functions'&&kind.startsWith('ccp_restore_canonical_chess_rows('))return d.change==='definition_mismatch';
 if(d.change!=='unexpected_in_target')return false;
 if(d.section==='functions')return kind.startsWith('ccp_material_library_');
 if(d.section==='grants'){
  if(kind==='routine')return identity.startsWith('ccp_material_library_');
  if(kind==='relation')return tables.has(identity);
  if(kind==='column')return tables.has(JSON.parse(identity)[0]);
  return false;
 }
 return ['tables','columns','constraints','indexes','triggers','policies'].includes(d.section)&&tables.has(kind);
};
const unexpected=differences.filter(d=>!allowed(d));
const addedTables=differences.filter(d=>d.section==='tables'&&d.change==='unexpected_in_target').map(d=>JSON.parse(d.id).join('.'));
if(unexpected.length||![...tables].every(t=>addedTables.includes('public.'+t))||!addedTables.includes('ccp_library_internal.review_signing_key')||addedTables.length!==5){
 console.error(JSON.stringify({unexpected,addedTables},null,2));process.exit(1);
}
if(!differences.some(d=>d.section==='functions'&&JSON.parse(d.id)[1].startsWith('ccp_restore_canonical_chess_rows(')&&d.change==='definition_mismatch'))throw Error('missing canonical restore integration');
console.log(JSON.stringify({addedTables,changes:differences.length,unrelatedChanges:unexpected.length},null,2));
JS
sha256sum "$out/previous.json" "$out/candidate.json" "$out/delta.json"
echo MATERIAL_LIBRARY_CATALOG_DELTA_OK
