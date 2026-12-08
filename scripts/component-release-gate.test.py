import importlib.util
import hashlib
import copy
import subprocess
import pathlib
import unittest
import tempfile
from unittest.mock import patch

p=pathlib.Path(__file__).with_name("component-release-gate.py")
spec=importlib.util.spec_from_file_location("gate",p)
g=importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

class GateTests(unittest.TestCase):
    def test_command(self):
        sha="1"*40
        self.assertEqual(g.parse_command("deploy v0.2.2 "+sha),("deploy","v0.2.2",sha))
        self.assertEqual(g.parse_command("plan v0.2.2 "+sha),("plan","v0.2.2",sha))
        self.assertEqual(g.parse_command("status"),("status",None,None))
        self.assertEqual(g.parse_command("deploy v0.3.1 "+sha+" 12345 2"),("deploy","v0.3.1",sha,"12345","2"))
        for s in ["deploy v0.3.1 "+sha+" 0 1","plan v0.3.1 "+sha+" 123 invalid","deploy main "+sha,"deploy v0.2.2 abc","deploy v0.2.2 "+sha+" web","deploy infrastructure","rollback web","status; id","deploy v0.2.2  "+sha]:
            with self.assertRaises(g.Refused):g.parse_command(s)
    def test_config(self):
        resources={"web":"web-resource-uuid","mcp":"mcp-resource-uuid","infrastructure":"infra-resource-uuid"}
        self.assertEqual(g.checked_config({"resources":resources,"enabled":True,"minimum_free_bytes":4*1024**3})["resources"],resources)
        for config in [{"resources":resources,"enabled":False,"minimum_free_bytes":4*1024**3},{"resources":dict.fromkeys(resources,"same-resource-uuid"),"enabled":True,"minimum_free_bytes":4*1024**3}]:
            with self.assertRaises(g.Refused):g.checked_config(config)
    def test_selection(self):
        a={n:{"sha":"1"*40} for n in g.COMPONENTS}
        target="2"*40
        def plan(*affected):
            return {n:{"affected":n in affected} for n in g.COMPONENTS}
        self.assertEqual(g.approved_order(plan(),a,target),[])
        self.assertEqual(g.approved_order(plan("web"),a,target),["web"])
        self.assertEqual(g.approved_order(plan("mcp"),a,target),["mcp"])
        with self.assertRaises(g.Refused):g.approved_order(plan("infrastructure"),a,target)
        with self.assertRaises(g.Refused):g.approved_order(plan("web","mcp"),a,target)
        approval={"target":target,"from":{n:"1"*40 for n in g.COMPONENTS},"mixed_version_verified":True,"order":["mcp","web"]}
        self.assertEqual(g.approved_order(plan("web","mcp"),a,target,approval),["mcp","web"])
        with self.assertRaises(g.Refused):g.approved_order(plan("web","mcp"),a,"3"*40,approval)
    def test_frozen_legacy_defer_only_reviewed_infrastructure(self):
        from unittest.mock import Mock
        old="1"*40;reviewed="2"*40;target="3"*40
        roles=("app","db","auth","rest","storage","gateway")
        pins={role:{"id":str(i)*64,"image_id":"sha256:"+str(i)*64,
            "image_ref":"legacy:"+old if role=="app" else "fixture:1","started_at":"time"}
            for i,role in enumerate(roles,1)}
        policy={"actual_sha":old,"reviewed_sha":reviewed,
                "schema_contract_sha256":"a"*64,"containers":pins}
        config={"resources":{"web":"web-resource-uuid","mcp":"mcp-resource-uuid","infrastructure":"infra-resource-uuid"},
                "enabled":True,"minimum_free_bytes":4*1024**3,
                "services":{"infrastructure":{role:{} for role in roles}},
                "frozen_legacy_infrastructure":policy}
        g.checked_config(config)
        actual={n:{"sha":reviewed} for n in g.APPS}
        actual["infrastructure"]={"sha":old,"topology":"frozen-legacy-combined","schema_contract_sha256":"a"*64,
            "containers":[{"service":role,**pin} for role,pin in pins.items()]}
        planner=Mock()
        def plan(*names):
            return {n:{"affected":n in names,"paths":[]} for n in g.COMPONENTS}
        planner.plan.side_effect=[plan("web","infrastructure"),plan("web")]
        with patch.object(g,"git") as git:
            selected=g.plan_for_release(config,actual,target,planner,"fixture")
            self.assertEqual(git.call_count,3)
        self.assertTrue(selected["infrastructure"]["affected"])
        self.assertTrue(selected["infrastructure"]["deferred"])
        self.assertEqual(g.approved_order(selected,actual,target,config=config),["web"])
        with self.assertRaises(g.Refused):g.approved_order(selected,actual,target)
        planner.plan.side_effect=[plan("web","infrastructure"),plan("web","infrastructure")]
        with patch.object(g,"git"):
            with self.assertRaises(g.Refused):g.plan_for_release(config,actual,target,planner,"fixture")
        actual["infrastructure"]["containers"][0]["started_at"]="changed"
        with self.assertRaises(g.Refused):g.approved_order(selected,actual,target,config=config)
        actual["infrastructure"]["containers"][0]["started_at"]="time"
        actual["infrastructure"]["schema_contract_sha256"]="b"*64
        with self.assertRaises(g.Refused):g.approved_order(selected,actual,target,config=config)
    def test_isolation(self):
        a={n:{"sha":"1"*40,"containers":[{"id":n}]} for n in g.COMPONENTS}
        b=dict(a);b["mcp"]={"sha":"2"*40,"containers":[{"id":"new"}]}
        g.unchanged(a,b,"mcp")
        with self.assertRaises(g.Refused):g.unchanged(a,b,"web")
    def test_dispatch_only_selected_resources(self):
        target="2"*40
        before={n:{"sha":"1"*40,"containers":[{"id":n}]} for n in g.COMPONENTS}
        calls=[]
        def deploy(config,name,tag,sha,actual):
            calls.append(name)
            return {**actual,name:{"sha":sha,"containers":[{"id":"new-"+name}]}}
        def run(*affected):
            return g.execute_plan({}, {n:{"affected":n in affected} for n in g.COMPONENTS},
                before,"v0.2.3",target,deploy=deploy)
        result,order=run("web")
        self.assertEqual(calls,["web"])
        self.assertEqual(order,["web"])
        self.assertEqual(result["mcp"],before["mcp"])
        self.assertEqual(result["infrastructure"],before["infrastructure"])
        calls.clear()
        result,order=run("mcp")
        self.assertEqual(calls,["mcp"])
        self.assertEqual(result["web"],before["web"])
        self.assertEqual(result["infrastructure"],before["infrastructure"])
        calls.clear()
        self.assertEqual(run(),(before,[]))
        with self.assertRaises(g.Refused):run("web","infrastructure")
        with self.assertRaises(g.Refused):run("web","mcp")
        self.assertEqual(calls,[])
    def test_same_schema_is_independent_of_component_selection(self):
        lock=b"synthetic schema contract\n"
        digest=hashlib.sha256(lock).hexdigest()
        actual={n:{"sha":"1"*40,"schema_contract_sha256":digest} for n in g.COMPONENTS}
        target="2"*40
        with patch.object(g.subprocess,"check_output",return_value=lock),patch.object(g,"git") as git:
            g.verify_same_schema("fixture",actual,target)
            git.assert_called_once_with("fixture","diff","--exit-code","1"*40,target,"--",
                "supabase/migrations","scripts/schema-freeze-lock.json","scripts/schema-transition-manifest.json")
            for name in g.COMPONENTS:
                bad=copy.deepcopy(actual)
                bad[name]["schema_contract_sha256"]="0"*64
                with self.assertRaises(g.Refused):g.verify_same_schema("fixture",bad,target)
            git.side_effect=subprocess.CalledProcessError(1,["git","diff"])
            with self.assertRaises(g.Refused):g.verify_same_schema("fixture",actual,target)

    def test_automatic_mixed_release_requires_exact_trusted_successful_job(self):
        target="4"*40
        actual={n:{"sha":str(i)*40} for i,n in enumerate(g.COMPONENTS,1)}
        plan={n:{"affected":n in g.APPS} for n in g.COMPONENTS}
        policy={"automatic_mixed_releases":True}
        run={"id":12345,"run_attempt":2,"status":"in_progress","head_sha":target,"head_branch":"main","event":"push",
             "path":".github/workflows/release.yml","repository":{"full_name":g.REPOSITORY},
             "head_repository":{"full_name":g.REPOSITORY}}
        job={"name":"Deploy / Mixed runtime check / "+g.mixed_evidence_name(actual,target),
             "run_id":12345,"run_attempt":2,"head_sha":target,"status":"completed","conclusion":"success"}
        def approve(a=actual,p=plan,c=policy,r=run,j=job,proof=("12345","2"),total=1):
            with patch.object(g,"git"),patch.object(g,"request",side_effect=[r,{"total_count":total,"jobs":[j]}]):
                return g.automatic_approval("fixture",c,a,target,proof,None,p)
        approval=approve()
        self.assertEqual(g.approved_order(plan,actual,target,approval,policy),["mcp","web"])
        calls=[]
        def deploy(config,name,tag,sha,before):
            calls.append(name)
            return {**before,name:{"sha":sha}}
        after,order=g.execute_plan(policy,plan,actual,"v0.3.1",target,approval,deploy)
        self.assertEqual(order,["mcp","web"])
        self.assertEqual(calls,["mcp","web"])
        self.assertEqual(after["infrastructure"],actual["infrastructure"])
        for kwargs in [
            {"c":{}},
            {"c":{**policy,"frozen_legacy_infrastructure":{}}},
            {"p":{**plan,"infrastructure":{"affected":True}}},
            {"p":{**plan,"web":{"affected":False}}},
            {"proof":()},
            {"r":{**run,"run_attempt":1}},
            {"r":{**run,"status":"completed","conclusion":"cancelled"}},
            {"r":{**run,"status":"completed","conclusion":"failure"}},
            {"r":{**run,"head_branch":"feature"}},
            {"r":{**run,"event":"pull_request"}},
            {"r":{**run,"path":".github/workflows/independent-runtime.yml"}},
            {"r":{**run,"head_repository":{"full_name":"another/repo"}}},
            {"j":{**job,"name":"unrelated"}},
            {"j":{**job,"conclusion":"failure"}},
            {"j":{**job,"status":"in_progress"}},
            {"j":{**job,"run_attempt":1}},
            {"j":{**job,"head_sha":"5"*40}},
            {"a":{**actual,"web":{"sha":"6"*40}}},
            {"total":2},
        ]:
            with self.subTest(kwargs=list(kwargs)):
                with self.assertRaises(g.Refused):approve(**kwargs)
        # An accepted manual retry still has to be main-ancestral; its
        # workflow commit may postdate the immutable release tag.
        r={**run,"event":"workflow_dispatch","head_sha":"7"*40,
           "path":".github/workflows/deploy-coolify-release.yml"}
        self.assertEqual(approve(r=r,j={**job,"head_sha":"7"*40})["order"],["mcp","web"])
        with self.assertRaises(g.Refused):approve(r={**r,"event":"release"})

    def test_project_credential_application_allowlist(self):
        config={"resources":{"web":"web-resource-uuid","mcp":"mcp-resource-uuid",
                "infrastructure":"infra-resource-uuid"},"credential_mode":"project"}
        sha="2"*40
        with tempfile.TemporaryDirectory() as tmp:
            state=pathlib.Path(tmp)
            (state/".config").mkdir()
            token=state/".config"/"coolify-web-token"
            token.write_text("synthetic-only")
            token.chmod(0o600)
            with patch.object(g,"STATE",state), patch.object(g,"request") as api:
                with self.assertRaises(g.Refused):g.component_call(config,"infrastructure")
                for name in g.APPS:
                    uuid=config["resources"][name]
                    p="/applications/"+uuid
                    call=g.component_call(config,name)
                    api.return_value={"uuid":uuid}
                    call("GET",p)
                    api.assert_called_with(g.API+p,"synthetic-only","GET",None)
                    for method,path,data in [
                        ("GET","/applications/infra-resource-uuid",None),
                        ("GET","/deployments/unknown-deployment",None),
                        ("POST","/deploy",{"uuid":"infra-resource-uuid","force":True,"cancel_previous":"queued"}),
                        ("POST","/deploy",{"uuid":uuid+",infra-resource-uuid","force":True,"cancel_previous":"queued"}),
                        ("PATCH",p,{"git_branch":"main","git_commit_sha":sha,"is_auto_deploy_enabled":False}),
                        ("PATCH",p,{"git_branch":"v0.2.3","git_commit_sha":sha,"is_auto_deploy_enabled":True}),
                        ("PATCH",p+"/envs/bulk",{"data":[]}),
                        ("POST",p+"/stop",None),
                        ("DELETE",p,None),
                    ]:
                        before=api.call_count
                        with self.assertRaises(g.Refused):call(method,path,data)
                        self.assertEqual(api.call_count,before)
                    call("PATCH",p,{"git_branch":"v0.2.3","git_commit_sha":sha,"is_auto_deploy_enabled":False})
                    api.return_value={"deployments":[{"resource_uuid":uuid,"deployment_uuid":"valid-deployment-uuid"}]}
                    call("POST","/deploy",{"uuid":uuid,"force":True,"cancel_previous":"queued"})
                    api.return_value={"status":"finished"}
                    call("GET","/deployments/valid-deployment-uuid")
                    api.return_value={"deployment_uuid":"valid-rollback-uuid"}
                    call("POST",p+"/rollback",{"commit":sha})
                    call("GET","/deployments/valid-rollback-uuid")
                token.chmod(0o644)
                with self.assertRaises(g.Refused):g.component_call(config,"web")

if __name__=="__main__":
    unittest.main()
