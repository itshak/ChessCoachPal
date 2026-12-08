import importlib.util
import pathlib
import subprocess
import tempfile
import unittest
import os
import json

p=pathlib.Path(__file__).with_name("component-release-plan.py")
spec=importlib.util.spec_from_file_location("release_plan",p)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class SelectionTests(unittest.TestCase):
    def test_boundaries(self):
        for path,expected in (
            ("docs/CHANGE.md",set()),
            (".gitignore",set()),
            ("scripts/component-release-gate.py",set()),
            ("scripts/release.mjs",set()),
            ("scripts/release-check.mjs",set()),
            ("scripts/ark-ui-foundation-audit.mjs",set()),
            ("scripts/configure-coolify-components.test.py",set()),
            ("services/mcp/e2e/playwright.config.ts",set()),
            ("services/mcp/signed-rehearsal.mjs",set()),
            (".dockerignore",{"web"}),
            ("Dockerfile.mcp.dockerignore",{"mcp"}),
            ("app/dashboard/page.tsx",{"web"}),
            ("services/mcp/server.mjs",{"mcp"}),
            ("lib/server/agent-tools.ts",{"web","mcp"}),
            ("package-lock.json",{"web","mcp"}),
            ("docker-compose.infrastructure.yml",{"infrastructure"}),
            ("public/auth-email-templates/invite.html",{"web","infrastructure"}),
            ("unclassified.config",set(m.COMPONENTS)),
        ):
            self.assertEqual(m.affected(path),expected)
    def test_actual_shas_and_rollback(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            try:
                os.chdir(tmp)
                def git(*args):
                    return subprocess.check_output(["git",*args],stderr=subprocess.DEVNULL).decode().strip()
                git("init"); git("config","user.name","Synthetic"); git("config","user.email","test@example.invalid")
                def commit(path):
                    f=pathlib.Path(path); f.parent.mkdir(parents=True,exist_ok=True)
                    f.write_text("synthetic");git("add",path);git("commit","-m",path)
                    return git("rev-parse","HEAD")
                a=commit("docs/base.md")
                b=commit("app/dashboard/page.tsx")
                c=commit("services/mcp/server.mjs")
                out=m.plan(c,{"web":b,"mcp":a,"infrastructure":a})
                self.assertFalse(out["web"]["affected"])
                self.assertTrue(out["mcp"]["affected"])
                self.assertFalse(out["infrastructure"]["affected"])
                audit=commit("scripts/ark-ui-foundation-audit.mjs")
                self.assertFalse(any(v["affected"] for v in m.plan(audit,dict.fromkeys(m.COMPONENTS,c)).values()))
                d=commit("docker-compose.infrastructure.yml")
                self.assertTrue(m.plan(d,dict.fromkeys(m.COMPONENTS,c))["infrastructure"]["requires_explicit_approval"])
                self.assertTrue(m.plan(a,dict.fromkeys(m.COMPONENTS,d))["web"]["affected"])
                with self.assertRaises(ValueError):
                    m.plan("HEAD",dict.fromkeys(m.COMPONENTS,a))
            finally:
                os.chdir(old)
    def test_version_only_and_actual_dependency_change(self):
        old=os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            try:
                os.chdir(tmp)
                def git(*args):
                    return subprocess.check_output(["git",*args],stderr=subprocess.DEVNULL).decode().strip()
                git("init");git("config","user.name","Synthetic");git("config","user.email","test@example.invalid")
                def write(version,dependency,gui=False):
                    pathlib.Path("package.json").write_text(json.dumps({"name":"ccp","version":version,"dependencies":{"x":dependency}}))
                    pathlib.Path("package-lock.json").write_text(json.dumps({"name":"ccp","version":version,"packages":{"":{"version":version,"dependencies":{"x":dependency}},"node_modules/x":{"version":dependency}}}))
                    if gui:
                        p=pathlib.Path("app/page.tsx");p.parent.mkdir(exist_ok=True);p.write_text("GUI")
                    git("add",".");git("commit","-m",version);return git("rev-parse","HEAD")
                a=write("0.2.2","1.0.0")
                b=write("0.2.3","1.0.0",True)
                out=m.plan(b,dict.fromkeys(m.COMPONENTS,a))
                self.assertTrue(out["web"]["affected"])
                self.assertFalse(out["mcp"]["affected"])
                self.assertFalse(out["infrastructure"]["affected"])
                c=write("0.2.4","1.0.0",True)
                out=m.plan(c,{"web":b,"mcp":a,"infrastructure":a})
                self.assertFalse(any(v["affected"] for v in out.values()))
                d=write("0.2.5","2.0.0",True)
                out=m.plan(d,{"web":b,"mcp":a,"infrastructure":a})
                self.assertTrue(out["web"]["affected"])
                self.assertTrue(out["mcp"]["affected"])
                self.assertFalse(out["infrastructure"]["affected"])
            finally:
                os.chdir(old)
if __name__=="__main__":
    unittest.main()
