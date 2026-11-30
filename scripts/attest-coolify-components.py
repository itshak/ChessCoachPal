#!/usr/bin/env python3
"""Read-only actual Docker image/volume identity observer; root-owned timer only.

No environment, logs, credentials or private row contents are emitted. Fail
closed during rolling replacement, missing source labels, wrong volume cohort,
or unhealthy dependency. Do not install before actual resource verification.
"""
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("gate",HERE/"component-release-gate.py")
gate=importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)
COMPONENTS=gate.COMPONENTS

def docker(*args):
    return subprocess.check_output(["/usr/bin/docker",*args],stderr=subprocess.DEVNULL,timeout=25).decode().strip()

def inspect_container(container):
    # Only these explicitly selected metadata fields are read from Docker.
    fmt='{"id":{{json .Id}},"image_id":{{json .Image}},"started_at":{{json .State.StartedAt}},"running":{{json .State.Running}},"health":{{with index .State "Health"}}{{json .Status}}{{else}}"none"{{end}},"service":{{json (index .Config.Labels "com.docker.compose.service")}},"project":{{json (index .Config.Labels "com.docker.compose.project")}},"application_uuid":{{json (index .Config.Labels "coolify.applicationUuid")}},"legacy_application_id":{{json (index .Config.Labels "coolify.applicationId")}},"pull_request":{{json (index .Config.Labels "coolify.pullRequestId")}},"image_ref":{{json .Config.Image}},"managed":{{json (index .Config.Labels "coolify.managed")}},"mounts":[{{range $i,$m := .Mounts}}{{if $i}},{{end}}{"name":{{json $m.Name}},"type":{{json $m.Type}},"destination":{{json $m.Destination}}}{{end}}]}'
    return json.loads(docker("inspect","--format",fmt,container))

def source_metadata(sha):
    repo=gate.STATE/"repository.git"
    def read(path):
        return subprocess.check_output(["/usr/sbin/runuser","-u","ccpdeploy","--","/usr/bin/git","-C",str(repo),"show",sha+":"+path],
            stderr=subprocess.DEVNULL,timeout=20,env={"PATH":"/usr/bin:/bin","HOME":str(gate.STATE),"GIT_TERMINAL_PROMPT":"0"})
    version=json.loads(read("package.json"))["version"]
    gate.require(gate.TAG.fullmatch("v"+version),"invalid source product version")
    return {"product_version":version,"schema_contract_sha256":hashlib.sha256(read("scripts/schema-freeze-lock.json")).hexdigest()}

def collect(config,inspect=inspect_container,docker_call=docker,source=source_metadata):
    result={}
    projects=config["resources"]
    gate.require(set(config["services"])==set(COMPONENTS),"missing service inventory")
    gate.require(set(config["persistent_volumes"])=={"db","storage"},"invalid volume cohort")
    for component in COMPONENTS:
        project=projects[component]
        expected=config["services"][component]
        frozen=config.get("frozen_legacy_infrastructure") if component=="infrastructure" else None
        # Coolify 4.7 uses applicationUuid; legacy deployments may have only
        # applicationId and the resource UUID as their Compose project.
        containers=set()
        for selector in ("label=coolify.applicationUuid="+project,"label=com.docker.compose.project="+project):
            containers.update(docker_call("ps","--filter",selector,"--format","{{.ID}}").splitlines())
        records=[]; revisions=set(); seen=set()
        for identifier in sorted(containers):
            record=inspect(identifier)
            owner=record.get("application_uuid")
            if not owner and record.get("legacy_application_id"):
                owner=record["project"]
            gate.require(owner==project and record["managed"]=="true" and record["running"] and
                record.get("pull_request") in (None,"","0"),"wrong container ownership or preview")
            service=record["service"]
            if component in gate.APPS:
                # Dockerfile service names can include the deployment suffix;
                # use the verified resource identity and one stable logical key.
                gate.require(set(expected)=={component},"invalid application service inventory")
                service=component
            gate.require(service in expected and service not in seen,"unexpected or duplicate active service")
            seen.add(service)
            rules=expected[service]
            gate.require(record["health"]=="healthy" or (rules.get("healthless") is True and record["health"]=="none"),"unhealthy service")
            if rules.get("revision_label") is True:
                label=docker_call("image","inspect","--format",'{{index .Config.Labels "org.opencontainers.image.revision"}}',record["image_id"])
                role=docker_call("image","inspect","--format",'{{index .Config.Labels "org.chesscoachpal.component"}}',record["image_id"])
                gate.require(gate.SHA.fullmatch(label) and role==component,"unverified built image")
                revisions.add(label)
            if component=="infrastructure" and service in config["persistent_volumes"]:
                mounts={m["destination"]:m["name"] for m in record["mounts"] if m["type"]=="volume"}
                gate.require(mounts==config["persistent_volumes"][service],"persistent volume cohort differs")
            runtime=None
            if component=="web":
                runtime=docker_call("exec",identifier,"node","--version")
                gate.require(re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+",runtime),"unverified Node runtime")
                runtime="Node "+runtime
            elif component=="mcp":
                runtime=docker_call("exec",identifier,"bun","--version")
                gate.require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",runtime),"unverified Bun runtime")
                runtime="Bun "+runtime
            elif service=="db":
                runtime=docker_call("exec",identifier,"postgres","--version")
                gate.require(runtime.startswith("postgres (PostgreSQL) "),"unverified PostgreSQL runtime")
            records.append({**{k:record[k] for k in ("id","image_id","image_ref","started_at","mounts")},
                            "service":service,"runtime":runtime})
        gate.require(seen==set(expected) and len(revisions)==(0 if frozen else 1),"incomplete or mixed component deployment")
        sha=frozen["actual_sha"] if frozen else next(iter(revisions))
        result[component]={"resource_uuid":project,"sha":sha,**source(sha),
            "healthy":True,"containers":sorted(records,key=lambda x:x["service"])}
        if frozen:
            result[component]["topology"]="frozen-legacy-combined"
            gate.verify_frozen(config,result[component])
    return {"observed_at":time.time(),"components":result}

def publish(data):
    path=gate.ATTESTATION
    path.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False) as f:
        tmp=Path(f.name)
        json.dump(data,f,sort_keys=True);f.write("\n");f.flush();os.fsync(f.fileno())
    os.chmod(tmp,0o644)
    os.replace(tmp,path)

def main():
    gate.require(os.geteuid()==0,"root observer required")
    try:
        config=gate.checked_config(gate.read_root_json(gate.CONFIG))
        publish(collect(config))
    except Exception:
        # A previously healthy snapshot must not survive an observed failure.
        publish({"observed_at":time.time(),"invalid":True})
        raise

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        print("ATTESTATION_REFUSED",str(exc) if isinstance(exc,gate.Refused) else type(exc).__name__)
        raise SystemExit(1)
