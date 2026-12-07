#!/usr/bin/env python3
"""Restricted, fail-closed application release gate candidate (ADR-0039).

Install only after live topology, attestation, permissions and rollback tests.
Infrastructure never deploys from the ordinary GitHub release identity.
"""
import fcntl
import hashlib
import importlib.util
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

CONFIG = Path("/etc/chesscoachpal-release/components.json")
STATE = Path("/var/lib/chesscoachpal-deploy")
ATTESTATION = Path("/var/lib/chesscoachpal-release/actual.json")
APPROVAL = Path("/etc/chesscoachpal-release/coordinated-release.json")
REPOSITORY = "itshak/ChessCoachPal"
API = "http://127.0.0.1:8000/api/v1"
TAG = re.compile(r"v(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?")
SHA = re.compile(r"[a-f0-9]{40}")
UUID = re.compile(r"[a-zA-Z0-9-]{12,80}")
IMAGE = re.compile(r"sha256:[a-f0-9]{64}")
COMPONENTS = ("web", "mcp", "infrastructure")
APPS = ("web", "mcp")

class Refused(Exception):
    pass

def require(ok, reason):
    if not ok:
        raise Refused(reason)

def parse_command(command):
    if command == "status":
        return ("status", None, None)
    parts = command.split(" ")
    require(len(parts) in (3,5) and parts[0] in ("plan", "deploy"), "invalid command")
    require(TAG.fullmatch(parts[1]) and SHA.fullmatch(parts[2]), "invalid tag/SHA")
    if len(parts)==5:
        require(all(re.fullmatch(r"[1-9][0-9]{0,15}",v) for v in parts[3:]),"invalid CI evidence identifiers")
    return tuple(parts)

def read_root_json(path):
    # Refuse user-writable configuration and symlinks.
    st = path.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_uid == 0 and not st.st_mode & 0o022,
            "untrusted operator configuration")
    return json.loads(path.read_text())

def checked_config(data):
    require(set(data["resources"]) == set(COMPONENTS), "missing component")
    ids = list(data["resources"].values())
    require(all(isinstance(i, str) and UUID.fullmatch(i) for i in ids) and len(set(ids)) == 3,
            "resource allowlist must contain three distinct UUIDs")
    require(data.get("credential_mode","per-resource") in ("per-resource","project"), "unsupported credential mode")
    require(data.get("enabled") is True, "component gate not activated")
    require(type(data.get("minimum_free_bytes")) is int and data["minimum_free_bytes"] >= 3*1024**3,
            "invalid disk reserve")
    require(type(data.get("automatic_mixed_releases",False)) is bool,"invalid automatic coordination policy")
    frozen=data.get("frozen_legacy_infrastructure")
    if frozen is not None:
        require(isinstance(frozen,dict) and set(frozen)=={"actual_sha","reviewed_sha","schema_contract_sha256","containers"},
                "invalid frozen infrastructure approval")
        require(all(isinstance(frozen[k],str) and SHA.fullmatch(frozen[k]) for k in ("actual_sha","reviewed_sha"))
                and re.fullmatch(r"[a-f0-9]{64}",frozen["schema_contract_sha256"]),"invalid frozen source approval")
        expected={"app","db","auth","rest","storage","gateway"}
        require(set(frozen["containers"])==expected and set(data["services"]["infrastructure"])==expected,
                "invalid frozen service inventory")
        for record in frozen["containers"].values():
            require(set(record)=={"id","image_id","image_ref","started_at"}
                    and re.fullmatch(r"[a-f0-9]{64}",record["id"]) and IMAGE.fullmatch(record["image_id"])
                    and isinstance(record["image_ref"],str) and record["image_ref"]
                    and isinstance(record["started_at"],str) and record["started_at"],"invalid frozen container identity")
        require(frozen["containers"]["app"]["image_ref"].endswith(":"+frozen["actual_sha"]),
                "legacy application source not pinned")
        require(not any(rule.get("revision_label") for rule in data["services"]["infrastructure"].values()),
                "frozen legacy images must not be described as independently built")
    return data

def verify_frozen(config, record):
    frozen=config["frozen_legacy_infrastructure"]
    require(record.get("topology")=="frozen-legacy-combined"
            and record.get("sha")==frozen["actual_sha"]
            and record.get("schema_contract_sha256")==frozen["schema_contract_sha256"],
            "frozen infrastructure source or schema changed")
    identities={x["service"]:{k:x[k] for k in ("id","image_id","image_ref","started_at")} for x in record["containers"]}
    require(identities==frozen["containers"] and len(identities)==len(record["containers"]),
            "frozen infrastructure container identity changed")

