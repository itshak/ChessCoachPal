#!/usr/bin/env bash
# Race two independent, previously reviewed imports against a fresh synthetic
# database. This script never accepts a remote database address.
set -euo pipefail
mode="${1:?local or ci}"
case "$mode" in
 local)
  [[ "$PGHOST" == */ccp-lichess-sql-test.*/socket && "$PGPORT" == 55437 && "$PGDATABASE" == postgres && "$PGUSER" == postgres && -d "$PGHOST" ]]
  sql(){ "${CCP_TEST_PG_BIN:-/usr/lib/postgresql/17/bin}/psql" -XqAt -v ON_ERROR_STOP=1 "$@"; }
  ;;
 ci)
  [[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${CCP_WORKSPACE_SCHEMA_CANDIDATE:-}" == true && -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" ]]
  sql(){ docker exec -i supabase_db_chesscoachpal psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
  ;;
 *) exit 2;;
esac
scratch="$(mktemp -d)"
teacher=""
first_pid=""
second_pid=""
erase_fixture(){
 [[ -n "$teacher" ]]
 local req
 req="$(sql -c 'SELECT gen_random_uuid()')"
 [[ "$req" =~ ^[0-9a-f-]{36}$ ]]
 if [[ "$(sql -c "SELECT EXISTS(SELECT 1 FROM public.teachers WHERE id='$teacher' AND email='$teacher@synthetic.invalid')")" == t ]]; then
  sql <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='$teacher';
SET LOCAL "request.jwt.claim.role"='authenticated';
SELECT public.ccp_teacher_account_erasure_request('$req',true,'DELETE MY ACCOUNT');
COMMIT;
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
SELECT public.ccp_teacher_account_erase('$teacher','$req');
COMMIT;
SQL
 fi
 sql -c "DELETE FROM auth.users WHERE id='$teacher' AND email='$teacher@synthetic.invalid'"
}
cleanup(){
 exec 9>&- || true
 [[ -z "$first_pid" ]] || wait "$first_pid" 2>/dev/null || true
 [[ -z "$second_pid" ]] || wait "$second_pid" 2>/dev/null || true
 # Only our generated synthetic owner, never another account.
 if [[ -n "$teacher" ]]; then erase_fixture >/dev/null 2>&1 || true; fi
 rm -f "$scratch/first.in" "$scratch/first.log" "$scratch/second.log"
 rmdir "$scratch"
}
trap cleanup EXIT
teacher="$(sql -c 'SELECT gen_random_uuid()')"
[[ "$teacher" =~ ^[0-9a-f-]{36}$ ]]
sql <<SQL
INSERT INTO auth.users(id,email) VALUES('$teacher','$teacher@synthetic.invalid');
INSERT INTO public.teachers(id,email,display_name) VALUES('$teacher','$teacher@synthetic.invalid','Synthetic Lichess import race');
INSERT INTO public.teacher_lichess_connections(teacher_id,lichess_username,scopes,token_ciphertext,token_sha256)
VALUES('$teacher','synthetic-race',ARRAY['study:read'],'enc.v1.synthetic',repeat('b',64));
SQL
auth_sql="SET LOCAL ROLE authenticated; SET LOCAL \"request.jwt.claim.sub\"='$teacher'; SET LOCAL \"request.jwt.claim.role\"='authenticated';"
payload="jsonb_build_array(jsonb_build_object('chapterId','Race0001','chapterName','Race chapter','pgn','1. e4 *','digest',encode(extensions.digest(convert_to('1. e4 *','UTF8'),'sha256'),'hex')))"
read -r a b < <(sql -F ' ' <<SQL
SELECT public.ccp_lichess_import_stage('$teacher','Race1234',repeat('b',64),NULL,'First collection',$payload)->>'reviewId',
       public.ccp_lichess_import_stage('$teacher','Race1234',repeat('b',64),NULL,'Second collection',$payload)->>'reviewId';
SQL
)
for id in "$a" "$b"; do [[ "$id" =~ ^[0-9a-f-]{36}$ ]]; done
first_name="ccp-import-first-$teacher"
second_name="ccp-import-second-$teacher"
mkfifo "$scratch/first.in"
sql < "$scratch/first.in" > "$scratch/first.log" 2>&1 &
first_pid=$!
exec 9>"$scratch/first.in"
cat >&9 <<SQL
SET application_name='$first_name';
BEGIN;
$auth_sql
SELECT public.ccp_lichess_import_commit('$a',true);
\echo FIRST_HAS_LOCK
SQL
for ((i=0;i<80;i++)); do
 grep -qx FIRST_HAS_LOCK "$scratch/first.log" && break
 kill -0 "$first_pid" 2>/dev/null || { cat "$scratch/first.log"; exit 1; }
 sleep .05
