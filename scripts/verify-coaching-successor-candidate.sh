#!/usr/bin/env bash
# Candidate evidence only. Never connects to a supplied database URL or project.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${CCP_SYNTHETIC_SCHEMA:-}" == 1 && -n "${RUNNER_TEMP:-}" ]]
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]
root="$(pwd)"
candidate="$root/openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate"
mode="${CCP_SUCCESSOR_CI_MODE:-targeted}"
[[ "$mode" == targeted || "$mode" == regression ]]
out="$RUNNER_TEMP/coaching-successor-evidence"
scratch="$(mktemp -d "$RUNNER_TEMP/ccp-successor.XXXXXX")"
mkdir -p "$out" "$scratch/public"
project_ready=0
app_pid=""
cleanup() {
  if [[ -n "$app_pid" ]]; then kill "$app_pid" 2>/dev/null || true; fi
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
source_mode="$(node "$root/scripts/successor-acceptance-source.mjs")"
case "$source_mode" in
  inactive) cp "$candidate/assembled-draft.sql" "$scratch/$baseline" ;;
  activated|composed) cmp "$root/$baseline" "$scratch/$baseline" ;;
  *) exit 2 ;;
esac
printf '%s\n' "$source_mode" > "$out/schema-source-mode.txt"
cp "$candidate/synthetic-acceptance.sql" "$out/synthetic-acceptance.sql"
if [[ "$source_mode" == composed ]]; then
  cp "$root/openspec/changes/2026-12-14-reconcile-approved-workspace-persistence/schema-candidate/composed-adoption-review.json" "$out/assembly-review.json"
else
  cp "$candidate/assembly-review.json" "$out/assembly-review.json"
fi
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
if ! supabase start > "$scratch/install.log" 2>&1; then
  echo "Disposable Supabase installation failed"; exit 1
fi
echo "Disposable successor installed" > "$out/install.log"
db="supabase_db_$CCP_CI_PROJECT"
docker exec "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'SHOW server_version;' | tee "$out/server-version.txt"
sql_status=0
docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < "$candidate/synthetic-acceptance.sql" 2>&1 | tee "$out/behavior.log" || sql_status=$?
# Use the disposable stack's own credentials, masked on GitHub. Never
# accept an externally supplied project or service key.
eval "$(supabase status -o env)"
export CCP_SUCCESSOR_HTTP_TEST=1
export CCP_SUCCESSOR_HTTP_URL="$API_URL"
export CCP_SUCCESSOR_HTTP_ANON_KEY="${ANON_KEY:-${PUBLISHABLE_KEY:-}}"
export CCP_SUCCESSOR_HTTP_SERVICE_KEY="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
[[ -n "$CCP_SUCCESSOR_HTTP_ANON_KEY" && -n "$CCP_SUCCESSOR_HTTP_SERVICE_KEY" ]]
echo "::add-mask::$CCP_SUCCESSOR_HTTP_ANON_KEY"
echo "::add-mask::$CCP_SUCCESSOR_HTTP_SERVICE_KEY"
http_status=0
if [[ "$mode" == targeted ]]; then
  (cd "$root" && npm exec -- vitest run lib/server/coaching-successor-http.test.ts) 2>&1 | tee "$out/http-behavior.log" || http_status=$?
fi

docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/schema-freeze-metadata.sql" > "$out/catalog.json"
# Capture the actual complete generated tables, RPC, enums and composites.
supabase gen types typescript --local --schema public > "$out/generated-database.ts"
test -s "$out/generated-database.ts"
grep -q "ccp_coaching_save_agreement_version" "$out/generated-database.ts"
grep -q "coaching_location" "$out/generated-database.ts"
sha256sum "$out/generated-database.ts" > "$out/generated-database.sha256"
# The application must use exactly the types generated from this schema.
cmp "$root/lib/supabase/successor-database.generated.ts" "$out/generated-database.ts"
(cd "$root" && node scripts/check-successor-generated-contract.mjs "$out/catalog.json" "$out/generated-database.ts") | tee "$out/generated-contract-review.json"
(cd "$root" && node scripts/check-successor-adoption-review.mjs "$out/catalog.json" "$out/generated-database.ts") | tee "$out/adoption-manifest-review.json"
(( sql_status == 0 && http_status == 0 ))
# Run the production Next application, signed-in browser route and real
# delegated OAuth MCP transport against this exact disposable successor.
export NEXT_PUBLIC_SUPABASE_URL="$CCP_SUCCESSOR_HTTP_URL"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$CCP_SUCCESSOR_HTTP_ANON_KEY"
export SUPABASE_SERVICE_ROLE_KEY="$CCP_SUCCESSOR_HTTP_SERVICE_KEY"
export TOKEN_ENCRYPTION_KEY="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
echo "::add-mask::$TOKEN_ENCRYPTION_KEY"
export MCP_PUBLIC_ORIGIN=http://localhost:3000
export PLAYWRIGHT_BASE_URL=http://localhost:3000
export CCP_SUCCESSOR_BROWSER_TEST=1
# Disposable scheduler authorization; never inherit a real deployment secret.
export CRON_SECRET="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
echo "::add-mask::$CRON_SECRET"
export LICHESS_API_ORIGIN=http://127.0.0.1:3999
export CCP_SYNTHETIC_VISION_ORIGIN=http://127.0.0.1:3998
export CCP_SYNTHETIC_RATINGS_ORIGIN=http://127.0.0.1:3995
export CCP_SYNTHETIC_STRIPE_ORIGIN=http://127.0.0.1:3997
export CCP_SYNTHETIC_AI_ORIGIN=http://127.0.0.1:3996
export EMAIL_PROVIDER=smtp SMTP_HOST=127.0.0.1 EMAIL_FROM_ADDRESS=notifications@chesscoachpal.test
export SMTP_PORT="$(python3 -c 'import tomllib; print(tomllib.load(open("supabase/config.toml","rb"))["local_smtp"]["smtp_port"])')"
export CCP_MAIL_TEST_ORIGIN="http://127.0.0.1:$(python3 -c 'import tomllib; print(tomllib.load(open("supabase/config.toml","rb"))["local_smtp"]["port"])')"
# Both suites include scenarios which explicitly sign in as the disposable
# seed teacher. Each isolated-tenant scenario still creates its own owner.
docker exec -i "$db" psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/coaching-successor-synthetic-seed.sql"
cd "$root"
npm run build 2>&1 | tee "$out/app-build.log"
./node_modules/.bin/next start --hostname 127.0.0.1 --port 3000 > "$out/app-runtime.log" 2>&1 &
app_pid=$!
for attempt in $(seq 1 60); do
  if curl -fsS http://localhost:3000/login >/dev/null; then break; fi
  kill -0 "$app_pid" || exit 1
  sleep 1
