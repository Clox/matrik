"""Safety boundary for automatic local retention at the activation cutoff."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "backup_local_retention", Path(__file__).resolve().parents[1] / "scripts/backup-local-retention.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class LocalRetentionTest(unittest.TestCase):
    def test_only_post_activation_unprotected_verified_points_can_be_removed(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            root = base / "backups"
            root.mkdir()
            old = root / "2026-12-10T18-00-00-000Z"
            new = root / "2026-12-10T20-00-00-000Z"
            held = root / "2026-12-10T21-00-00-000Z"
            for path in (old, new, held):
                path.mkdir()
                (path / "manifest.json").write_text(json.dumps({"includesEditorial": False}))
            (held / ".matrik-deployment-hold").write_text("{}")
            journal = base / "journal.jsonl"
            journal.write_text("")
            activation = base / "activation.json"
            activation.write_text(json.dumps({"firstManagedStamp": "2026-12-10T19-00-00-000Z"}))
            targets = base / "targets.json"
            targets.write_text(json.dumps([
                {"name": name, "repository": str(base / name), "passwordFile": str(base / "password"),
                 "rcloneConfig": str(base / "rclone")}
                for name in ("drive", "dropbox")]))
            env = dict(os.environ, MATRIK_BACKUP_DEST_DIR=str(root), MATRIK_PRODUCTION_JOURNAL=str(journal),
                       MATRIK_BACKUP_ACTIVATION_FILE=str(activation), MATRIK_OFFSITE_TARGETS_FILE=str(targets),
                       MATRIK_OFFSITE_LOCK=str(base / "shared.lock"))

            def fake_run(args, env=None):
                if args[0] == "node":
                    return json.dumps({"candidates": [str(old), str(new), str(held)]})
                return json.dumps([{"tags": ["matrik", "operational", "source:" + new.name]}])

            with patch.dict(os.environ, env, clear=True), patch.object(MODULE, "run", fake_run), \
                 patch.object(MODULE.sys, "argv", ["backup-local-retention.py", "--apply"]):
                MODULE.main()
            self.assertTrue(old.exists())
            self.assertFalse(new.exists())
            self.assertTrue(held.exists())


if __name__ == "__main__":
    unittest.main()
