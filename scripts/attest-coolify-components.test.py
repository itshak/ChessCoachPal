import importlib.util
import pathlib
import unittest

p=pathlib.Path(__file__).with_name("attest-coolify-components.py")
spec=importlib.util.spec_from_file_location("attestation",p)
a=importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)
G=a.gate
class ObserverTests(unittest.TestCase):
    def setUp(self):
        self.config={"resources":{"web":"web-uuid-000000","mcp":"mcp-uuid-000000","infrastructure":"infra-uuid-000000"},"services":{
            "web":{"web":{"revision_label":True}},"mcp":{"mcp":{"revision_label":True}},
            "infrastructure":{"db":{"revision_label":True},"storage":{}}},
            "persistent_volumes":{"db":{"/db":"preserved-db"},"storage":{"/storage":"preserved-storage"}}}
        self.ids={}
        self.rows={}
        self.images={}
        for comp,services in self.config["services"].items():
            project=self.config["resources"][comp]
            self.ids[project]=[]
            for svc in services:
                cid="container-"+svc
                image="sha256:"+str(len(self.rows)+1)*64
                self.ids[project].append(cid)
                self.images[image]=comp
                volumes=self.config["persistent_volumes"].get(svc,{})
                self.rows[cid]={"id":cid,"image_id":image,"image_ref":"synthetic:1","started_at":"time","running":True,
                    "health":"healthy","service":svc,"project":project,"application_uuid":project,"managed":"true",
                    "mounts":[{"destination":k,"name":v,"type":"volume"} for k,v in volumes.items()]}
    def docker(self,*args):
        if args[0]=="ps":
            return "\n".join(self.ids[args[2].split("=",2)[2]])
        if args[0]=="image":
            return "1"*40 if "revision" in args[3] else self.images[args[-1]]
        if args[0]=="exec":
            return {"node":"v24.13.0","bun":"1.4.5","postgres":"postgres (PostgreSQL) 17.6"}[args[2]]
        raise AssertionError(args)
    def collect(self):
        return a.collect(self.config,self.rows.__getitem__,self.docker,
            lambda sha:{"product_version":"0.2.1","schema_contract_sha256":"a"*64})
    def test_valid_snapshot(self):
        snapshot=self.collect()
        self.assertEqual(set(snapshot["components"]),set(G.COMPONENTS))
        self.assertEqual(snapshot["components"]["mcp"]["sha"],"1"*40)
        self.assertEqual(snapshot["components"]["mcp"]["containers"][0]["runtime"],"Bun 1.4.5")
        self.assertEqual(snapshot["components"]["web"]["product_version"],"0.2.1")
    def test_frozen_legacy_requires_exact_runtime(self):
        old="2"*40
        project=self.config["resources"]["infrastructure"]
        roles=("app","db","auth","rest","storage","gateway")
        expected={role:{} for role in roles}
        self.config["services"]["infrastructure"]=expected
        pins={}
        self.ids[project]=[]
        for i,role in enumerate(roles,1):
            cid="legacy-"+role
            image="sha256:"+str(i)*64
            volumes=self.config["persistent_volumes"].get(role,{})
            self.ids[project].append(cid)
            pin={"id":str(i)*64,"image_id":image,
                 "image_ref":"legacy:"+old if role=="app" else "fixture:1","started_at":"time"}
            pins[role]=pin
            self.rows[cid]={**pin,"running":True,"health":"healthy","service":role,
                "project":project,"application_uuid":project,"managed":"true",
                "mounts":[{"destination":k,"name":v,"type":"volume"} for k,v in volumes.items()]}
        self.config["frozen_legacy_infrastructure"]={"actual_sha":old,"reviewed_sha":"3"*40,
            "schema_contract_sha256":"a"*64,"containers":pins}
        snap=self.collect()
        infra=snap["components"]["infrastructure"]
        self.assertEqual(infra["topology"],"frozen-legacy-combined")
        self.assertEqual(infra["sha"],old)
        self.rows["legacy-db"]["started_at"]="changed"
        with self.assertRaises(G.Refused):self.collect()
        self.rows["legacy-db"]["started_at"]="time"
        self.rows["legacy-db"]["mounts"][0]["name"]="wrong"
        with self.assertRaises(G.Refused):self.collect()
    def test_volume_mismatch(self):
        self.rows["container-db"]["mounts"][0]["name"]="unexpected"
        with self.assertRaises(G.Refused):self.collect()
    def test_unhealthy_and_missing(self):
        self.rows["container-mcp"]["health"]="unhealthy"
        with self.assertRaises(G.Refused):self.collect()
        self.rows["container-mcp"]["health"]="healthy"
        self.ids[self.config["resources"]["web"]]=[]
        with self.assertRaises(G.Refused):self.collect()
    def test_duplicate_writer(self):
        self.rows["container-db-duplicate"]={**self.rows["container-db"],"id":"container-db-duplicate"}
        self.ids[self.config["resources"]["infrastructure"]].append("container-db-duplicate")
        with self.assertRaises(G.Refused):self.collect()

if __name__=="__main__":
    unittest.main()
