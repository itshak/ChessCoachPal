import importlib.util
import pathlib
import unittest

p=pathlib.Path(__file__).with_name("component-release-gate.py")
spec=importlib.util.spec_from_file_location("gate",p)
g=importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)

class GateTests(unittest.TestCase):
    def test_command(self):
        sha="1"*40
        self.assertEqual(g.parse_command("deploy v0.2.2 "+sha),("deploy","v0.2.2",sha))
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
if __name__=="__main__":
    unittest.main()
