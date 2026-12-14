#!/usr/bin/env bash
# Standalone PostgreSQL behavioral rehearsal; uses minimal synthetic auth/storage
# fixtures, not a running Supabase instance. Never use existing DB credentials.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../../../.." && pwd)"
candidate="$(cd "$(dirname "$0")" && pwd)"
pg=/usr/lib/postgresql/17/bin
root="$(mktemp -d "$(dirname "$repo")/ccp-lichess-sql-test.XXXXXX")"
trap '"$pg/pg_ctl" -D "$root/db" -m immediate stop >/dev/null 2>&1 || true; echo "Disposable SQL verification directory: $root"; du -sh "$root"; df -h /' EXIT
"$pg/initdb" -D "$root/db" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
mkdir "$root/socket"
# Unique private Unix socket, no TCP, no contact with an existing service.
"$pg/pg_ctl" -D "$root/db" -l "$root/server.log" -o "-h '' -k $root/socket -p 55437" -w start >/dev/null
unset PGURL PGSERVICE PGSERVICEFILE PGPASSWORD PGHOSTADDR DATABASE_URL SUPABASE_DB_URL
export PGHOST="$root/socket" PGPORT=55437 PGUSER=postgres PGDATABASE=postgres
"$pg/psql" -X -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.role() TO anon,authenticated,service_role;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name,'/') $$;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
SQL
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$repo/supabase/migrations/20261107000000_chesscoachpal_baseline.sql" >"$root/baseline.log" 2>&1 || { tail -35 "$root/baseline.log"; exit 1; }
echo 'Exact canonical baseline installed with minimal Supabase platform fixtures'
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lichess-study-import.sql" >"$root/candidate.log" 2>&1 || { tail -35 "$root/candidate.log"; exit 1; }
echo 'Candidate DDL installed'
"$pg/psql" -X -v ON_ERROR_STOP=1 -q -f "$candidate/lichess-study-import.synthetic.sql" >"$root/test.log" 2>&1 || { tail -45 "$root/test.log"; exit 1; }
tail -3 "$root/test.log"

bash "$candidate/run-lichess-race.sh" local
