#!/usr/bin/env python3
"""Configure only stopped independent ChessCoachPal applications.

Run locally on the deployment server as root using the operator's setup
credential. Values never leave the server except through its authenticated
loopback Coolify API. Default is a redacted, read-only plan; --apply is
explicit. This script never deploys or changes routes or infrastructure.
"""
import argparse
import json
import os
import re
import stat
import subprocess
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

API = "http://127.0.0.1:8000/api/v1"
ROOT = Path("/etc/chesscoachpal-secrets")
ID = re.compile(r"[a-zA-Z0-9-]{12,80}")
SHARED = (
    "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY", "MCP_PUBLIC_ORIGIN", "NEXT_PUBLIC_SITE_URL",
    "MCP_SESSION_ENCRYPTION_KEY", "TOKEN_ENCRYPTION_KEY",
    "CHESSCOACHPAL_DEPLOYMENT", "LICHESS_OAUTH_CLIENT_ID",
    "EMAIL_PROVIDER", "EMAIL_FROM_ADDRESS", "RESEND_API_KEY",
    "SMTP_HOST", "SMTP_PORT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT", "PUSH_ENDPOINT_HOSTS_EXTRA",
    "HOSTED_FREE_MAX_STUDENTS", "HOSTED_MONTHLY_PRICE_CENTS",
    "HOSTED_TRIAL_DAYS", "HOSTED_STRIPE_SECRET_KEY", "HOSTED_STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_ID_PRO_MONTHLY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
)
WEB = ("BETA_ACCESS_CODE", "BETA_EMAIL_VERIFICATION_ENABLED",
       "BETA_GOTRUE_EMAIL_AUTOCONFIRM", "BETA_GOTRUE_SIGNUP_DISABLED",
       "DISABLE_SIGNUP", "NEXT_PUBLIC_BETA_ONLY", "CRON_SECRET")
REQUIRED = SHARED[:8]
PUBLIC_BUILD = {"NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
                "NEXT_PUBLIC_BETA_ONLY"}
COMPONENTS = {"web": ("ChessCoachPal Web", "/Dockerfile", "3000"),
              "mcp": ("ChessCoachPal MCP", "/Dockerfile.mcp", "3001")}


class Refused(Exception):
    pass


def require(ok, message):
    if not ok:
        raise Refused(message)


def private_token():
    p = ROOT / "coolify-setup.token"
    for path, mode, kind in ((ROOT, 0o700, stat.S_ISDIR), (p, 0o600, stat.S_ISREG)):
        s = path.lstat()
        require(s.st_uid == 0 and stat.S_IMODE(s.st_mode) == mode and kind(s.st_mode),
                "unsafe credential file permissions")
    return p.read_text().strip()


def request(token, method, path, payload=None):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    req = urllib.request.Request(API + path, method=method, headers={
        "Authorization": "Bearer " + token, "Accept": "application/json",
        "Content-Type": "application/json"},
        data=json.dumps(payload).encode() if payload is not None else None)
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=25) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise Refused(f"Coolify {method} {path.rsplit('/',1)[-1]} HTTP {e.code}") from None


def docker(*args):
    return subprocess.check_output(["/usr/bin/docker", *args], stderr=subprocess.DEVNULL,
                                   timeout=20).decode().strip()


def source_environment(uuid, container):
    record = json.loads(docker("inspect", "--format",
        '{"owner":{{json (index .Config.Labels "coolify.applicationUuid")}},'
        '"legacy":{{json (index .Config.Labels "coolify.applicationId")}},'
        '"project":{{json (index .Config.Labels "com.docker.compose.project")}},'
        '"service":{{json (index .Config.Labels "com.docker.compose.service")}},'
        '"running":{{json .State.Running}},"env":{{json .Config.Env}}}', container))
    owner = record["owner"] or (record["project"] if record["legacy"] else None)
    require(owner == uuid and record["service"] == "app" and record["running"],
            "source is not the running combined application")
    values = dict(x.split("=", 1) for x in record["env"] if "=" in x)
    require(all(values.get(k) for k in REQUIRED), "source missing required runtime variables")
    require(values["NEXT_PUBLIC_SUPABASE_URL"] == "https://api.chesscoachpal.com"
            and values["MCP_PUBLIC_ORIGIN"] == "https://chesscoachpal.com",
            "unexpected public origin")
    return values


