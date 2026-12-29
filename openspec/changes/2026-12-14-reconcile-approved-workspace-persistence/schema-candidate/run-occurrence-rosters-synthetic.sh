#!/usr/bin/env bash
set -euo pipefail
umask 077
candidate="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$candidate/../../../.." && pwd)"
pg=/usr/lib/postgresql/17/bin
if [[ "$(uname -s)" == Darwin ]]; then pg="$(brew --prefix postgresql@17)/bin"; fi
export CCP_TEST_PG_BIN="$pg"
root="$(mktemp -d /tmp/ccp-lichess-sql-test.occurrence.XXXXXX)"
trap '"$pg/pg_ctl" -D "$root/target" -m immediate stop >/dev/null 2>&1 || true; "$pg/pg_ctl" -D "$root/db" -m immediate stop >/dev/null 2>&1 || true; echo "Disposable verification: $root"' EXIT
"$pg/initdb" -D "$root/db" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/socket"
"$pg/pg_ctl" -D "$root/db" -l "$root/server.log" -o "-h '' -k $root/socket -p 55437" -w start >/dev/null
unset PGURL PGSERVICE PGSERVICEFILE PGPASSWORD PGHOSTADDR DATABASE_URL SUPABASE_DB_URL
export PGHOST="$root/socket" PGPORT=55437 PGUSER=postgres PGDATABASE=postgres
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/synthetic-platform.sql" >"$root/platform.log" 2>&1
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/baseline.log" 2>&1 || { tail -35 "$root/baseline.log"; exit 1; }
for input in lichess-study-import lesson-handover lesson-recording-draft lesson-multiple-materials student-journal skill-scale.legacy.synthetic skill-scale student-strength student-custom-ratings occurrence-rosters occurrence-combination; do
 "$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/$input.sql" >"$root/$input.log" 2>&1 || { tail -35 "$root/$input.log"; exit 1; }
done
for input in lichess-study-import lesson-handover lesson-recording-draft lesson-multiple-materials student-journal skill-scale student-strength student-custom-ratings; do
 "$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/$input.synthetic.sql" >"$root/$input-test.log" 2>&1 || { tail -40 "$root/$input-test.log"; exit 1; }
 tail -2 "$root/$input-test.log"
done
bash "$candidate/run-lichess-race.sh" local
bash "$candidate/run-occurrence-combination-race.sh"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -v backup_output="$root/roster-backup.b64" -f "$candidate/occurrence-rosters.synthetic.sql" >"$root/test.log" 2>&1 || { tail -40 "$root/test.log"; exit 1; }
tail -3 "$root/test.log"

test -s "$root/roster-backup.b64"
"$pg/pg_ctl" -D "$root/db" -m fast -w stop >/dev/null
"$pg/initdb" -D "$root/target" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/target-socket"
"$pg/pg_ctl" -D "$root/target" -l "$root/target.log" -o "-h '' -k $root/target-socket -p 55441" -w start >/dev/null
export PGHOST="$root/target-socket" PGPORT=55441
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/synthetic-platform.sql" >"$root/target-platform.log" 2>&1
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/target-baseline.log" 2>&1
for input in lichess-study-import lesson-handover lesson-recording-draft lesson-multiple-materials student-journal skill-scale student-strength student-custom-ratings occurrence-rosters occurrence-combination; do
 "$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/$input.sql" >"$root/target-$input.log" 2>&1 || { tail -35 "$root/target-$input.log"; exit 1; }
done
{
 printf 'CREATE TEMP TABLE synthetic_backup(encoded text);\nCOPY synthetic_backup FROM STDIN;\n'
 cat "$root/roster-backup.b64"
 printf '\\.\n'
 cat "$candidate/occurrence-rosters.restore.synthetic.sql"
} | "$pg/psql" -X -v ON_ERROR_STOP=1 -q >"$root/target-restore.log" 2>&1 || { tail -40 "$root/target-restore.log"; exit 1; }
tail -3 "$root/target-restore.log"
"$pg/pg_ctl" -D "$root/target" -m fast -w stop >/dev/null