def snapshot(config, path=ATTESTATION, not_before=0):
    result = read_root_json(path)
    require(not_before <= result["observed_at"] and 0 <= time.time()-result["observed_at"] <= 180, "stale runtime attestation")
    require(not result.get("invalid"), "runtime observer reported failure")
    records = result["components"]
    require(set(records) == set(COMPONENTS), "incomplete runtime attestation")
    for name, record in records.items():
        require(record["resource_uuid"] == config["resources"][name], "resource identity changed")
        require(SHA.fullmatch(record["sha"]) and record["healthy"] is True, "unverified runtime")
        require(TAG.fullmatch("v"+record["product_version"]) and
                re.fullmatch(r"[a-f0-9]{64}",record["schema_contract_sha256"]),"missing actual version or schema contract")
        require(record["containers"] and all(IMAGE.fullmatch(x["image_id"]) for x in record["containers"]),
                "missing actual image identity")
    if config.get("frozen_legacy_infrastructure") is not None:
        verify_frozen(config,records["infrastructure"])
        require(all(r["schema_contract_sha256"]==config["frozen_legacy_infrastructure"]["schema_contract_sha256"] for r in records.values()),
                "mixed schema contract in frozen infrastructure mode")
    return records

def plan_for_release(config,actual,target,planner,repo):
    plan=planner.plan(target,{n:actual[n]["sha"] for n in COMPONENTS})
    frozen=config.get("frozen_legacy_infrastructure")
    if frozen is not None:
        verify_frozen(config,actual["infrastructure"])
        git(repo,"merge-base","--is-ancestor",frozen["actual_sha"],frozen["reviewed_sha"])
        git(repo,"merge-base","--is-ancestor",frozen["reviewed_sha"],target)
        # Check exact schema bytes via git diff. Never mark the pending infra revision as deployed.
        git(repo,"diff","--exit-code",frozen["actual_sha"],target,"--","scripts/schema-freeze-lock.json")
        remaining=planner.plan(target,{**{n:actual[n]["sha"] for n in APPS},
            "infrastructure":frozen["reviewed_sha"]})
        require(not remaining["infrastructure"]["affected"],"new infrastructure changes require separate operator deployment")
        if plan["infrastructure"]["affected"]:
            plan["infrastructure"]["deferred"]=True
            plan["infrastructure"]["reviewed_sha"]=frozen["reviewed_sha"]
    return plan


def verify_same_schema(repo,actual,target):
    # Compare the exact source lock bytes with every attested running component.
    # This is independent of the planner and is required even for one-app releases.
    lock=subprocess.check_output(["/usr/bin/git","-C",str(repo),"show",
        target+":scripts/schema-freeze-lock.json"],stderr=subprocess.DEVNULL,timeout=20)
    expected=hashlib.sha256(lock).hexdigest()
    require(all(x.get("schema_contract_sha256")==expected for x in actual.values()),
            "database/schema contract differs; separate operator cutover required")
    try:
        git(repo,"diff","--exit-code",actual["infrastructure"]["sha"],target,"--",
            "supabase/migrations","scripts/schema-freeze-lock.json","scripts/schema-transition-manifest.json")
    except subprocess.CalledProcessError:
        raise Refused("database baseline or manifest differs; separate operator cutover required") from None

def mixed_evidence_name(actual,target):
    return "ccp-mixed-"+ "-".join([target]+[actual[n]["sha"] for n in COMPONENTS])

