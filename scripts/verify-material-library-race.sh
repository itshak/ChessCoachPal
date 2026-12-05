#!/usr/bin/env bash
# Disposable database only: real two-session serialization of opposite tree moves.
set -euo pipefail
[[ "${CI:-}" == "true" && "${CCP_SYNTHETIC_SCHEMA:-}" == "1" ]] ||
  { echo "Refusing non-synthetic material library race" >&2; exit 2; }
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" ]] ||
  { echo "Refusing external database URL" >&2; exit 2; }
db="${1:?Expected disposable Supabase container}"
[[ "$db" == "supabase_db_chesscoachpal" ]] || exit 2
scratch="$(mktemp -d)"
teacher=""
first_pid=""
second_pid=""
sql(){ docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
erase_fixture(){
  # The successor's protected recovery guards deliberately refuse raw
  # account cascades. Use the owner-confirmed erasure boundary in the
  # disposable race; the frozen baseline retains its original cleanup.
  if [[ "$(sql -c "SELECT to_regprocedure('public.ccp_teacher_account_erasure_request(uuid,boolean,text)') IS NOT NULL AND to_regprocedure('public.ccp_successor_teacher_backup_restore(uuid,jsonb,text)') IS NOT NULL")" == t ]]; then
    local req
    req="$(sql -c 'SELECT gen_random_uuid()')"
    [[ "$req" =~ ^[0-9a-f-]{36}$ ]] || return 1
    if [[ "$(sql -c "SELECT EXISTS(SELECT 1 FROM public.teachers WHERE id='$teacher' AND email='$teacher@synthetic.invalid')")" == t ]]; then
      sql <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='$teacher';
SET LOCAL "request.jwt.claim.role"='authenticated';
SET LOCAL "request.jwt.claims"='{"sub":"$teacher","role":"authenticated"}';
SELECT public.ccp_teacher_account_erasure_request('$req',true,'DELETE MY ACCOUNT');
COMMIT;
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SET LOCAL "request.jwt.claims"='{"role":"service_role"}';
SELECT public.ccp_teacher_account_erase('$teacher','$req');
COMMIT;
SQL
    fi
  fi
  sql -c "DELETE FROM auth.users WHERE id='$teacher' AND email='$teacher@synthetic.invalid'"
}
cleanup(){
  exec 9>&- || true
  if [[ -n "$first_pid" ]]; then wait "$first_pid" 2>/dev/null || true; fi
  if [[ -n "$second_pid" ]]; then wait "$second_pid" 2>/dev/null || true; fi
  if [[ -n "$teacher" ]]; then erase_fixture >/dev/null 2>&1 || true; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
read -r teacher first_request second_request < <(sql -F ' ' -c 'SELECT gen_random_uuid(),gen_random_uuid(),gen_random_uuid()')
for id in "$teacher" "$first_request" "$second_request"; do [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || exit 2; done
sql <<SQL
BEGIN;
INSERT INTO auth.users(id,email) VALUES('$teacher','$teacher@synthetic.invalid');
INSERT INTO public.teachers(id,email,display_name) VALUES('$teacher','$teacher@synthetic.invalid','Synthetic library race');
COMMIT;
SQL
auth_sql="SET LOCAL ROLE authenticated; SET LOCAL \"request.jwt.claim.sub\"='$teacher'; SET LOCAL \"request.jwt.claim.role\"='authenticated'; SET LOCAL \"request.jwt.claims\"='{\"sub\":\"$teacher\",\"role\":\"authenticated\"}';"
read -r a b < <(sql -F ' ' <<SQL | paste -sd ' ' -
BEGIN;
$auth_sql
SELECT public.ccp_material_library_collection_create(gen_random_uuid(),0,NULL,'A')->'collectionIds'->>0;
SELECT public.ccp_material_library_collection_create(gen_random_uuid(),1,NULL,'B')->'collectionIds'->>0;
COMMIT;
SQL
)
for id in "$a" "$b"; do [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || exit 1; done
read -r plan_a plan_b < <(sql -F ' ' <<SQL
BEGIN;
$auth_sql
SELECT public.ccp_material_library_collection_move_preview('$a','$b',NULL,2)->>'reviewProof',
       public.ccp_material_library_collection_move_preview('$b','$a',NULL,2)->>'reviewProof';
ROLLBACK;
SQL
)
for digest in "$plan_a" "$plan_b"; do [[ "$digest" =~ ^[0-9a-f]{64}[.][0-9]{13}[.][0-9a-f]{64}$ ]] || exit 1; done

first_name="ccp-library-first-${teacher:0:8}"
second_name="ccp-library-second-${teacher:0:8}"
mkfifo "$scratch/first.in"
sql < "$scratch/first.in" > "$scratch/first.log" 2>&1 &
first_pid=$!
exec 9> "$scratch/first.in"
cat >&9 <<SQL
SET application_name='$first_name';
BEGIN;
$auth_sql
SELECT public.ccp_material_library_collection_move_commit('$first_request',2,'$a','$b',NULL,'$plan_a',true);
\echo FIRST_HAS_LOCK
SQL
for ((i=0;i<80;i++)); do
  grep -qx FIRST_HAS_LOCK "$scratch/first.log" && break
  kill -0 "$first_pid" 2>/dev/null || { cat "$scratch/first.log" >&2; exit 1; }
  sleep .05
done
grep -qx FIRST_HAS_LOCK "$scratch/first.log" || { cat "$scratch/first.log" >&2; exit 1; }
sql > "$scratch/second.log" 2>&1 9>&- <<SQL &
\set VERBOSITY verbose
SET application_name='$second_name';
BEGIN ISOLATION LEVEL READ COMMITTED;
$auth_sql
SELECT public.ccp_material_library_collection_move_commit('$second_request',2,'$b','$a',NULL,'$plan_b',true);
COMMIT;
SQL
second_pid=$!
blocked=false
for ((i=0;i<60;i++)); do
  if [[ "$(sql -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity w JOIN pg_stat_activity f ON f.pid=ANY(pg_blocking_pids(w.pid)) WHERE w.application_name='$second_name' AND f.application_name='$first_name')")" == "t" ]]; then blocked=true; break; fi
  kill -0 "$second_pid" 2>/dev/null || break
  sleep .05
done
[[ "$blocked" == "true" ]] || { echo "Library writer did not demonstrably wait on owner lock" >&2; cat "$scratch/second.log" >&2; exit 1; }
printf 'COMMIT;\n\\quit\n' >&9
exec 9>&-
wait "$first_pid"
first_pid=""
if wait "$second_pid"; then echo "Opposite stale move succeeded" >&2; exit 1; fi
second_pid=""
grep -Eq 'ERROR: *40001: STALE_REVISION' "$scratch/second.log" || { cat "$scratch/second.log" >&2; exit 1; }
[[ "$(sql -c "SELECT EXISTS(SELECT 1 FROM public.material_library_collections WHERE teacher_id='$teacher' AND id='$a' AND parent_id='$b') AND EXISTS(SELECT 1 FROM public.material_library_collections WHERE teacher_id='$teacher' AND id='$b' AND parent_id IS NULL) AND EXISTS(SELECT 1 FROM public.material_library_state WHERE teacher_id='$teacher' AND revision=3) AND EXISTS(SELECT 1 FROM public.material_library_receipts WHERE teacher_id='$teacher' AND request_id='$first_request') AND NOT EXISTS(SELECT 1 FROM public.material_library_receipts WHERE teacher_id='$teacher' AND request_id='$second_request')")" == "t" ]] || exit 1
# Explicitly verify synthetic owner erasure leaves no library state or receipts.
erase_fixture >/dev/null
[[ "$(sql -c "SELECT NOT EXISTS(SELECT 1 FROM public.material_library_state WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.material_library_collections WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.material_library_memberships WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.material_library_receipts WHERE teacher_id='$teacher')")" == "t" ]] || exit 1
teacher=""
echo "MATERIAL_LIBRARY_RACE_OK: real lock wait, stale opposite move rejected, no partial receipt, synthetic owner erasure verified"
