#!/usr/bin/env bash
# Standalone PostgreSQL behavioral rehearsal; uses minimal synthetic auth/storage
# fixtures, not a running Supabase instance. Never use existing DB credentials.
set -euo pipefail
umask 077
repo="$(cd "$(dirname "$0")/../../../.." && pwd)"
candidate="$(cd "$(dirname "$0")" && pwd)"
pg=/usr/lib/postgresql/17/bin
if [[ "$(uname -s)" == Darwin ]]; then pg="$(brew --prefix postgresql@17)/bin"; fi
export CCP_TEST_PG_BIN="$pg"
root="$(mktemp -d /tmp/ccp-lichess-sql-test.XXXXXX)"
trap '"$pg/pg_ctl" -D "$root/target" -m immediate stop >/dev/null 2>&1 || true; "$pg/pg_ctl" -D "$root/db" -m immediate stop >/dev/null 2>&1 || true; echo "Disposable SQL verification directory: $root"; du -sh "$root"; df -h /' EXIT
"$pg/initdb" -D "$root/db" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/socket"
# Unique private Unix socket, no TCP, no contact with an existing service.
"$pg/pg_ctl" -D "$root/db" -l "$root/server.log" -o "-h '' -k $root/socket -p 55437" -w start >/dev/null
unset PGURL PGSERVICE PGSERVICEFILE PGPASSWORD PGHOSTADDR DATABASE_URL SUPABASE_DB_URL
export PGHOST="$root/socket" PGPORT=55437 PGUSER=postgres PGDATABASE=postgres
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/synthetic-platform.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/baseline.log" 2>&1 || { tail -35 "$root/baseline.log"; exit 1; }
echo 'Exact canonical baseline installed with minimal Supabase platform fixtures'
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lichess-study-import.sql" >"$root/candidate.log" 2>&1 || { tail -35 "$root/candidate.log"; exit 1; }
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-handover.sql" >"$root/handover-ddl.log" 2>&1 || { tail -35 "$root/handover-ddl.log"; exit 1; }
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-recording-draft.sql" >"$root/draft-ddl.log" 2>&1 || { tail -35 "$root/draft-ddl.log"; exit 1; }
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-multiple-materials.sql" >"$root/multi-ddl.log" 2>&1 || { tail -35 "$root/multi-ddl.log"; exit 1; }
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/student-journal.sql" >"$root/journal-ddl.log" 2>&1 || { tail -35 "$root/journal-ddl.log"; exit 1; }
for input in skill-scale.legacy.synthetic.sql skill-scale.sql student-strength.sql student-custom-ratings.sql skill-scale.synthetic.sql student-strength.synthetic.sql student-custom-ratings.synthetic.sql; do
 "$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/$input" >"$root/$input.log" 2>&1 || { tail -40 "$root/$input.log"; exit 1; }
done
tail -3 "$root/skill-scale.synthetic.sql.log"
tail -3 "$root/student-strength.synthetic.sql.log"
tail -3 "$root/student-custom-ratings.synthetic.sql.log"
echo 'Candidate DDL installed'
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -v backup_output="$root/synthetic-backup.b64" -f "$candidate/lichess-study-import.synthetic.sql" >"$root/test.log" 2>&1 || { tail -45 "$root/test.log"; exit 1; }
tail -3 "$root/test.log"

bash "$candidate/run-lichess-race.sh" local
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-handover.synthetic.sql" >"$root/handover-test.log" 2>&1 || { tail -40 "$root/handover-test.log"; exit 1; }
tail -3 "$root/handover-test.log"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-recording-draft.synthetic.sql" >"$root/draft-test.log" 2>&1 || { tail -40 "$root/draft-test.log"; exit 1; }
tail -3 "$root/draft-test.log"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-multiple-materials.synthetic.sql" >"$root/multi-test.log" 2>&1 || { tail -40 "$root/multi-test.log"; exit 1; }
tail -3 "$root/multi-test.log"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/student-journal.synthetic.sql" >"$root/journal-test.log" 2>&1 || { tail -40 "$root/journal-test.log"; exit 1; }
tail -3 "$root/journal-test.log"


# Read back the exact exported content in a different cluster. Both the
# source and destination are created here with private Unix sockets only.
test -s "$root/synthetic-backup.b64"
"$pg/pg_ctl" -D "$root/db" -m fast -w stop >/dev/null
target="$root/target"
"$pg/initdb" -D "$target" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/target-socket"
"$pg/pg_ctl" -D "$target" -l "$root/target.log" -o "-h '' -k $root/target-socket -p 55438" -w start >/dev/null
export PGHOST="$root/target-socket" PGPORT=55438
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/synthetic-platform.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/target-baseline.log" 2>&1 || { tail -35 "$root/target-baseline.log"; exit 1; }
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lichess-study-import.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-handover.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-recording-draft.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lesson-multiple-materials.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/student-journal.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/skill-scale.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/student-strength.sql"
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/student-custom-ratings.sql"
# COPY the base64 representation rather than executing any payload as SQL.
{
 cat <<'SQL'
CREATE TEMP TABLE synthetic_backup(encoded text);
COPY synthetic_backup FROM STDIN;
SQL
 cat "$root/synthetic-backup.b64"
 printf '\\.\n'
 cat "$candidate/lichess-study-import.restore.synthetic.sql"
} | "$pg/psql" -X -v ON_ERROR_STOP=1 -q >"$root/target-restore.log" 2>&1 || { tail -40 "$root/target-restore.log"; exit 1; }
tail -3 "$root/target-restore.log"
"$pg/pg_ctl" -D "$target" -m fast -w stop >/dev/null
