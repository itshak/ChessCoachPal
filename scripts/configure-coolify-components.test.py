import importlib.util
import pathlib
import unittest

p=pathlib.Path(__file__).with_name("configure-coolify-components.py")
spec=importlib.util.spec_from_file_location("configure",p)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ConfigureTests(unittest.TestCase):
    def setUp(self):
        self.values={k:"synthetic" for k in m.SHARED+m.WEB}
        self.values.update(POSTGRES_PASSWORD="not-for-apps",JWT_SECRET="not-for-apps",
            SERVICE_ROLE_KEY="not-for-apps",S3_PROTOCOL_ACCESS_KEY_SECRET="not-for-apps",
            COOLIFY_TOKEN="not-for-apps",R2_ENDPOINT="not-for-apps")
    def entries(self,component):
        return {x["key"]:x for x in m.environment(component,self.values)}
    def test_only_public_web_build_args(self):
        web=self.entries("web")
        mcp=self.entries("mcp")
        self.assertEqual({k for k,v in web.items() if v["is_buildtime"]},m.PUBLIC_BUILD)
        self.assertFalse(any(v["is_buildtime"] for v in mcp.values()))
        for entries in (web,mcp):
            self.assertTrue(all(v["is_runtime"] for v in entries.values()))
            self.assertFalse({"POSTGRES_PASSWORD","JWT_SECRET","SERVICE_ROLE_KEY",
                "S3_PROTOCOL_ACCESS_KEY_SECRET","COOLIFY_TOKEN","R2_ENDPOINT"} & set(entries))
    def test_same_canonical_credentials_and_split_runtime(self):
        web=self.entries("web"); mcp=self.entries("mcp")
        for k in m.REQUIRED:
            self.assertEqual(web[k]["value"],mcp[k]["value"])
        self.assertEqual(web["CCP_MCP_STANDALONE"]["value"],"1")
        self.assertEqual(web["PORT"]["value"],"3000")
        self.assertEqual(mcp["PORT"]["value"],"3001")
        self.assertNotIn("BETA_ACCESS_CODE",mcp)
        self.assertNotIn("CRON_SECRET",mcp)

if __name__=="__main__":
    unittest.main()
