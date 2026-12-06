#!/usr/bin/env bash
set -euo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && -n "${RUNNER_TEMP:-}" ]]
[[ -z "${SUPABASE_DB_URL:-}" && -z "${DATABASE_URL:-}" && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]
mode="${CCP_RUNTIME_SCHEMA:-baseline}"
catalog="$RUNNER_TEMP/ccp-schema-types.json"
{
  printf 'BEGIN READ ONLY;\n'
  cat scripts/schema-freeze-metadata.sql
  printf 'ROLLBACK;\n'
} | docker exec -i supabase_db_chesscoachpal psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1 > "$catalog"
case "$mode" in
  baseline)
    node scripts/check-db-row-contracts.mjs "$catalog"
    generated="$RUNNER_TEMP/ccp-runtime-generated.ts"
    supabase gen types typescript --local --schema public > "$generated"
    cmp lib/supabase/successor-database.generated.ts "$generated"
    node scripts/check-successor-generated-contract.mjs "$catalog" "$generated"
    ;;
  successor)
    generated="$RUNNER_TEMP/ccp-runtime-generated.ts"
    supabase gen types typescript --local --schema public > "$generated"
    cmp lib/supabase/successor-database.generated.ts "$generated"
    node scripts/check-successor-generated-contract.mjs "$catalog" "$generated"
    ;;
  *) echo "Invalid runtime schema selection" >&2; exit 2 ;;
esac
