#!/usr/bin/env bash
# Render only, with dummy credentials. This script cannot start services.
set -euo pipefail
cd "$(dirname "$0")/.."
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cat >"$temp/dummy.env" <<'ENV'
APP_URL=https://web.example.invalid
SUPABASE_PUBLIC_URL=https://api.example.invalid
POSTGRES_PASSWORD=nonsecret
JWT_SECRET=nonsecret
ANON_KEY=nonsecret
SERVICE_ROLE_KEY=nonsecret
S3_PROTOCOL_ACCESS_KEY_ID=nonsecret
S3_PROTOCOL_ACCESS_KEY_SECRET=nonsecret
CCP_DB_DATA_VOLUME=verified-dummy-db-data
CCP_DB_CONFIG_VOLUME=verified-dummy-db-config
CCP_STORAGE_DATA_VOLUME=verified-dummy-storage
ENV
docker compose --project-name ccp-infra-preflight --env-file "$temp/dummy.env" -f docker-compose.infrastructure.yml config --format json >"$temp/default.json"
docker compose --project-name ccp-infra-preflight --env-file "$temp/dummy.env" -f docker-compose.infrastructure.yml --profile explicit-migration config --format json >"$temp/migration.json"
python3 - "$temp/default.json" "$temp/migration.json" <<'PY'
import json,sys
default,explicit=map(lambda p:json.load(open(p)),sys.argv[1:])
s=default["services"]
assert set(s)=={"db","auth","rest","storage","gateway","auth-templates"}
assert set(explicit["services"])==set(s)|{"migrate"}
assert explicit["services"]["migrate"]["profiles"]==["explicit-migration"]
for name,service in s.items():
    assert not service.get("ports"),f"{name} publishes a host port"
    assert set(service["networks"])==({"default","coolify"} if name=="gateway" else {"default"})
assert s["auth"]["environment"]["GOTRUE_DISABLE_SIGNUP"]=="true"
assert s["auth"]["environment"]["GOTRUE_MAILER_AUTOCONFIRM"]=="false"
for template in ["INVITE","CONFIRMATION","RECOVERY","EMAIL_CHANGE","MAGIC_LINK","REAUTHENTICATION"]:
    url=s["auth"]["environment"]["GOTRUE_MAILER_TEMPLATES_"+template]
    assert url=="http://auth-templates:8080/auth-email-templates/"+template.lower()+".html",url
volumes=default["volumes"]
assert len(volumes)==3
assert {v["name"] for v in volumes.values()}=={"verified-dummy-db-data","verified-dummy-db-config","verified-dummy-storage"}
assert all(v["external"] for v in volumes.values())
assert {m["target"] for m in s["db"]["volumes"]}=={"/var/lib/postgresql/data","/etc/postgresql-custom"}
assert {m["target"] for m in s["storage"]["volumes"]}=={"/var/lib/storage"}
assert s["auth-templates"]["read_only"]
assert not (s["auth-templates"].get("environment") or s["auth-templates"].get("env_file"))
print("INDEPENDENT_COMPOSE_PREFLIGHT_OK: no app/cron, explicit-only migration, existing volumes required, private Auth templates, no published ports")
PY
