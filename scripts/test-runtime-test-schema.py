#!/usr/bin/env python3
"""Test disposable provisioning decisions with fake executables, no database."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
HELPER = ROOT / "scripts/start-runtime-test-schema.sh"
CANDIDATE = "openspec/changes/2026-12-01-mixed-mode-attendance-and-financial-contracts/schema-candidate"
BASE = "supabase/migrations/20261107000000_chesscoachpal_baseline.sql"

class RuntimeSchemaTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="ccp-runtime-test-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.runner = self.root / "runner"
        self.runner.mkdir()
        self.log = self.root / "calls"
        for path, body in {
            BASE:"baseline SQL",
            CANDIDATE+"/assembled-draft.sql":"successor SQL",
            "supabase/config.toml":'project_id = "chesscoachpal"\n[db.seed]\nenabled = true\n[other]\nenabled = true\n',
            "scripts/coaching-successor-synthetic-seed.sql":"synthetic seed",
            "public/auth-email-templates/test.html":"test",
        }.items():
            dest=self.root/path
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_text(body)
        review={"baseline_sha256":self.digest(BASE),"draft_sha256":self.digest(CANDIDATE+"/assembled-draft.sql")}
        (self.root/CANDIDATE/"assembly-review.json").write_text(json.dumps(review))
        self.fake("docker", """#!/bin/bash
set -eu
if [[ "$1" == ps ]]; then
 printf '%s' "${FAKE_EXISTING_CONTAINER:-}"
else
 printf 'seed:%s\n' "$(cat)" >> "$FAKE_LOG"
fi
""")
        self.fake("supabase", r"""#!/bin/bash
set -eu
printf '%s:%s\n' "$*" "$(cat supabase/migrations/*.sql)" >> "$FAKE_LOG"
grep -A1 '^\[db.seed\]' supabase/config.toml | tail -1 >> "$FAKE_LOG"
""")
        self.env={**os.environ,"PATH":str(self.bin)+":"+os.environ["PATH"],"CI":"true","GITHUB_ACTIONS":"true","RUNNER_TEMP":str(self.runner),"FAKE_LOG":str(self.log)}
        for key in ("SUPABASE_DB_URL","DATABASE_URL","SUPABASE_ACCESS_TOKEN","FAKE_EXISTING_CONTAINER"):
            self.env.pop(key,None)
    def digest(self,p):
        return hashlib.sha256((self.root/p).read_bytes()).hexdigest()
    def fake(self,name,body):
        path=self.bin/name
        path.write_text(body)
        path.chmod(0o755)
    def execute(self,mode="successor",**env):
        return subprocess.run(["bash",str(HELPER)],cwd=self.root,env={**self.env,"CCP_RUNTIME_SCHEMA":mode,**env},capture_output=True,text=True)
    def test_successor_only_in_scratch(self):
        result=self.execute()
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(self.log.read_text().splitlines(),["start:successor SQL","enabled = false","db reset --yes:successor SQL","enabled = false","seed:synthetic seed"])
        self.assertEqual((self.root/BASE).read_text(),"baseline SQL")
        self.assertIn("enabled = true",(self.root/"supabase/config.toml").read_text())
        self.assertEqual(list(self.runner.iterdir()),[])
    def test_baseline_keeps_seed_and_source(self):
        result=self.execute("baseline")
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(self.log.read_text().splitlines(),["start:baseline SQL","enabled = true","db reset --yes:baseline SQL","enabled = true"])
    def test_refuses_unsafe_destination_and_unknown_mode(self):
        for mode,env in [("bad",{}),("successor",{"CI":"false"}),("successor",{"DATABASE_URL":"postgres://external"}),("successor",{"FAKE_EXISTING_CONTAINER":"supabase_db_chesscoachpal"})]:
            self.assertNotEqual(self.execute(mode,**env).returncode,0)
        self.assertFalse(self.log.exists())
    def test_refuses_changed_candidate_or_baseline(self):
        (self.root/CANDIDATE/"assembled-draft.sql").write_text("unexpected SQL")
        self.assertNotEqual(self.execute().returncode,0)
        self.assertFalse(self.log.exists())

if __name__ == "__main__":
    unittest.main()
