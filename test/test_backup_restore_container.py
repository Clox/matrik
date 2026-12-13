"""Lifecycle and safe reuse checks for offsite restore verification."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location(
    "backup_offsite", Path(__file__).resolve().parents[1] / "scripts/backup-offsite.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class RestoreContainerTest(unittest.TestCase):
    def test_restore_container_is_unique_network_isolated_and_ready_checked(self):
        calls = []

        def docker(args):
            calls.append(args)
            return ""

        with patch.object(MODULE, "docker", docker), \
             patch.object(MODULE.secrets, "token_hex", side_effect=["a1b2c3d4e5f6", "0f1e2d3c4b5a"]), \
             patch.object(MODULE.os, "getpid", return_value=123), \
             patch.object(MODULE.time, "monotonic", side_effect=[0, 1, 0, 1]):
            first = MODULE.start_restore_test_container()
            second = MODULE.start_restore_test_container()

        self.assertNotEqual(first, second)
        for name in (first, second):
            run = next(args for args in calls if args[0] == "run" and name in args)
            self.assertEqual(run[run.index("--pull") + 1], "never")
            self.assertTrue(run[-1].startswith("postgres:17-alpine@sha256:"))
            self.assertIn("--network", run)
            self.assertEqual(run[run.index("--network") + 1], "none")
            self.assertIn(MODULE.RESTORE_TEST_LABEL, run)
            self.assertIn("--tmpfs", run)
            self.assertIn("/var/lib/postgresql/data:rw,nosuid,nodev,size=512m", run)
            self.assertNotIn("--publish", run)
            self.assertNotIn("--volume", run)
            self.assertIn(["exec", name, "pg_isready", "-U", "postgres"], calls)

    def test_cleanup_removes_only_labelled_owned_restore_containers(self):
        calls = []

        def docker(args):
            calls.append(args)
            return "container-one\ncontainer-two\n" if args[:3] == ["ps", "--all", "--quiet"] else ""

        with patch.object(MODULE, "docker", docker):
            MODULE.clean_stale_restore_test_containers()

        self.assertEqual(calls[0], ["ps", "--all", "--quiet", "--filter",
                                     "label=" + MODULE.RESTORE_TEST_LABEL])
        self.assertEqual(calls[1:], [["rm", "--force", "container-one"],
                                     ["rm", "--force", "container-two"]])

    def test_shared_offsite_lock_rejects_a_concurrent_restore_control(self):
        with tempfile.TemporaryDirectory() as temporary, \
             patch.dict(MODULE.os.environ, {"MATRIK_OFFSITE_LOCK": str(Path(temporary) / "offsite.lock")}):
            first = MODULE.lock()
            try:
                with self.assertRaises(BlockingIOError):
                    MODULE.lock()
            finally:
                first.close()
            second = MODULE.lock()
            second.close()

    def test_database_verification_always_removes_its_temporary_container(self):
        calls = []

        def run(command, *, env=None):
            calls.append((command, env))
            raise RuntimeError("restore verification failed")

        with patch.dict(MODULE.os.environ, {"MATRIK_RESTORE_TEST_CONTAINER": "legacy-static-name"}), \
             patch.object(MODULE, "start_restore_test_container", return_value="matrik-restore-test-123-random"), \
             patch.object(MODULE, "remove_restore_test_container") as remove, \
             patch.object(MODULE, "run", run):
            with self.assertRaisesRegex(RuntimeError, "restore verification failed"):
                MODULE.verify_database(Path("/private/backup"))

        remove.assert_called_once_with("matrik-restore-test-123-random")
        self.assertEqual(calls[0][1]["MATRIK_PG_CONTAINER"], "matrik-restore-test-123-random")
        self.assertNotEqual(calls[0][1]["MATRIK_PG_CONTAINER"], "legacy-static-name")

    def test_pending_snapshot_is_reused_only_for_exact_source_manifest(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source"
            source.mkdir()
            (source / "manifest.json").write_text('{"verified":true}\n')
            expected_hash = MODULE.sha256(source / "manifest.json")
            snapshots = [{"id": "snapshot-1", "time": "2026-12-13T12:00:00Z",
                          "tags": ["matrik", "editorial", "source:source"]}]
            calls = []

            def restic(_env, *args):
                calls.append(args)
                if args == ("snapshots", "--json"):
                    return json.dumps(snapshots)
                if args[0] == "restore":
                    target = Path(args[3]) / "repository" / "snapshot"
                    target.mkdir(parents=True)
                    (target / "manifest.json").write_text(json.dumps({
                        "format": "matrik-offsite-v1",
                        "sourceManifestSha256": expected_hash,
                        "files": {}, "requiredLocalFiles": []}))
                return ""

            with patch.object(MODULE, "restic", restic), \
                 patch.object(MODULE, "verify_database") as verify_db:
                result = MODULE.reuse_existing_snapshot({}, source, "editorial", set())

            self.assertEqual(result, "snapshot-1")
            verify_db.assert_called_once()
            self.assertIn(("check",), calls)

    def test_source_tag_does_not_match_another_backup_class_or_revision(self):
        snapshots = [
            {"id": "wrong-class", "tags": ["matrik", "operational", "source:source"]},
            {"id": "wrong-source", "tags": ["matrik", "editorial", "source:other"]},
            {"id": "unprotected", "tags": ["matrik", "editorial", "source:source"]},
        ]
        matches = MODULE.matching_source_snapshots(
            snapshots, "source", "editorial", {"deployment"})
        self.assertEqual(matches, [])

    def test_existing_snapshot_with_different_manifest_hash_is_not_reused(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source"
            source.mkdir()
            (source / "manifest.json").write_text('{"verified":true}\n')
            snapshots = [{"id": "snapshot-1", "tags": [
                "matrik", "editorial", "source:source"]}]

            def restic(_env, *args):
                if args == ("snapshots", "--json"):
                    return json.dumps(snapshots)
                if args[0] == "restore":
                    target = Path(args[3]) / "repository" / "snapshot"
                    target.mkdir(parents=True)
                    (target / "manifest.json").write_text(json.dumps({
                        "format": "matrik-offsite-v1",
                        "sourceManifestSha256": "different-source-hash",
                        "files": {}, "requiredLocalFiles": []}))
                return ""

            with patch.object(MODULE, "restic", restic), \
                 patch.object(MODULE, "verify_database") as verify_db:
                result = MODULE.reuse_existing_snapshot({}, source, "editorial", set())

            self.assertIsNone(result)
            verify_db.assert_not_called()


if __name__ == "__main__":
    unittest.main()
