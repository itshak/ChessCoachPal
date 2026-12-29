#!/usr/bin/env bash
set -euo pipefail
umask 077
candidate="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$candidate/../../../.." && pwd)"
pg=/usr/lib/postgresql/17/bin
if [[ "$(uname -s)" == Darwin ]]; then pg="$(brew --prefix postgresql@17)/bin"; fi
root="$(mktemp -d /tmp/ccp-occurrence-roster-test.XXXXXX)"
trap '"$pg/pg_ctl" -D "$root/db" -m immediate stop >/dev/null 2>&1 || true; echo "Disposable verification: $root"' EXIT
"$pg/initdb" -D "$root/db" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/socket"
"$pg/pg_ctl" -D "$root/db" -l "$root/server.log" -o "-h '' -k $root/socket -p 55440" -w start >/dev/null
unset PGURL PGSERVICE PGSERVICEFILE PGPASSWORD PGHOSTADDR DATABASE_URL SUPABASE_DB_URL
export PGHOST="$root/socket" PGPORT=55440 PGUSER=postgres PGDATABASE=postgres
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/synthetic-platform.sql" >"$root/platform.log" 2>&1
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/baseline.log" 2>&1 || { tail -35 "$root/baseline.log"; exit 1; }
for input in lichess-study-import lesson-handover lesson-recording-draft lesson-multiple-materials student-journal skill-scale student-strength student-custom-ratings occurrence-rosters; do
 "$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/$input.sql" >"$root/$input.log" 2>&1 || { tail -35 "$root/$input.log"; exit 1; }
done
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/occurrence-rosters.synthetic.sql" >"$root/test.log" 2>&1 || { tail -40 "$root/test.log"; exit 1; }
tail -3 "$root/test.log"
