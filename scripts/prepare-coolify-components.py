#!/usr/bin/env python3
"""Prepare stopped, unrouted ChessCoachPal application resources via Coolify API.

Never deploy, attach volumes, clone credentials, change infrastructure, or
modify an existing resource. Use an authorized project-administrator token
supplied locally through a private token file. Default is read-only plan.
"""
import argparse
import json
import re
import urllib.error
import urllib.request
from pathlib import Path

API = "http://127.0.0.1:8000/api/v1"
REPO = "https://github.com/itshak/ChessCoachPal"
SHA = re.compile(r"[a-f0-9]{40}")
ID = re.compile(r"[a-zA-Z0-9-]{12,80}")
COMPONENTS = {
    "web": ("ChessCoachPal Web", "/Dockerfile", "3000", "/icon/chesscoachpal.svg"),
    "mcp": ("ChessCoachPal MCP", "/Dockerfile.mcp", "3001", "/health/ready"),
}

class Refused(Exception):
    pass

def require(ok, message):
    if not ok:
        raise Refused(message)

def build_plan(existing, project, environment, ref, sha):
    require(SHA.fullmatch(sha), "exact commit SHA required")
    require(re.fullmatch(r"(?:[a-zA-Z0-9][a-zA-Z0-9._/-]*)", ref) and
            ".." not in ref and not ref.endswith("/"), "invalid Git ref")
    require(ID.fullmatch(project) and ID.fullmatch(environment), "invalid project/environment")
    require(existing.get("build_pack") == "dockercompose", "expected combined Compose resource")
    repo = existing.get("git_repository") or ""
    require(repo.removesuffix(".git") in (REPO, "itshak/ChessCoachPal"),
            "unexpected Git repository")
    dest = existing.get("destination") or {}
    server = (dest.get("server") or {}).get("uuid")
    destination = dest.get("uuid")
    require(isinstance(server,str) and ID.fullmatch(server) and
            isinstance(destination,str) and ID.fullmatch(destination),
            "server/destination identity absent")
    payloads = {}
    for component,(name,dockerfile,port,health) in COMPONENTS.items():
        payloads[component] = dict(
            project_uuid=project,environment_uuid=environment,server_uuid=server,
            destination_uuid=destination,name=name,git_repository=REPO,
            git_branch=ref,git_commit_sha=sha,build_pack="dockerfile",
            dockerfile_location=dockerfile,base_directory="/",ports_exposes=port,
            instant_deploy=False,autogenerate_domain=False,
            is_auto_deploy_enabled=False,is_preview_deployments_enabled=False,
            use_build_server=False,health_check_enabled=True,health_check_path=health,
            health_check_port=port,health_check_method="GET",health_check_scheme="http",
            health_check_return_code=200,include_source_commit_in_build=True,
            is_stripprefix_enabled=False,stop_grace_period=30,docker_images_to_keep=2)
    return payloads

def request(token,method,path,data=None):
    headers={"Authorization":"Bearer "+token,"Accept":"application/json",
             "Content-Type":"application/json"}
    req=urllib.request.Request(API+path,method=method,headers=headers,
                               data=json.dumps(data).encode() if data is not None else None)
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):return None
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=25) as response:
            return json.load(response)
    except urllib.error.HTTPError as e:
        # Never echo response bodies (they can contain private configuration).
        raise Refused("Coolify "+method+" "+path.split("/")[-1]+" HTTP "+str(e.code)) from None

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--token-file",required=True,type=Path)
    parser.add_argument("--existing",required=True)
    parser.add_argument("--project",required=True)
    parser.add_argument("--environment",required=True)
    parser.add_argument("--ref",required=True)
    parser.add_argument("--sha",required=True)
    parser.add_argument("--component",choices=tuple(COMPONENTS),required=True)
    parser.add_argument("--apply",action="store_true")
    args=parser.parse_args()
    require(ID.fullmatch(args.existing),"invalid source application")
    token=args.token_file.read_text().strip()
    require(bool(token),"empty credential")
    existing=request(token,"GET","/applications/"+args.existing)
    require(existing.get("uuid")==args.existing,"wrong source application")
    project=request(token,"GET","/projects/"+args.project)
    environments=project.get("environments") or []
    matching=[e for e in environments if e.get("uuid")==args.environment]
    require(len(matching)==1 and matching[0].get("id")==existing.get("environment_id"),
            "existing resource not in requested environment")
    payload=build_plan(existing,args.project,args.environment,args.ref,args.sha)[args.component]
    apps=request(token,"GET","/applications")
    require(isinstance(apps,list),"unexpected application listing")
    names=[a for a in apps if a.get("name")==payload["name"]]
    require(not names,"named resource already exists; inspect it instead of duplicating")
    if not args.apply:
        print(json.dumps(payload,indent=2))
        return
    result=request(token,"POST","/applications/public",payload)
    uuid=result.get("uuid")
    require(isinstance(uuid,str) and ID.fullmatch(uuid),"missing created resource identity")
    # A scoped credential may not be able to read the new resource; do not
    # broaden its permissions or assume a failed read means creation failed.
    print(json.dumps({"created":args.component,"uuid":uuid,"deployment_requested":False}))
if __name__=="__main__":
    try:main()
    except Exception as e:
        raise SystemExit(str(e) if isinstance(e,Refused) else type(e).__name__)
