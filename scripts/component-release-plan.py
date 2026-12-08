#!/usr/bin/env python3
"""Pure component selection from actual deployed commits; no deploy side effects.

Caller must validate the release, ancestry and live runtime inventory first.
Infrastructure changes always require an explicit separate approval.
"""
import argparse
import json
import re
import subprocess
from pathlib import PurePosixPath

COMPONENTS = ("web", "mcp", "infrastructure")
SHA = re.compile(r"[0-9a-f]{40}")

def affected(path):
    if path.startswith(("docs/", "openspec/", ".github/", "e2e/", "services/mcp/e2e/")) or path in (
        "README.md", "CHANGELOG.md", "AGENTS.md", "LICENSE", ".gitignore",
    ):
        return set()
    if path.endswith((".test.ts", ".test.tsx", ".test.mjs", ".test.py", ".spec.ts", ".spec.tsx")):
        return set()
    # Source-only validation and release controls do not run inside any
    # component. Changing them requires reviewing/installing the controls,
    # not restarting a healthy application or the database.
    if path in {
        "scripts/component-release-plan.py", "scripts/component-release-gate.py",
        "scripts/release.mjs", "scripts/release-check.mjs",
        "scripts/attest-coolify-components.py", "scripts/prepare-coolify-components.py",
        "scripts/configure-coolify-components.py", "scripts/rehearse-independent-runtime.sh",
        "scripts/check-independent-compose.sh", "scripts/check-coolify-compose.sh",
        "scripts/mcp-website-parity.json", "scripts/build-workspace-review-index.mjs",
        "scripts/coolify-release-gate.py", "scripts/ark-ui-foundation-audit.mjs",
        "services/mcp/signed-rehearsal.mjs",
        "services/mcp/smoke.mjs",
    }:
        return set()
    if path=="docker-compose.coolify.yml":
        return set(COMPONENTS)
    if path.startswith(("docker/", "supabase/")) or path.startswith("docker-compose"):
        return {"infrastructure"}
    if path.startswith("public/auth-email-templates/"):
        return {"web", "infrastructure"}
    if path.startswith("services/mcp/") or path.startswith("Dockerfile.mcp"):
        return {"mcp"}
    if path.startswith(("app/", "components/", "public/", "styles/")) or path in (
        "Dockerfile", "next.config.ts", "next.config.mjs", "postcss.config.mjs",
    ):
        # OAuth/MCP route wrappers are also a boundary requiring coordinated review.
        if path.startswith(("app/oauth/", "app/mcp/", "app/.well-known/")):
            return {"web", "mcp"}
        return {"web"}
    # The split build has its own Dockerfile-specific ignore file.
    if path==".dockerignore":
        return {"web"}
    if path.startswith(("lib/", "i18n/", "assets/")) or path in (
        "package.json", "package-lock.json", "tsconfig.json",
    ):
        return {"web", "mcp"}
    # Unknown paths and release scripts: fail safe, never assume a harmless edit.
    return set(COMPONENTS)

def git(*args):
    return subprocess.check_output(["git", *args])

def verify_sha(value):
    if not SHA.fullmatch(value):
        raise ValueError("expected exact lowercase commit SHA")
    if git("rev-parse", "--verify", value+"^{commit}").decode().strip()!=value:
        raise ValueError("not an exact commit SHA")

def version_only(path, current, target):
    """Only ignore the root product-version fields, never dependency edits."""
    if path not in ("package.json", "package-lock.json"):
        return False
    try:
        a,b=(json.loads(git("show",sha+":"+path)) for sha in (current,target))
        for data in (a,b):
            if not isinstance(data,dict) or not isinstance(data.get("version"),str):
                return False
            version=data.pop("version")
            if path=="package-lock.json":
                root=data.get("packages",{}).get("")
                if not isinstance(root,dict) or root.get("version")!=version:
                    return False
                root.pop("version")
        return a==b
    except (subprocess.CalledProcessError, ValueError, TypeError, KeyError, AttributeError):
        return False

def plan(target, deployed):
    verify_sha(target)
    if set(deployed)!=set(COMPONENTS):
        raise ValueError("actual deployed SHA required for every component")
    result={}
    for name in COMPONENTS:
        current=deployed[name]
        verify_sha(current)
        # Deletions/renames include both paths, and rollback uses the same diff.
        raw=git("diff", "--no-renames", "--name-only", "-z", current, target, "--")
        paths=[p.decode("utf-8", "strict") for p in raw.split(b"\0") if p]
        if any(PurePosixPath(p).is_absolute() or ".." in PurePosixPath(p).parts for p in paths):
            raise ValueError("unexpected repository path")
        changes=[p for p in paths if name in affected(p) and not version_only(p,current,target)]
        result[name]={"current":current,"target":target,"affected":bool(changes),
                      "paths":changes,"requires_explicit_approval":name=="infrastructure" and bool(changes)}
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--target",required=True)
    for name in COMPONENTS:
        p.add_argument("--"+name,required=True)
    args=p.parse_args()
    print(json.dumps(plan(args.target,{n:getattr(args,n) for n in COMPONENTS}),indent=2))

if __name__=="__main__":
    main()