done
grep -qx FIRST_HAS_LOCK "$scratch/first.log" || { cat "$scratch/first.log"; exit 1; }
sql > "$scratch/second.log" 2>&1 9>&- <<SQL &
\set VERBOSITY verbose
SET application_name='$second_name';
BEGIN;
$auth_sql
SELECT public.ccp_lichess_import_commit('$b',true);
COMMIT;
SQL
second_pid=$!
blocked=false
for ((i=0;i<60;i++)); do
 if [[ "$(sql -c "SELECT EXISTS(SELECT 1 FROM pg_stat_activity w JOIN pg_stat_activity f ON f.pid=ANY(pg_blocking_pids(w.pid)) WHERE w.application_name='$second_name' AND f.application_name='$first_name')")" == t ]]; then blocked=true; break; fi
 kill -0 "$second_pid" 2>/dev/null || break
 sleep .05
done
[[ "$blocked" == true ]] || { echo "Competing import never demonstrably waited for library lock"; cat "$scratch/second.log"; exit 1; }
printf 'COMMIT;\n\\quit\n' >&9
exec 9>&-
wait "$first_pid"
first_pid=""
if wait "$second_pid"; then echo "Competing stale review unexpectedly committed"; exit 1; fi
second_pid=""
grep -Eq 'ERROR: *40001: STALE_REVISION' "$scratch/second.log" || { cat "$scratch/second.log"; exit 1; }
[[ "$(sql -c "SELECT (SELECT count(*) FROM public.learning_materials WHERE teacher_id='$teacher')=1 AND (SELECT count(*) FROM public.lichess_chapter_snapshots WHERE teacher_id='$teacher')=1 AND (SELECT count(*) FROM public.material_library_collections WHERE teacher_id='$teacher')=1 AND (SELECT count(*) FROM public.material_library_memberships WHERE teacher_id='$teacher')=1 AND EXISTS(SELECT 1 FROM public.lichess_import_reviews WHERE teacher_id='$teacher' AND id='$a' AND receipt IS NOT NULL AND payload IS NULL) AND EXISTS(SELECT 1 FROM public.lichess_import_reviews WHERE teacher_id='$teacher' AND id='$b' AND receipt IS NULL)")" == t ]]
# Same review retry must return the committed receipt without duplicates.
[[ "$(sql <<SQL
BEGIN;
$auth_sql
SELECT public.ccp_lichess_import_commit('$a',true)->>'replayed';
COMMIT;
SQL
)" == true ]]
erase_fixture >/dev/null
[[ "$(sql -c "SELECT NOT EXISTS(SELECT 1 FROM public.lichess_chapter_snapshots WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.lichess_study_collections WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.lichess_import_reviews WHERE teacher_id='$teacher') AND NOT EXISTS(SELECT 1 FROM public.learning_materials WHERE teacher_id='$teacher')")" == t ]]
teacher=""
echo "LICHESS_IMPORT_RACE_OK: genuine lock wait, stale import rejected, receipt replay and fixture erasure"
