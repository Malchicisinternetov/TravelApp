import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest
from test_deploy import MOCK_DOCKER

SCRIPT = Path(__file__).resolve().parents[2] / "scripts/site-access.sh"


@unittest.skipUnless(os.name == "posix" and shutil.which("bash") and shutil.which("openssl"), "Requires Linux deployment tools")
class InvitationScriptTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.app = root / "app"
        self.app.mkdir()
        (self.app / "current-release").write_text("ghcr.io/example/travelapp " + "a" * 40 + "-12\n")
        (root / ".env").write_text("# no production values\n")
        mock = root / "docker"
        mock.write_text(MOCK_DOCKER)
        mock.chmod(0o700)
        self.log = root / "calls.jsonl"
        self.env = dict(os.environ, PATH=f"{root}:{os.environ['PATH']}", TRAVELAPP_DEPLOY_ROOT=str(self.app), DOCKER_CALLS=str(self.log))

    def run_script(self, *args):
        return subprocess.run(["bash", str(SCRIPT), *args], env=self.env, capture_output=True, text=True, timeout=10)

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def test_create_stores_only_hash_and_prints_a_single_use_fragment_link(self):
        result = self.run_script("create", "https://travel.example.com", "3600")
        self.assertEqual(0, result.returncode, result.stderr)
        match = re.search(r"https://travel.example.com/invite#([a-f0-9]{64})", result.stdout)
        self.assertIsNotNone(match)
        code = match[1]
        invite_id = hashlib.sha256(code.encode()).hexdigest()
        self.assertIn("Invitation ID: " + invite_id, result.stdout)
        calls = self.calls()
        command = next(args for args in calls if "SET" in args)
        self.assertIn("travelapp:v1:site:invite:" + invite_id, command)
        self.assertEqual(["NX", "EX", "3600"], command[-3:])
        self.assertNotIn(code, json.dumps(calls))

    def test_revoke_removes_pending_invite_and_active_grant(self):
        invite_id = "a" * 64
        result = self.run_script("revoke", invite_id)
        self.assertEqual(0, result.returncode, result.stderr)
        command = self.calls()[0]
        self.assertEqual(["DEL", "travelapp:v1:site:invite:" + invite_id, "travelapp:v1:site:grant:" + invite_id], command[-3:])

    def test_malformed_url_expiry_and_identifier_are_rejected_before_docker(self):
        for args in [("create", "https://site.test;touch /tmp/unwanted"),
                     ("create", "https://site.test", "0"), ("create", "https://site.test", "604801"),
                     ("revoke", "../bad")]:
            with self.subTest(args=args):
                self.assertNotEqual(0, self.run_script(*args).returncode)
        self.assertEqual([], self.calls())