def automatic_approval(repo,config,actual,target,proof,token,plan):
    """Trust only a successful exact-revision job from an allowed repo workflow.
    The restricted caller supplies identifiers, never a boolean approval.
    """
    require(config.get("automatic_mixed_releases") is True,"automatic coordination not activated")
    require(config.get("frozen_legacy_infrastructure") is None,"accept independent infrastructure before automatic coordination")
    require(not plan["infrastructure"]["affected"],"infrastructure change requires separate operator deployment")
    require(all(plan[n]["affected"] for n in APPS),"unexpected mixed-version evidence")
    require(len(proof)==2,"mixed-version CI evidence required")
    run_id,attempt=proof
    require(all(re.fullmatch(r"[1-9][0-9]{0,15}",v) for v in proof),"invalid CI evidence identifiers")
    endpoint="https://api.github.com/repos/"+REPOSITORY+"/actions/runs/"+run_id
    run=request(endpoint,token)
    require(run.get("id")==int(run_id) and run.get("run_attempt")==int(attempt),"CI evidence run or attempt mismatch")
    require(run.get("status")=="in_progress" or
        (run.get("status")=="completed" and run.get("conclusion")=="success"),
        "CI evidence run cancelled, failed or not active")
    require((run.get("repository") or {}).get("full_name")==REPOSITORY and
        (run.get("head_repository") or {}).get("full_name")==REPOSITORY,"CI evidence repository mismatch")
    require(run.get("path") in (".github/workflows/release.yml",".github/workflows/deploy-coolify-release.yml"),
        "CI evidence workflow not authorized")
    event=run.get("event")
    require(event in ("push","release","workflow_dispatch"),"CI evidence event not authorized")
    head=run.get("head_sha","")
    require(SHA.fullmatch(head),"invalid CI evidence source")
    if event=="release":
        require(head==target,"published event SHA mismatch")
    else:
        require(run.get("head_branch")=="main","CI evidence must run from main")
    git(repo,"merge-base","--is-ancestor",target,head)
    git(repo,"merge-base","--is-ancestor",head,"refs/remotes/origin/main")
    jobs=request(endpoint+"/attempts/"+attempt+"/jobs?per_page=100",token)
    entries=jobs.get("jobs",[])
    require(isinstance(entries,list) and jobs.get("total_count")==len(entries),"incomplete CI job inventory")
    suffix=mixed_evidence_name(actual,target)
    matches=[j for j in entries if isinstance(j.get("name"),str) and
        (j["name"]==suffix or j["name"].endswith(" / "+suffix))]
    require(len(matches)==1 and matches[0].get("status")=="completed" and
        matches[0].get("conclusion")=="success" and
        matches[0].get("run_id")==int(run_id) and matches[0].get("run_attempt")==int(attempt)
        and matches[0].get("head_sha")==head,"exact mixed-version CI evidence not successful")
    return {"target":target,"from":{n:actual[n]["sha"] for n in COMPONENTS},
        "mixed_version_verified":True,"order":["mcp","web"]}

def approved_order(plan, actual, target, approval=None, config=None):
    if plan["infrastructure"]["affected"]:
        require(config is not None and config.get("frozen_legacy_infrastructure") is not None
                and plan["infrastructure"].get("deferred") is True
                and plan["infrastructure"].get("reviewed_sha")==config["frozen_legacy_infrastructure"]["reviewed_sha"],
                "infrastructure change requires a separate operator deployment")
        verify_frozen(config,actual["infrastructure"])
    chosen = [name for name in APPS if plan[name]["affected"]]
    if len(chosen) < 2:
        return chosen
    require(approval is not None, "shared change requires reviewed mixed-version order")
    require(approval.get("target") == target and approval.get("from") == {n:actual[n]["sha"] for n in COMPONENTS}
            and approval.get("mixed_version_verified") is True, "approval is stale or incomplete")
    order = approval.get("order", [])
    require(len(order) == 2 and set(order) == set(chosen), "invalid coordinated order")
    return order

def unchanged(before, after, updated):
    for name in COMPONENTS:
        if name != updated:
            require(before[name] == after[name], "unaffected component changed")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def request(url, token=None, method="GET", data=None):
    headers = {"Accept":"application/json", "User-Agent":"ChessCoachPal-component-release"}
    if token:
        headers["Authorization"] = "Bearer "+token
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, headers=headers, method=method,
        data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=35) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        raise Refused("authorized API request failed: HTTP "+str(exc.code)) from None

def git(repo, *args):
    # Fixed argv only, no user-supplied shell fragments or remote URL.
    return subprocess.check_output(["/usr/bin/git", "-C", str(repo), *args],
        stderr=subprocess.DEVNULL, timeout=120,
        env={"PATH":"/usr/bin:/bin","HOME":str(STATE),"GIT_TERMINAL_PROMPT":"0"}).decode().strip()