done
curl -fsS http://localhost:3000/login >/dev/null
export CCP_COMPLETED_RECOVERY_FIXTURE="$scratch/completed-recovery.json"
docker exec -i "$db" psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 < "$root/scripts/completed-archived-recovery-app-fixture.sql" > "$CCP_COMPLETED_RECOVERY_FIXTURE"
if [[ "$mode" == targeted ]]; then
  # Keep the existing focused acceptance and add the ported recurrence/Home contracts.
  npm exec -- playwright test e2e/parity-coaching-successor.spec.ts \
    e2e/canonical-slot-materialization.spec.ts e2e/canonical-recurring-slots-parity.spec.ts \
    e2e/parity-daily-coaching.spec.ts e2e/parity-successor-capture.spec.ts e2e/parity-daily-combined-close.spec.ts \
    e2e/parity-daily-missing-attendance.spec.ts e2e/parity-daily-lesson-close.spec.ts \
    e2e/parity-professional-day-end-close-review.spec.ts e2e/parity-daily-learner-evidence.spec.ts \
    e2e/parity-daily-homework.spec.ts e2e/parity-student-teaching-memory.spec.ts \
    e2e/parity-daily-archived-choices.spec.ts \
    e2e/parity-completed-archived-recovery.spec.ts \
    e2e/parity-professional-scoped-series.spec.ts e2e/parity-professional-bounded-weekday.spec.ts \
    e2e/parity-professional-occurrence-move.spec.ts e2e/parity-professional-occurrence-cancellation.spec.ts \
    e2e/canonical-session-lifecycle-parity.spec.ts e2e/canonical-makeup-credits-parity.spec.ts \
    e2e/parity-configured-stripe.spec.ts e2e/parity-configured-stripe-race.spec.ts \
    e2e/parity-payment-pdf-ledger-preflight.spec.ts e2e/parity-accounting-export.spec.ts \
    e2e/parity-completed-roster-correction.spec.ts e2e/parity-lesson-completion-date.spec.ts \
    e2e/parity-invoice-generation-rates.spec.ts e2e/parity-lesson-schedule-inference.spec.ts e2e/parity-lesson-capture-preview.spec.ts \
    e2e/parity-billing-finance-receipts.spec.ts e2e/parity-billing-lifecycle.spec.ts \
    e2e/parity-invoice-pdf-pages.spec.ts e2e/parity-invoice-send-race.spec.ts \
    e2e/parity-invoice-bulk-send.spec.ts e2e/parity-bulk-preview-race.spec.ts \
    e2e/parity-billing-concurrency.spec.ts e2e/parity-finance-tenant-boundary.spec.ts \
    e2e/parity-finance-ledger.spec.ts e2e/parity-compensation-agreements.spec.ts e2e/parity-credit-adjustments.spec.ts \
    e2e/parity-compensation-dated-posting.spec.ts e2e/parity-professional-period-end-review.spec.ts \
    e2e/parity-professional-period-end-actuals.spec.ts e2e/parity-portal-dated-membership.spec.ts \
    e2e/parity-scoped-event-invitations.spec.ts e2e/parity-scoped-portal-grants.spec.ts e2e/parity-cancellation-notice.spec.ts \
    e2e/parity-compensation-exact-session.spec.ts e2e/parity-compensation-group-precedence.spec.ts \
    e2e/parity-compensation-exact-sponsor.spec.ts e2e/parity-credits-lifecycle.spec.ts \
    e2e/parity-professional-credit-expiry.spec.ts e2e/parity-compensation-makeup.spec.ts \
    e2e/parity-compensation-series-bridge.spec.ts e2e/parity-compensation-private-series.spec.ts \
    e2e/schema-freeze-slot-cancellation.spec.ts e2e/schema-freeze-terminal-slot-split.spec.ts \
    e2e/canonical-local-dates-holiday-parity.spec.ts e2e/schema-freeze-slot-edit-scoped.spec.ts \
    e2e/schema-freeze-slot-edit-weekday.spec.ts e2e/canonical-slot-financial-history-parity.spec.ts \
    e2e/canonical-finance-ledger.spec.ts e2e/canonical-backup-history.spec.ts \
    e2e/parity-portable-chess-backup.spec.ts e2e/parity-historical-import.spec.ts \
    e2e/parity-import-atomic.spec.ts e2e/parity-backup-preflight.spec.ts e2e/parity-teacher-export.spec.ts \
    e2e/parity-session-completion.spec.ts e2e/canonical-session-attendance-parity.spec.ts \
    e2e/parity-gateway-action-coverage.spec.ts e2e/schema-freeze-materialized-session-guard.spec.ts \
    e2e/schema-freeze-routine-roles.spec.ts \
    e2e/parity-long-running-receipts.spec.ts e2e/parity-compensation-earnings-summary.spec.ts \
    e2e/parity-student-delete-lifecycle.spec.ts e2e/parity-student-billing-assignments.spec.ts \
    e2e/canonical-cross-tenant-calendar-parity.spec.ts e2e/parity-workplace-personal-free.spec.ts \
    e2e/parity-student-lifecycle.spec.ts e2e/parity-workplace-cancellation.spec.ts \
    e2e/parity-workplace-calendar-context.spec.ts e2e/parity-portal-finance-scope.spec.ts \
    e2e/schema-freeze-group-quota-observation.spec.ts e2e/coaching-security.spec.ts e2e/m4-security-boundaries.spec.ts 2>&1 | tee "$out/browser-behavior.log"
  kill "$app_pid" 2>/dev/null || true
  wait "$app_pid" 2>/dev/null || true
  app_pid=""
  bash "$root/scripts/verify-successor-independent-restore.sh" "$root" "$scratch" "$db" "$out"
  echo 'Candidate SQL, HTTP, browser/MCP and independent restore passed. Not release acceptance.'
else
  export PWA_E2E=1
  npm run test:e2e 2>&1 | tee "$out/full-regression.log"
fi
