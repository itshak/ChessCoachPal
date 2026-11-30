import importlib.util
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
        for s in ["deploy main "+sha,"deploy v0.2.2 abc","deploy v0.2.2 "+sha+" web","deploy infrastructure","rollback web","status; id","deploy v0.2.2  "+sha]:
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