def validate_release(repo, tag, sha, token):
    require(git(repo, "remote", "get-url", "origin") in (
        "https://github.com/"+REPOSITORY+".git", "git@github.com:"+REPOSITORY+".git"),
        "unexpected source repository")
    result=request("https://api.github.com/repos/"+REPOSITORY+"/releases/tags/"+tag,token)
    require(result.get("tag_name")==tag and result.get("published_at") and not result.get("draft"),
            "release not published")
    git(repo,"fetch","--no-tags","origin","+refs/heads/main:refs/remotes/origin/main",
        "refs/tags/"+tag+":refs/tags/"+tag)
    require(git(repo,"rev-parse","refs/tags/"+tag+"^{commit}")==sha,"release tag SHA mismatch")
    git(repo,"merge-base","--is-ancestor",sha,"refs/remotes/origin/main")

def load_planner(repo):
    p=Path(__file__).with_name("component-release-plan.py")
    spec=importlib.util.spec_from_file_location("release_plan",p)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    # Fixed installed script, never execute code from the target release.
    module.git=lambda *args:subprocess.check_output(["/usr/bin/git","-C",str(repo),*args],
        stderr=subprocess.DEVNULL,timeout=60)
    return module

def wait_deployment(call, uuid):
    require(isinstance(uuid,str) and UUID.fullmatch(uuid),"missing deployment identifier")
    end=time.monotonic()+2400
    while time.monotonic()<end:
        record=call("GET","/deployments/"+uuid)
        status=record.get("status")
        if status=="finished":
            return
        require(status not in ("failed","cancelled","cancelled-by-user"),"deployment failed")
        time.sleep(10)
    raise Refused("deployment state uncertain; stop further changes")

def wait_snapshot(config, component, sha, not_before):
    end=time.monotonic()+240
    while time.monotonic()<end:
        try:
            current=snapshot(config,not_before=not_before)
            if current[component]["sha"]==sha:
                return current
        except (Refused,OSError,ValueError,KeyError):
            pass
        time.sleep(5)
    raise Refused("exact healthy runtime was not attested")

def component_call(config, name):
    """Restrict calls to an approved application, even with a project token.

    The operator can choose separate resource credentials or one project-
    scoped credential. The latter is broader at the API provider; the
    root-owned gate must never expose an arbitrary request interface.
    """
    require(name in APPS, "unsupported application")
    uuid = config["resources"][name]
    require(UUID.fullmatch(uuid) and uuid != config["resources"]["infrastructure"],
            "invalid application resource")
    mode = config.get("credential_mode", "per-resource")
    require(mode in ("per-resource", "project"), "unsupported credential mode")
    filename = "coolify-web-token" if mode == "project" else "coolify-"+name+"-token"
    p = STATE/".config"/filename
    st = p.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid()
            and stat.S_IMODE(st.st_mode) == 0o600, "untrusted deployment credential")
    token = p.read_text().strip()
    require(token, "missing deployment credential")
    app_path = "/applications/"+uuid
    deployments = set()

    def call(method, path, data=None):
        if method == "GET":
            allowed = (path in (app_path, app_path+"/rollback-images")
                       or path.startswith("/deployments/") and
                       path[len("/deployments/"):] in deployments)
            require(allowed and data is None, "read outside application allowlist")
        elif method == "PATCH":
            require(path == app_path and isinstance(data,dict)
                    and set(data) == {"git_branch","git_commit_sha","is_auto_deploy_enabled"}
                    and isinstance(data["git_branch"],str) and TAG.fullmatch(data["git_branch"])
                    and isinstance(data["git_commit_sha"],str) and SHA.fullmatch(data["git_commit_sha"])
                    and data["is_auto_deploy_enabled"] is False, "write outside application allowlist")
        elif method == "POST":
            deploy = path == "/deploy" and data == {"uuid":uuid,"force":True,"cancel_previous":"queued"}
            rollback = (path == app_path+"/rollback" and isinstance(data,dict)
                        and set(data) == {"commit"} and isinstance(data["commit"],str)
                        and SHA.fullmatch(data["commit"]))
            require(deploy or rollback, "deployment outside application allowlist")
        else:
            raise Refused("unsupported API method")
        result = request(API+path,token,method,data)
        if method == "POST" and path == "/deploy":
            entries = result.get("deployments", [])
            require(len(entries)==1 and entries[0].get("resource_uuid")==uuid,
                    "unexpected deployment resource")
            deployment = entries[0].get("deployment_uuid")
            require(isinstance(deployment,str) and UUID.fullmatch(deployment),
                    "invalid deployment identifier")
            deployments.add(deployment)
        if method == "POST" and path == app_path+"/rollback":
            deployment = result.get("deployment_uuid")
            require(isinstance(deployment,str) and UUID.fullmatch(deployment),
                    "invalid rollback identifier")
            deployments.add(deployment)
        return result
    return call

