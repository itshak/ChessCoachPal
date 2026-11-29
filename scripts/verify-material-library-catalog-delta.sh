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
# The CLI resolves content_path from the project root, not supabase/.
# Both temporary projects need the same checked-in auth email assets.
mapfile -t template_paths < <(sed -nE 's/^[[:space:]]*content_path[[:space:]]*=[[:space:]]*"(.*)"[[:space:]]*(#.*)?$/\1/p' "$root/supabase/config.toml")
[[ "${#template_paths[@]}" -gt 0 ]] || { echo "Missing auth email template configuration"; exit 1; }
for kind in previous candidate; do
 cp -a "$root/supabase" "$scratch/$kind/"
 mkdir -p "$scratch/$kind/public"
 cp -a "$root/public/auth-email-templates" "$scratch/$kind/public/"
 for asset in "${template_paths[@]}"; do
  [[ "$asset" =~ ^\./public/auth-email-templates/[a-zA-Z0-9_-]+\.html$ ]] ||
   { echo "Unexpected auth email content_path: $asset"; exit 1; }
  [[ -s "$root/$asset" && -s "$scratch/$kind/$asset" ]] ||
   { echo "Missing auth email template: $asset"; exit 1; }
  cmp "$root/$asset" "$scratch/$kind/$asset"
 done
done
echo "Verified ${#template_paths[@]} auth email template assets in each disposable project"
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
  if [[ "$kind" == candidate ]]; then
   # Effective privileges, not only explicit ACL rows. No secret data read.
   docker exec -i supabase_db_chesscoachpal psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
DO $key_acl$
DECLARE r text;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='ccp_library_internal' AND c.relname='review_signing_key'
   AND c.relkind='r' AND c.relrowsecurity)
 THEN RAISE EXCEPTION 'PRIVATE_REVIEW_KEY_RLS_MISSING'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_schema_privilege(r,'ccp_library_internal','USAGE,CREATE')
   OR has_table_privilege(r,'ccp_library_internal.review_signing_key','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_any_column_privilege(r,'ccp_library_internal.review_signing_key','SELECT,INSERT,UPDATE,REFERENCES')
   OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='ccp_library_internal'
     AND p.proname IN ('review_mac','seal_review','require_review','begin_reviewed_write')
     AND has_function_privilege(r,p.oid,'EXECUTE'))
  THEN RAISE EXCEPTION 'PRIVATE_REVIEW_KEY_PRIVILEGE %',r; END IF;
 END LOOP;
END
$key_acl$;
ROLLBACK;
SELECT 'MATERIAL_LIBRARY_PRIVATE_KEY_ACL_OK';
SQL
  fi
  supabase stop --no-backup
 )
done
status=0
node "$root/scripts/compare-schema-freeze.mjs" "$out/previous.json" "$out/candidate.json" > "$out/delta.json" || status=$?
[[ "$status" == 1 ]] || { echo "Expected intentional catalog delta, comparison status $status"; exit 1; }
node --input-type=module - "$out/delta.json" "$out/candidate.json" <<'JS'
import {readFileSync} from 'node:fs';
const {differences}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const candidate=JSON.parse(readFileSync(process.argv[3],'utf8'));
const key=candidate.tables.find(t=>t.schema==='ccp_library_internal'&&t.name==='review_signing_key');
if(!key||key.kind!=='r'||!key.rls_enabled)throw Error('missing private RLS signing-key metadata');
const cols=candidate.columns.filter(c=>c.schema===key.schema&&c.table===key.name);
if(cols.length!==2||!cols.some(c=>c.name==='singleton'&&c.data_type==='boolean'&&c.not_null)||
 !cols.some(c=>c.name==='secret'&&c.data_type==='bytea'&&c.not_null))throw Error('unexpected signing-key column metadata');
const checks=candidate.constraints.filter(c=>c.schema===key.schema&&c.table===key.name);
if(!checks.some(c=>c.kind==='p'&&c.definition==='PRIMARY KEY (singleton)')||
 !checks.some(c=>c.kind==='c'&&c.definition.includes('octet_length(secret) = 32'))||
 !checks.some(c=>c.kind==='c'&&c.definition==='CHECK (singleton)'))throw Error('missing signing-key constraints');
if(candidate.policies.some(p=>p.schema===key.schema&&p.table===key.name))throw Error('unexpected private key policy');
const signingGrants=candidate.grants.filter(g=>g.schema===key.schema&&(
 g.object_kind==='schema'||(g.object_kind==='relation'&&g.object_identity===key.name)||
 (g.object_kind==='column'&&JSON.parse(g.object_identity)[0]===key.name)||
 (g.object_kind==='routine'&&/^(review_mac|seal_review|require_review|begin_reviewed_write)\(/.test(g.object_identity))));
if(!signingGrants.length||signingGrants.some(g=>g.grantee!==key.owner))
 throw Error('unexpected private signing-key ACL');
console.log('Private signing-key metadata and owner-only ACL verified');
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