def environment(component, values):
    keys = SHARED + (WEB if component == "web" else ())
    selected = {k: values[k] for k in keys if k in values}
    selected["PORT"] = COMPONENTS[component][2]
    if component == "web":
        selected.update(HOSTNAME="0.0.0.0", CCP_MCP_STANDALONE="1")
    else:
        selected["MCP_BIND_HOST"] = "0.0.0.0"
    return [{"key": k, "value": v, "is_runtime": True,
             "is_buildtime": component == "web" and k in PUBLIC_BUILD,
             "is_literal": True, "is_multiline": "\n" in v, "is_preview": False}
            for k, v in sorted(selected.items())]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--existing", required=True)
    p.add_argument("--source-container", required=True)
    p.add_argument("--web", required=True)
    p.add_argument("--mcp", required=True)
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    require(os.geteuid() == 0, "root required")
    ids = [args.existing, args.web, args.mcp]
    require(all(ID.fullmatch(x) for x in ids) and len(set(ids)) == 3, "invalid resource IDs")
    token = private_token()
    existing = request(token, "GET", "/applications/" + args.existing)
    require(existing.get("uuid") == args.existing and existing.get("build_pack") == "dockercompose",
            "wrong source resource")
    values = source_environment(args.existing, args.source_container)
    plans = []
    for name in COMPONENTS:
        uuid = getattr(args, name)
        path = "/applications/" + uuid
        app = request(token, "GET", path)
        title, dockerfile, port = COMPONENTS[name]
        require(app.get("uuid") == uuid and app.get("name") == title
                and app.get("environment_id") == existing.get("environment_id")
                and app.get("destination_id") == existing.get("destination_id")
                and app.get("build_pack") == "dockerfile"
                and app.get("dockerfile_location") == dockerfile and app.get("ports_exposes") == port
                and not app.get("fqdn") and str(app.get("status")).startswith("exited")
                and (app.get("settings") or {}).get("is_auto_deploy_enabled") is False,
                "target must be the stopped, unrouted intended application")
        for selector in ("label=coolify.applicationUuid="+uuid, "label=com.docker.compose.project="+uuid):
            require(not docker("ps", "--filter", selector, "--format", "{{.ID}}"),
                    "unexpected running target")
        entries = environment(name, values)
        current = request(token, "GET", path + "/envs")
        require(isinstance(current, list), "unexpected env listing")
        wanted = {e["key"] for e in entries}
        require(all(e.get("key") in wanted and not e.get("is_preview") for e in current),
                "target already contains unreviewed environment variables")
        plans.append((name,path,entries))
        print(name, "runtime variables", len(entries), "public build keys",
              [e["key"] for e in entries if e["is_buildtime"]])
    if not args.apply:
        print("Plan only: no changes made")
        return
    for name,path,entries in plans:
        request(token, "PATCH", path, {"custom_docker_run_options":
            "--add-host=api.chesscoachpal.com:host-gateway",
            "is_auto_deploy_enabled": False, "include_source_commit_in_build": True})
        request(token, "PATCH", path+"/envs/bulk", {"data": entries})
        observed = request(token, "GET", path+"/envs")
        bykey = {e["key"]:e for e in observed if not e.get("is_preview")}
        require(set(bykey)=={e["key"] for e in entries}, "environment inventory mismatch")
        require(all(bool(bykey[e["key"]].get("is_runtime")) and
                    bool(bykey[e["key"]].get("is_buildtime")) == e["is_buildtime"]
                    for e in entries), "runtime/build-time permission mismatch")
        print(name, "configured and verified; no deployment requested")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        raise SystemExit(str(e) if isinstance(e, Refused) else type(e).__name__)