def deploy_one(config,name,tag,sha,before):
    uuid=config["resources"][name]
    call=component_call(config,name)
    app=call("GET","/applications/"+uuid)
    require(app.get("uuid")==uuid and app.get("build_pack")=="dockerfile",
            "unexpected application type or ID")
    require((app.get("settings") or {}).get("is_auto_deploy_enabled") is False,"auto deploy not confirmed disabled")
    require(shutil.disk_usage("/").free>=config["minimum_free_bytes"],"insufficient disk reserve")
    # Only local, attested prior image rollback is accepted. No schema rollback.
    previous=before[name]["sha"]
    images=call("GET","/applications/"+uuid+"/rollback-images")
    entries=images if isinstance(images,list) else images.get("images",[])
    require(any(x.get("tag")==previous and x.get("source")=="local"
                for x in entries),"prior exact image is not confirmed retained")
    call("PATCH","/applications/"+uuid,{"git_branch":tag,"git_commit_sha":sha,"is_auto_deploy_enabled":False})
    queued=call("POST","/deploy",{"uuid":uuid,"force":True,"cancel_previous":"queued"})
    ids=[x["deployment_uuid"] for x in queued.get("deployments",[])
         if x.get("resource_uuid")==uuid and x.get("deployment_uuid")]
    require(len(ids)==1,"ambiguous deployment response")
    try:
        wait_deployment(call,ids[0])
        after=wait_snapshot(config,name,sha,time.time())
        unchanged(before,after,name)
        return after
    except Refused:
        # Avoid racing an in-flight/unknown deployment; only rollback after
        # Coolify attests a terminal deployment. Stop on all ambiguous states.
        status=call("GET","/deployments/"+ids[0]).get("status")
        require(status in ("finished","failed","cancelled","cancelled-by-user"),
                "deployment uncertain; automatic rollback refused")
        queued=call("POST","/applications/"+uuid+"/rollback",{"commit":previous})
        wait_deployment(call,queued.get("deployment_uuid"))
        restored=wait_snapshot(config,name,previous,time.time())
        unchanged(before,restored,name)
        require(restored[name]["containers"][0]["image_id"]==before[name]["containers"][0]["image_id"],
                "rollback image identity mismatch")
        raise Refused("candidate failed; previous image verified, release stopped")

def execute_plan(config, plan, actual, tag, sha, approval=None, deploy=None):
    if deploy is None:
        deploy=deploy_one
    order=approved_order(plan,actual,sha,approval,config)
    for name in order:
        updated=deploy(config,name,tag,sha,actual)
        unchanged(actual,updated,name)
        require(updated[name]["sha"]==sha,"updated component SHA mismatch")
        actual=updated
    return actual,order

def main():
    action,tag,sha,*proof=parse_command(os.environ.get("SSH_ORIGINAL_COMMAND",""))
    config=checked_config(read_root_json(CONFIG))
    with open(STATE/"component-release.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        actual=snapshot(config)
        if action=="status":
            print(json.dumps(actual,sort_keys=True));return
        repo=STATE/"repository.git"
        keyfile=STATE/".config"/"github-release-read-token"
        token=keyfile.read_text().strip() if keyfile.exists() else None
        validate_release(repo,tag,sha,token)
        for item in actual.values():
            git(repo,"merge-base","--is-ancestor",item["sha"],sha)
        verify_same_schema(repo,actual,sha)
        plan=plan_for_release(config,actual,sha,load_planner(repo),repo)
        approval=read_root_json(APPROVAL) if APPROVAL.exists() else None
        if proof:
            approval=automatic_approval(repo,config,actual,sha,proof,token,plan)
        if action=="plan":
            order=approved_order(plan,actual,sha,approval,config)
            print(json.dumps({"components":plan,"deployment_order":order},sort_keys=True));return
        actual,order=execute_plan(config,plan,actual,tag,sha,approval)
        print("DEPLOYMENT_VERIFIED",tag,sha,",".join(order) or "no affected components")
if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        # No remote exception bodies, URLs, tokens or untrusted output.
        print("DEPLOYMENT_REFUSED",str(exc) if isinstance(exc,Refused) else type(exc).__name__,file=sys.stderr)
        sys.exit(1)
