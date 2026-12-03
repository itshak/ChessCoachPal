#!/usr/bin/env bash
# Runtime CI only. The candidate is never copied into the tracked migration
# or installed into an existing database. The release path is unchanged.
set -euo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" ]]
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]
root="$(pwd)"
mode="${CCP_RUNTIME_SCHEMA:-baseline}"
baseline=supabase/migrations/20261107000000_chesscoachpal_baseline.sql
[[ -f "$baseline" && "$(find supabase/migrations -maxdepth 1 -name '*.sql' | wc -l)" == 1 ]]
[[ "$(docker ps -a --filter 'name=^/supabase_db_chesscoachpal$' --format '{{.Names}}')" == "" ]]
if [[ "$mode" == baseline ]]; then
  supabase start
  supabase db reset --yes
  exit 0
fi
[[ "$mode" == successor ]]
candidate="$root/openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate"
python3 - "$candidate" "$baseline" <<'PYCODE'
import hashlib,json,sys
from pathlib import Path
candidate, baseline=map(Path,sys.argv[1:])
review=json.loads((candidate/"assembly-review.json").read_text())
for path,key in [(candidate/"assembled-draft.sql","draft_sha256"),(baseline,"baseline_sha256")]:
    assert hashlib.sha256(path.read_bytes()).hexdigest()==review[key], f"Schema digest mismatch: {path}"
PYCODE
scratch="$(mktemp -d "$RUNNER_TEMP/ccp-runtime-schema.XXXXXX")"
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch/public"
cp -a "$root/supabase" "$scratch/"
cp -a "$root/public/auth-email-templates" "$scratch/public/"
cp "$candidate/assembled-draft.sql" "$scratch/$baseline"
# Retain the normal project identity on the fresh hosted runner so all
# existing SQL, SMTP, auth, and independent runtime tests use the same DB.
sed -i '/^\[db.seed\]/,/^\[/ s/^enabled = true$/enabled = false/' "$scratch/supabase/config.toml"
(cd "$scratch" && supabase start && supabase db reset --yes)
docker exec -i supabase_db_chesscoachpal psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/coaching-successor-synthetic-seed.sql"
echo "Runtime CI: exact disposable successor schema installed"
