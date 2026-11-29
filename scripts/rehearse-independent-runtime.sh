#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p .runtime
exec 9>.runtime/adr0039-rehearsal.lock
flock -n 9
# Only locally installed, exact prebuilt baseline infrastructure images.
BUN_BIN="${BUN_BIN:-bun}"
"$BUN_BIN" services/mcp/build.mjs
if ss -lnt | grep -Eq ":(18439|18440) "; then echo "Rehearsal port occupied"; exit 1; fi
test "$(df --output=avail -k / | tail -1)" -gt 3400000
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

# Optional exact-container rehearsal; no production Docker network/socket or domains.
if [ "${CCP_PROXY_REHEARSAL:-0}" = 1 ]; then
  sudo -n docker image inspect ccp-adr0039-mcp:rehearsal >/dev/null
  sudo -n docker image inspect traefik:v3.6 >/dev/null
  cat > "$dir/route.yml" <<'YAML'
http:
  routers:
    web:
      rule: "Host(`127.0.0.1`)"
      priority: 1
      service: web
    mcp:
      rule: "Host(`127.0.0.1`) && (Path(`/mcp`) || Path(`/.well-known/oauth-protected-resource`) || Path(`/.well-known/oauth-protected-resource/mcp`) || Path(`/.well-known/oauth-authorization-server`) || Path(`/oauth/authorize`) || Path(`/oauth/register`) || Path(`/oauth/token`) || Path(`/oauth/revoke`))"
      priority: 100
      service: mcp
  services:
    web:
      loadBalancer:
        servers:
          - url: "http://web-fixture:8080"
    mcp:
      loadBalancer:
        servers:
          - url: "http://mcp:3001"
YAML
  chmod 644 "$dir/route.yml"
  # A tiny Web fixture serves the real application's service worker and
  # minimal precache targets. It is not a substitute for Next browser parity.
  cat > "$dir/web-fixture.conf" <<'NGINX'
worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 128; }
http {
  include /etc/nginx/mime.types;
  access_log off;
  client_body_temp_path /tmp/client_body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server {
    listen 8080;
    location = /health { default_type text/html; return 200 "<html><body>ok</body></html>"; }
    location = /sw.js { alias /usr/share/nginx/html/sw.js; default_type application/javascript; }
    location = /offline { return 200 "offline fixture"; }
    location = /icon/chesscoachpal.svg { return 200 "icon fixture"; }
    location / { return 404; }
  }
}
NGINX
  chmod 644 "$dir/web-fixture.conf"
  cat >> "$dir/override.yml" <<'YAML'
  web-fixture:
    image: ccp-adr0039-auth-templates:rehearsal
    volumes: ["./web-fixture.conf:/etc/nginx/nginx.conf:ro", "./public/sw.js:/usr/share/nginx/html/sw.js:ro"]
    read_only: true
    tmpfs: ["/tmp"]
    cap_drop: ["ALL"]
  mcp:
    image: ccp-adr0039-mcp:rehearsal
    read_only: true
    tmpfs: ["/tmp"]
    cap_drop: ["ALL"]
    security_opt: ["no-new-privileges:true"]
    environment:
      NEXT_PUBLIC_SUPABASE_URL: http://gateway:8000
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ${ANON_KEY}
      SUPABASE_SERVICE_ROLE_KEY: ${SERVICE_ROLE_KEY}
      MCP_PUBLIC_ORIGIN: http://127.0.0.1:18440
      MCP_SESSION_ENCRYPTION_KEY: ${MCP_SESSION_ENCRYPTION_KEY}
      TOKEN_ENCRYPTION_KEY: ${TOKEN_ENCRYPTION_KEY}
      EMAIL_PROVIDER: none
  proxy:
    image: traefik:v3.6
    command: ["--entrypoints.web.address=:8080", "--providers.file.filename=/etc/traefik/route.yml", "--api=false", "--log.level=ERROR"]
    ports: ["127.0.0.1:18440:8080"]
    volumes: ["./route.yml:/etc/traefik/route.yml:ro"]
YAML
  # Compose relative paths use the first file directory; use exact temporary file path.
  sed -i "s@\./route.yml:@$dir/route.yml:@;s@\./web-fixture.conf:@$dir/web-fixture.conf:@" "$dir/override.yml"
  printf 'MCP_SESSION_ENCRYPTION_KEY=%s\nTOKEN_ENCRYPTION_KEY=%s\n' "$MCP_SESSION_ENCRYPTION_KEY" "$(openssl rand -hex 32)" >> "$dir/env"
  dc up -d --no-build --wait --wait-timeout 90 mcp web-fixture proxy > "$dir/proxy-up.log" 2>&1 || { echo "proxy rehearsal start failed"; exit 1; }
  base=http://127.0.0.1:18440
  db_id=$(dc ps -q db)
  mcp_id=$(dc ps -q mcp)
  fixture_id=$(dc ps -q web-fixture)
  code(){ curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$base$1"; }
  test "$(code /health)" = 200
  test "$(code /mcp)" = 405
  test "$(code /mcp-other)" = 404
  test "$(code /.well-known/oauth-protected-resource)" = 200
  test "$(code /.well-known/oauth-protected-resource/mcp)" = 200
  test "$(code /.well-known/oauth-authorization-server)" = 200
  if [ "${CCP_PROXY_BROWSER_REHEARSAL:-0}" = 1 ]; then
    CCP_SYNTHETIC_PROXY_URL="$base" CCP_SYNTHETIC_BROWSER=1 node services/mcp/signed-rehearsal.mjs > "$dir/browser-signed.log" 2>&1 || {
      grep -E 'browser consent|AssertionError|TimeoutError| at .*signed-rehearsal|Error:' "$dir/browser-signed.log" | cut -c1-200 | tail -12
      exit 1
    }
    grep -E '^{"runtime"|browser consent' "$dir/browser-signed.log"
  fi
  dc stop web-fixture >/dev/null 2>&1
  test "$(code /health)" != 200
  CCP_SYNTHETIC_PROXY_URL="$base" node services/mcp/signed-rehearsal.mjs > "$dir/proxy-signed.log" 2>&1 || {
    grep -E 'AssertionError|actual:|expected:| at .*signed-rehearsal|Error:' "$dir/proxy-signed.log" | cut -c1-180 | tail -8
    exit 1
  }
  grep '^{"runtime"' "$dir/proxy-signed.log"
  test "$(dc ps -q db)" = "$db_id"
  test "$(dc ps -q mcp)" = "$mcp_id"
  dc start web-fixture >/dev/null 2>&1
  for i in 1 2 3 4 5; do [ "$(code /health)" = 200 ] && break; sleep 1; done
  test "$(code /health)" = 200
  dc stop mcp >/dev/null 2>&1
  test "$(code /health)" = 200
  test "$(code /mcp)" != 405
  test "$(dc ps -q db)" = "$db_id"
  test "$(dc ps -q web-fixture)" = "$fixture_id"
  dc up -d --no-deps --force-recreate --no-build --wait --wait-timeout 60 mcp > "$dir/mcp-recreate.log" 2>&1
  test "$(dc ps -q mcp)" != "$mcp_id"
  test "$(dc ps -q db)" = "$db_id"
  test "$(dc ps -q web-fixture)" = "$fixture_id"
  test "$(code /mcp)" = 405
  echo "TRAEFIK_EXACT_PATHS_AND_SIGNED_MCP_WEB_FIXTURE_OUTAGE_RECREATE_OK"
fi
