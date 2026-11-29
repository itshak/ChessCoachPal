import importlib.util
import pathlib
import unittest
p=pathlib.Path(__file__).with_name("prepare-coolify-components.py")
spec=importlib.util.spec_from_file_location("prepare",p)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
class PreparationTests(unittest.TestCase):
    def setUp(self):
        self.app={"build_pack":"dockercompose","git_repository":"itshak/ChessCoachPal",
                  "destination":{"uuid":"destination-uuid","server":{"uuid":"server-uuid-123"}}}
    def test_no_deploy_or_domain(self):
        p=m.build_plan(self.app,"project-uuid-123","environment-uuid","main","a"*40)
        self.assertEqual(set(p),{"web","mcp"})
        for k,v in p.items():
            self.assertFalse(v["instant_deploy"])
            self.assertFalse(v["is_auto_deploy_enabled"])
            self.assertFalse(v["autogenerate_domain"])
            self.assertFalse(v["is_preview_deployments_enabled"])
            self.assertNotIn("domains",v)
            self.assertNotIn("environment_variables",v)
            self.assertEqual(v["build_pack"],"dockerfile")
        self.assertEqual(p["mcp"]["dockerfile_location"],"/Dockerfile.mcp")
        self.assertEqual(p["web"]["ports_exposes"],"3000")
    def test_unexpected_target_refused(self):
        with self.assertRaises(m.Refused):
            m.build_plan(self.app,"project-uuid-123","environment-uuid","main","HEAD")
        self.app["git_repository"]="other/repo"
        with self.assertRaises(m.Refused):
            m.build_plan(self.app,"project-uuid-123","environment-uuid","main","a"*40)
if __name__=="__main__":unittest.main()
