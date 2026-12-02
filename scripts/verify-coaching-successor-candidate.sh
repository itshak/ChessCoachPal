#!/usr/bin/env bash
# Candidate evidence only. Never connects to a supplied database URL or project.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${CCP_SYNTHETIC_SCHEMA:-}" == 1 && -n "${RUNNER_TEMP:-}" ]]
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]
root="$(pwd)"
candidate="$root/openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate"
out="$RUNNER_TEMP/coaching-successor-evidence"
scratch="$(mktemp -d "$RUNNER_TEMP/ccp-successor.XXXXXX")"
mkdir -p "$out" "$scratch/public"
cleanup() {
  (cd "$scratch" && supabase stop --no-backup) >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap cleanup EXIT
cp -a "$root/supabase" "$scratch/"
cp -a "$root/public/auth-email-templates" "$scratch/public/"
baseline=supabase/migrations/20261107000000_chesscoachpal_baseline.sql
[[ "$(find "$scratch/supabase/migrations" -maxdepth 1 -name '*.sql' | wc -l)" == 1 ]]
cp "$candidate/assembled-draft.sql" "$scratch/$baseline"
cp "$candidate/synthetic-acceptance.sql" "$out/synthetic-acceptance.sql"
cp "$candidate/assembly-review.json" "$out/assembly-review.json"
sha256sum "$scratch/$baseline" | tee "$out/candidate-digest.txt"
# A unique project/container identity, no link or remote operations.
sed -i 's/^project_id = "chesscoachpal"$/project_id = "ccp_successor_ci"/' "$scratch/supabase/config.toml"
# Old seed uses retired fields. Only successor-specific synthetic data is used.
sed -i '/^\[db.seed\]/,/^\[/ s/^enabled = true$/enabled = false/' "$scratch/supabase/config.toml"
cd "$scratch"
supabase start 2>&1 | tee "$out/install.log"
db=supabase_db_ccp_successor_ci
docker exec "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'SHOW server_version;' | tee "$out/server-version.txt"
docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$candidate/synthetic-acceptance.sql" 2>&1 | tee "$out/behavior.log"
docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/schema-freeze-metadata.sql" > "$out/catalog.json"
echo 'Candidate installation and targeted behavior passed. Not release or schema-freeze acceptance.'
