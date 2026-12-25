"""Exercise deployment ordering and failures; Docker and SSH are never contacted."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "deploy.sh"
PREFIX = "ghcr.io/example/travelapp"
TAG = "a" * 40 + "-12"
MOCK_DOCKER = '''#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
with open(os.environ["DOCKER_CALLS"], "a") as log:
    log.write(json.dumps(args) + "\\n")
failure = os.environ.get("FAIL_AT")
if args[0] == "compose":
    if "redis-cli" in args:
        print("OK" if "SET" in args else "2")
        sys.exit(0)
    if (failure == "pull" and "pull" in args) or (failure == "up" and "up" in args):
        sys.exit(1)
    if "ps" in args:
        print("frontend-container")
elif args[0] == "exec":
    if "--post-data={}" in args:
        print("  HTTP/1.1 " + ("502 Bad Gateway" if failure == "smoke" else "400 Bad Request"), file=sys.stderr)
        sys.exit(8)
    if "sh" in args:
        sys.exit(0 if os.environ.get("MOCK_SITE_ENABLED") == "true" else 1)
    if "-S" in args:
        status = "403 Forbidden" if os.environ.get("MOCK_SITE_ENABLED") == "true" else "200 OK"
        print("  HTTP/1.1 " + status, file=sys.stderr)
'''


@unittest.skipUnless(os.name == "posix" and shutil.which("bash") and shutil.which("flock"), "Requires Linux deployment tools")
class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.app = self.root / "app"
        self.release = self.app / "releases" / TAG
        self.release.mkdir(parents=True)
        self.script = self.release / "deploy.sh"
        shutil.copyfile(SCRIPT, self.script)
        for name in ("compose.yaml", "compose.production.yaml"):
            (self.release / name).write_text("# fixture\n")
        self.env_file = self.root / ".env"
        self.env_file.write_text("JWT_SECRET=do-not-log-this-secret\n")
        self.env_file.chmod(0o600)
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        docker = bin_dir / "docker"
        docker.write_text(MOCK_DOCKER)
        docker.chmod(0o700)
        self.log = self.root / "calls.jsonl"
        self.env = dict(os.environ, PATH=f"{bin_dir}:{os.environ['PATH']}", DOCKER_CALLS=str(self.log))

    def run_deploy(self, failure="", prefix=PREFIX, tag=TAG):
        return subprocess.run(
            ["bash", str(self.script), str(self.app), prefix, tag],
            env=dict(self.env, FAIL_AT=failure), text=True, capture_output=True, timeout=10,
        )

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def test_success_pulls_before_recreating_and_records_release(self):
        result = self.run_deploy()
        self.assertEqual(0, result.returncode, result.stderr)
        calls = self.calls()
        pull = next(i for i, args in enumerate(calls) if "pull" in args)
        up = next(i for i, args in enumerate(calls) if "up" in args)
        self.assertLess(pull, up)
        self.assertIn("--wait", calls[up])
        self.assertIn("--force-recreate", calls[up])
        self.assertIn("frontend", calls[up])
        self.assertEqual(f"{PREFIX} {TAG}\n", (self.app / "current-release").read_text())
        self.assertNotIn("do-not-log", result.stdout + result.stderr)
        self.assertFalse(any("down" in args or "--volumes" in args for args in calls))

    def test_previous_release_is_preserved(self):
        previous = f"{PREFIX} {'b' * 40}-11\n"
        (self.app / "current-release").write_text(previous)
        self.assertEqual(0, self.run_deploy().returncode)
        self.assertEqual(previous, (self.app / "previous-release").read_text())

    def test_private_site_is_a_successful_deployment(self):
        self.env["MOCK_SITE_ENABLED"] = "true"
        (self.release / "site-access.sh").write_text("# invitation helper\n")
        result = self.run_deploy()
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertEqual("# invitation helper\n", (self.app / "site-access.sh").read_text())

    def test_pull_failure_does_not_change_containers(self):
        result = self.run_deploy("pull")
        self.assertNotEqual(0, result.returncode)
        self.assertFalse(any("up" in args for args in self.calls()))
        self.assertFalse((self.app / "current-release").exists())

    def test_startup_and_smoke_failures_do_not_mark_release_successful(self):
        previous = f"{PREFIX} {'b' * 40}-11\n"
        (self.app / "current-release").write_text(previous)
        for failure in ("up", "smoke"):
            with self.subTest(failure=failure):
                result = self.run_deploy(failure)
                self.assertNotEqual(0, result.returncode)
                self.assertEqual(previous, (self.app / "current-release").read_text())

    def test_missing_environment_fails_before_docker(self):
        self.env_file.unlink()
        self.assertNotEqual(0, self.run_deploy().returncode)
        self.assertEqual([], self.calls())

    def test_public_environment_fails_before_docker(self):
        self.env_file.chmod(0o644)
        self.assertNotEqual(0, self.run_deploy().returncode)
        self.assertEqual([], self.calls())

    def test_invalid_image_coordinates_are_rejected(self):
        for prefix, tag in (("ghcr.io/owner/repo;echo bad", TAG), (PREFIX, "latest")):
            with self.subTest(prefix=prefix, tag=tag):
                self.assertNotEqual(0, self.run_deploy(prefix=prefix, tag=tag).returncode)
        self.assertEqual([], self.calls())
