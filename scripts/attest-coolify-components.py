#!/usr/bin/env python3
"""Read-only actual Docker image/volume identity observer; root-owned timer only.

No environment, logs, credentials or private row contents are emitted. Fail
closed during rolling replacement, missing source labels, wrong volume cohort,
or unhealthy dependency. Do not install before actual resource verification.
"""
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
    fmt='{"id":{{json .Id}},"image_id":{{json .Image}},"started_at":{{json .State.StartedAt}},"running":{{json .State.Running}},"health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}"none"{{end}},"service":{{json (index .Config.Labels "com.docker.compose.service")}},"project":{{json (index .Config.Labels "com.docker.compose.project")}},"managed":{{json (index .Config.Labels "coolify.managed")}},"mounts":[{{range $i,$m := .Mounts}}{{if $i}},{{end}}{"name":{{json $m.Name}},"type":{{json $m.Type}},"destination":{{json $m.Destination}}}{{end}}]}'
    return json.loads(docker("inspect","--format",fmt,container))

def collect(config,inspect=inspect_container,docker_call=docker):
    result={}
    projects=config["resources"]
    gate.require(set(config["services"])==set(COMPONENTS),"missing service inventory")
    gate.require(set(config["persistent_volumes"])=={"db","storage"},"invalid volume cohort")
    for component in COMPONENTS:
        project=projects[component]
        expected=config["services"][component]
        containers=docker_call("ps","--filter","label=com.docker.compose.project="+project,"--format","{{.ID}}").splitlines()
        records=[]; revisions=set(); seen=set()
        for identifier in containers:
            record=inspect(identifier)
            service=record["service"]
            gate.require(record["project"]==project and record["managed"]=="true" and record["running"],"wrong container ownership")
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
            records.append({k:record[k] for k in ("id","image_id","started_at","service","mounts")})
        gate.require(seen==set(expected) and len(revisions)==1,"incomplete or mixed component deployment")
        result[component]={"resource_uuid":project,"sha":next(iter(revisions)),
            "healthy":True,"containers":sorted(records,key=lambda x:x["service"])}
    return {"observed_at":time.time(),"components":result}

def main():
    gate.require(os.geteuid()==0,"root observer required")
    config=gate.checked_config(gate.read_root_json(gate.CONFIG))
    data=collect(config)
    path=gate.ATTESTATION
    path.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False) as f:
        tmp=Path(f.name)
        json.dump(data,f,sort_keys=True);f.write("\n");f.flush();os.fsync(f.fileno())
    os.chmod(tmp,0o644)
    os.replace(tmp,path)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        print("ATTESTATION_REFUSED",str(exc) if isinstance(exc,gate.Refused) else type(exc).__name__)
        raise SystemExit(1)
