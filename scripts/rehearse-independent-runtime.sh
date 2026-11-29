#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p .runtime
exec 9>.runtime/adr0039-rehearsal.lock
flock -n 9
# Only locally installed, exact prebuilt baseline infrastructure images.
BUN_BIN="${BUN_BIN:-bun}"
"$BUN_BIN" services/mcp/build.mjs
if ss -lnt | grep -q ":18439 "; then echo "Rehearsal port occupied"; exit 1; fi
test "$(df --output=avail -k / | tail -1)" -gt 4500000
project=ccp-adr0039-rehearsal
test -z "$(sudo -n docker ps -a --filter "label=com.docker.compose.project=$project" -q)"
for v in "$project-db" "$project-config" "$project-storage"; do ! sudo -n docker volume inspect "$v" >/dev/null 2>&1 || exit 1; done
sudo -n docker build --pull=false -q -f docker/supabase/Dockerfile.auth-templates -t ccp-adr0039-auth-templates:rehearsal . >/dev/null
dir=$(mktemp -d "$PWD/.runtime/rehearsal.XXXXXX")
chmod 700 "$dir"; umask 077
bash docker/supabase/generate-secrets.sh | grep -E '^[A-Z0-9_]+=' > "$dir/env"
cat >> "$dir/env" <<EOF
APP_URL=https://chesscoachpal.example
SUPABASE_PUBLIC_URL=http://127.0.0.1:18439
CCP_DB_DATA_VOLUME=$project-db
CCP_DB_CONFIG_VOLUME=$project-config
CCP_STORAGE_DATA_VOLUME=$project-storage
EOF
cat > "$dir/override.yml" <<'EOF'
services:
  gateway:
    networks: !override [default]
    ports: ["127.0.0.1:18439:8000"]
  auth-templates:
    image: ccp-adr0039-auth-templates:rehearsal
EOF
dc() { sudo -n docker compose -p "$project" --env-file "$dir/env" -f docker-compose.infrastructure.yml -f "$dir/override.yml" "$@"; }
cleanup(){ dc down --remove-orphans > "$dir/cleanup.log" 2>&1 || true; for v in "$project-db" "$project-config" "$project-storage"; do sudo -n docker volume rm "$v" >> "$dir/cleanup.log" 2>&1 || true; done; rm -f "$dir/env"; }
trap cleanup EXIT
for v in "$project-db" "$project-config" "$project-storage"; do sudo -n docker volume create "$v" >/dev/null; done
dc config --format json | python3 -c 'import json,sys; a=json.load(sys.stdin); assert set(a["services"]["gateway"]["networks"])=={"default"}; assert a["services"]["gateway"]["ports"][0]["host_ip"]=="127.0.0.1"; assert all(v["name"].startswith("ccp-adr0039-rehearsal-") for v in a["volumes"].values())'
dc up -d --no-build --wait --wait-timeout 100 > "$dir/up.log" 2>&1
dc --profile explicit-migration run --rm --no-deps migrate > "$dir/migrate.log" 2>&1
set -a; . "$dir/env"; set +a
export CCP_SYNTHETIC_REHEARSAL=1 NEXT_PUBLIC_SUPABASE_URL="$SUPABASE_PUBLIC_URL" NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" MCP_SESSION_ENCRYPTION_KEY="$(openssl rand -hex 32)"
for runtime in node "$BUN_BIN"; do
  if ! "$runtime" services/mcp/signed-rehearsal.mjs > "$dir/$(basename "$runtime").log" 2>&1; then
    echo "$runtime signed rehearsal FAILED"
    grep -E 'AssertionError|actual:|expected:| at .*signed-rehearsal|Error: ' "$dir/$(basename "$runtime").log" | cut -c1-200 | tail -8
    exit 1
  fi
  grep '^{"runtime"' "$dir/$(basename "$runtime").log"
done
