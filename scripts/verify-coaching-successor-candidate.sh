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
project_ready=0
cleanup() {
  if [[ "$project_ready" == 1 ]]; then
    (cd "$scratch" && supabase stop --no-backup) >/dev/null 2>&1 || true
  fi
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
# Assign this disposable stack its own identity and host ports.
export CCP_CI_PROJECT="ccp_successor_${GITHUB_RUN_ID:?}_${GITHUB_RUN_ATTEMPT:?}"
python3 - "$scratch/supabase/config.toml" <<'PY'
import os, re, socket, sys
from pathlib import Path
p = Path(sys.argv[1])
src = p.read_text()
src, count = re.subn(r'^project_id\s*=\s*"[^"]+"', 'project_id = "' + os.environ["CCP_CI_PROJECT"] + '"', src, flags=re.M)
assert count == 1
# Include auxiliary ports, not only the database listener.
ports = re.compile(r'^([a-z_]*port\s*=\s*)(\d+)(\s*(?:#.*)?)$', re.M)
held = []
def replace(m):
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    held.append(sock)
    return m[1] + str(sock.getsockname()[1]) + m[3]
src, count = ports.subn(replace, src)
assert count >= 3
p.write_text(src)
for sock in held:
    sock.close()
PY
project_ready=1
# Old seed uses retired fields. Only successor-specific synthetic data is used.
sed -i '/^\[db.seed\]/,/^\[/ s/^enabled = true$/enabled = false/' "$scratch/supabase/config.toml"
cd "$scratch"
supabase start 2>&1 | tee "$out/install.log"
db="supabase_db_$CCP_CI_PROJECT"
docker exec "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'SHOW server_version;' | tee "$out/server-version.txt"
docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$candidate/synthetic-acceptance.sql" 2>&1 | tee "$out/behavior.log"
docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/schema-freeze-metadata.sql" > "$out/catalog.json"
echo 'Candidate installation and targeted behavior passed. Not release or schema-freeze acceptance.'
