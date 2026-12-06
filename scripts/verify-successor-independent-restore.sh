#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${CCP_SYNTHETIC_SCHEMA:-}" == 1 ]]
[[ -z "${DATABASE_URL:-}" && -z "${SUPABASE_DB_URL:-}" && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]
[[ $# == 4 ]]
root="$1"; source="$2"; db="$3"; out="$4"
[[ "$db" == supabase_db_ccp_successor_* && "$source" == "$RUNNER_TEMP"/ccp-successor.* ]]
candidate="$root/openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate"
owner=00000000-0000-4000-8000-000000000001
target="$(mktemp -d "$RUNNER_TEMP/ccp-successor-restore.XXXXXX")"
ready=0
cleanup(){
 if [[ "$ready" == 1 ]]; then (cd "$target" && supabase stop --no-backup) >/dev/null 2>&1 || true; fi
 rm -rf -- "$target"
}
trap cleanup EXIT
# Use the same broad SQL graph that exercised real native commands.
python3 - "$candidate/synthetic-acceptance.sql" "$target/source.sql" <<'PYSQL'
from pathlib import Path
import sys
s=Path(sys.argv[1]).read_text()
boundary="DO $erasure_request$"
assert s.count(boundary)==1
prefix=s[:s.index(boundary)]
Path(sys.argv[2]).write_text(prefix+"RESET ROLE;\nSET CONSTRAINTS ALL IMMEDIATE;\nCOMMIT;\n")
PYSQL
docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 < "$target/source.sql" > "$target/independent-restore-source.log" 2>&1
# Owner export and SQL canonical digest. Only private scratch holds JSON.
docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 > "$target/backup.json" <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-4000-8000-000000000001';
SET LOCAL "request.jwt.claim.role"='authenticated';
SELECT public.ccp_successor_teacher_backup_export(auth.uid());
ROLLBACK;
SQL
python3 - "$target/backup.json" <<'PYSQL'
import json,sys
d=json.load(open(sys.argv[1]))
assert d["contract"]=="chesscoachpal-clean-successor-2026-12-03"
for t in ("teaching_sessions","session_attendance","compensation_agreement_versions","financial_obligations","received_payments","credit_entitlement_lots","invoice_checkout_attempts","financial_reversals","event_students","skill_assessments","chess_games","material_library_memberships","material_content_revisions","training_assignments","student_training_plans","student_training_plan_revisions","ccp_historical_attendance_evidence","session_notes","ccp_session_note_audit","ccp_session_attendance_audit"):
 assert len(d["tables"][t])>0,t
print("Independent restore source: "+str(sum(map(len,d["tables"].values())))+" rows across "+str(len(d["tables"]))+" tables")
PYSQL
sha256sum "$target/backup.json" | awk '{print $1}' > "$out/independent-restore-source.sha256"
# Exercise real private Storage bytes independently of the SQL owner snapshot.
(cd "$source" && supabase status -o env) > "$target/source.env"
eval "$(cat "$target/source.env")"
source_url="$API_URL"; source_key="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
[[ "$source_url" =~ ^http://127\.0\.0\.1:[0-9]+$ && -n "$source_key" ]]
echo "::add-mask::$source_key"
object="$owner/synthetic-restore.csv"
printf 'learner,lesson\nSynthetic,1\n' > "$target/object.csv"
curl -fsS -X POST "$source_url/storage/v1/object/ccp-historical-imports/$object" \
 -H "Authorization: Bearer $source_key" -H "apikey: $source_key" -H 'Content-Type: text/csv' --data-binary @"$target/object.csv" >/dev/null
curl -fsS "$source_url/storage/v1/object/authenticated/ccp-historical-imports/$object" \
 -H "Authorization: Bearer $source_key" -H "apikey: $source_key" -o "$target/object-export.csv"
cmp "$target/object.csv" "$target/object-export.csv"
# Stop source before target creation, so restoration cannot accidentally
# read source rows or storage and peak runner disk stays bounded.
(cd "$source" && supabase stop --no-backup) > "$target/independent-restore-stop-source.log" 2>&1
cp -a "$source/supabase" "$target/"
cp -a "$source/public" "$target/"
# Only this candidate migration, no seed, different container identity.
rm -rf -- "$target/supabase/.temp"
export CCP_RESTORE_PROJECT="ccp_restore_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
python3 - "$target/supabase/config.toml" <<'PYSQL'
import os,re,socket,sys
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text()
s,n=re.subn(r'^project_id\s*=\s*"[^"]+"','project_id = "'+os.environ["CCP_RESTORE_PROJECT"]+'"',s,flags=re.M);assert n==1
held=[]
def assign(m):
 q=socket.socket();q.bind(("127.0.0.1",0));held.append(q);return m[1]+str(q.getsockname()[1])+m[3]
s,n=re.subn(r'^([a-z_]*port\s*=\s*)(\d+)(\s*(?:#.*)?)$',assign,s,flags=re.M);assert n>=3
p.write_text(s)
for q in held:q.close()
PYSQL
ready=1
(cd "$target" && supabase start) > "$target/independent-restore-install.log" 2>&1
target_db="supabase_db_$CCP_RESTORE_PROJECT"
docker exec -i "$target_db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/schema-freeze-metadata.sql" > "$out/independent-restore-catalog.json"
cmp "$out/catalog.json" "$out/independent-restore-catalog.json"
# Base64 contains no SQL quoting characters. The backup is never logged;
# the target PostgreSQL computes the native JSONB digest itself.
python3 - "$target/backup.json" "$target/restore.sql" <<'PYSQL'
from pathlib import Path
import base64,sys
b=base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()
Path(sys.argv[2]).write_text("""BEGIN;
INSERT INTO auth.users(id,email,aud,role,raw_app_meta_data,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000000001','successor-ci@example.test','authenticated','authenticated','{}','{}');
SELECT set_config('ccp.test_exact_backup',convert_from(decode('"""+b+"""','base64'),'UTF8'),true) IS NOT NULL;
SELECT set_config('ccp.test_backup_digest',public.ccp_coaching_command_hash(current_setting('ccp.test_exact_backup')::jsonb),true) IS NOT NULL;
SET LOCAL ROLE service_role;
SET LOCAL "request.jwt.claim.role"='service_role';
DO $restore$
DECLARE b jsonb:=current_setting('ccp.test_exact_backup')::jsonb; h text:=current_setting('ccp.test_backup_digest'); t uuid:=(b->>'owner_id')::uuid; r jsonb;
BEGIN
 r:=public.ccp_successor_teacher_backup_restore(t,b,h);
 IF r->>'exactDomainReadback' IS DISTINCT FROM 'true' OR r->>'replayed' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'INDEPENDENT_RESTORE_FAILED'; END IF;
 IF public.ccp_successor_teacher_backup_restore(t,b,h)->>'replayed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'INDEPENDENT_REPLAY_FAILED'; END IF;
END;
$restore$;
RESET ROLE;
COMMIT;
""")
PYSQL
docker exec -i "$target_db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$target/restore.sql" > "$target/independent-restore-result.log" 2>&1
docker exec -i "$target_db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 > "$target/restored.json" <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-4000-8000-000000000001';
SET LOCAL "request.jwt.claim.role"='authenticated';
SELECT public.ccp_successor_teacher_backup_export(auth.uid());
ROLLBACK;
SQL
python3 - "$target/backup.json" "$target/restored.json" "$out/independent-restore-review.json" <<'PYSQL'
import json,sys
from pathlib import Path
a,b=map(lambda p:json.loads(Path(p).read_text()),sys.argv[1:3])
for k in ("contract","owner_id","teacher_profile","tables"):assert a[k]==b[k],k
Path(sys.argv[3]).write_text(json.dumps({"independentTarget":True,"domainReadbackExact":True,"counts":{k:len(v) for k,v in b["tables"].items()}},indent=2)+"\n")
PYSQL
(cd "$target" && supabase status -o env) > "$target/target.env"
eval "$(cat "$target/target.env")"
target_url="$API_URL"; target_key="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
[[ "$target_url" =~ ^http://127\.0\.0\.1:[0-9]+$ && -n "$target_key" ]]
echo "::add-mask::$target_key"
curl -fsS -X POST "$target_url/storage/v1/object/ccp-historical-imports/$object" \
 -H "Authorization: Bearer $target_key" -H "apikey: $target_key" -H 'Content-Type: text/csv' --data-binary @"$target/object-export.csv" >/dev/null
curl -fsS "$target_url/storage/v1/object/authenticated/ccp-historical-imports/$object" \
 -H "Authorization: Bearer $target_key" -H "apikey: $target_key" -o "$target/object-restored.csv"
cmp "$target/object.csv" "$target/object-restored.csv"
sha256sum "$target/object-restored.csv" | awk '{print $1}' > "$out/independent-restore-storage.sha256"
printf '%s\n' 'SUCCESSOR_INDEPENDENT_RESTORE_AND_STORAGE_OK' > "$out/independent-restore-status.txt"
cat "$out/independent-restore-status.txt"
