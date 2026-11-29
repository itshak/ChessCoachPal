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
                self.rows[cid]={"id":cid,"image_id":image,"started_at":"time","running":True,
                    "health":"healthy","service":svc,"project":project,"managed":"true",
                    "mounts":[{"destination":k,"name":v,"type":"volume"} for k,v in volumes.items()]}
    def docker(self,*args):
        if args[0]=="ps":
            return "\n".join(self.ids[args[2].split("=",2)[2]])
        if args[0]=="image":
            return "1"*40 if "revision" in args[3] else self.images[args[-1]]
        raise AssertionError(args)
    def collect(self):
        return a.collect(self.config,self.rows.__getitem__,self.docker)
    def test_valid_snapshot(self):
        snapshot=self.collect()
        self.assertEqual(set(snapshot["components"]),set(G.COMPONENTS))
        self.assertEqual(snapshot["components"]["mcp"]["sha"],"1"*40)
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
        self.ids[self.config["resources"]["infrastructure"]].append("container-db")
        with self.assertRaises(G.Refused):self.collect()

if __name__=="__main__":
    unittest.main()
