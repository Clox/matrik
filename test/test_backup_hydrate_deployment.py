"""Isolated historical deployment hydration must require protected snapshots."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location(
    "backup_hydrate", Path(__file__).resolve().parents[1] / "scripts/backup-hydrate-deployment.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
SNAP = "a" * 64


class HydrateTest(unittest.TestCase):
    def test_protected_snapshot_is_verified_before_private_publication(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            targets = base / "targets.json"
            targets.write_text(json.dumps([{"name": "dropbox", "repository": "rclone:private",
                                            "passwordFile": "password", "rcloneConfig": "config"}]))
            root = base / "hydrated"
            def fake_restic(_env, action, *args):
                if action == "snapshots":
                    return json.dumps([{"id": SNAP, "tags": ["matrik", "editorial", "deployment",
                                                                "source:2026-12-10T12-00-00-000Z"]}])
                self.assertEqual(action, "restore")
                destination = Path(args[args.index("--target") + 1]) / "previous" / "snapshot"
                destination.mkdir(parents=True)
                (destination / "manifest.json").write_text("{}")
                return ""
            with patch.dict(os.environ, {"MATRIK_OFFSITE_LOCK": str(base / "lock")}), \
                 patch.object(MODULE.offsite, "restic", side_effect=fake_restic), \
                 patch.object(MODULE.offsite, "verify_files", return_value={
                     "source": "2026-12-10T12-00-00-000Z"}), \
                 patch.object(MODULE.offsite, "verify_database") as database:
                result = MODULE.hydrate("dropbox", SNAP, targets, root)
            self.assertTrue(result["verified"])
            self.assertTrue((Path(result["directory"]) / "manifest.json").is_file())
            self.assertEqual(Path(result["directory"]).stat().st_mode & 0o777, 0o700)
            database.assert_called_once()

    def test_unprotected_snapshot_is_refused(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            targets = base / "targets.json"
            targets.write_text(json.dumps([{"name": "drive", "repository": "rclone:private",
                                            "passwordFile": "password", "rcloneConfig": "config"}]))
            with patch.dict(os.environ, {"MATRIK_OFFSITE_LOCK": str(base / "lock")}), \
                 patch.object(MODULE.offsite, "restic", return_value=json.dumps([
                     {"id": SNAP, "tags": ["matrik", "editorial"]}])):
                with self.assertRaisesRegex(RuntimeError, "not a protected"):
                    MODULE.hydrate("drive", SNAP, targets, base / "hydrated")


if __name__ == "__main__":
    unittest.main()
