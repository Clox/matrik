"""Safety boundary for automatic local retention at the activation cutoff."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from datetime import datetime, timezone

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
                 patch.object(MODULE, "deployment_candidates", return_value=([], [])), \
                 patch.object(MODULE.sys, "argv", ["backup-local-retention.py", "--apply"]):
                MODULE.main()
            self.assertTrue(old.exists())
            self.assertFalse(new.exists())
            self.assertTrue(held.exists())

    def test_deployment_release_requires_seven_days_and_fresh_clearance(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            root = base / "backups"
            root.mkdir()
            old = root / "2026-12-10T12-00-00-000Z"
            current = root / "2026-12-20T12-00-00-000Z"
            newer = root / "2026-12-21T12-00-00-000Z"
            for path in (old, current, newer):
                path.mkdir()
                (path / "manifest.json").write_text(json.dumps({
                    "includesEditorial": True, "counts": {"users": 1},
                    "stateFingerprints": {"users": "verified"},
                    "createdAt": "2026-12-21T12:00:00Z" if path == newer else "2026-12-20T12:00:00Z"}))
            (old / ".matrik-deployment-hold").write_text("{}")
            journal = base / "journal.jsonl"
            journal.write_text("\n".join(json.dumps(item) for item in [
                {"kind": "deploy", "backup": str(old), "at": "2026-12-10T12:00:00Z"},
                {"kind": "deploy", "backup": str(current), "at": "2026-12-20T12:00:00Z"}]) + "\n")
            targets = []
            for name in ("drive", "dropbox"):
                status = base / (name + ".json")
                status.write_text(json.dumps({"lastEditorialSnapshot": "new1"}))
                targets.append({"name": name, "repository": name, "passwordFile": "password",
                                "rcloneConfig": "config", "statusFile": str(status)})
            review = {old.name: {"reviewedAt": "2026-12-27T18:00:00Z",
                                 "incidentsResolved": True, "migrationsResolved": True,
                                 "offlineQueuesReviewed": True}}
            def fake_snapshot(_target, source, _kind, protected=False):
                if source == old.name and protected:
                    return {"id": "old1"}
                if source == newer.name and not protected:
                    return {"id": "new1"}
                return None
            with patch.object(MODULE, "load_reviews", return_value=review), \
                 patch.object(MODULE, "snapshot_for", side_effect=fake_snapshot):
                early, _ = MODULE.deployment_candidates(root, journal, "2026-12-01T00-00-00-000Z",
                    targets, datetime(2026, 12, 26, tzinfo=timezone.utc))
                ready, _ = MODULE.deployment_candidates(root, journal, "2026-12-01T00-00-00-000Z",
                    targets, datetime(2026, 12, 28, tzinfo=timezone.utc))
                self.assertEqual(early, [])
                self.assertEqual(ready, [old])
                (root / ".matrik-multi-pending.json").write_text(json.dumps({"dropbox": str(old)}))
                pending, pending_reasons = MODULE.deployment_candidates(root, journal,
                    "2026-12-01T00-00-00-000Z", targets, datetime(2026, 12, 28, tzinfo=timezone.utc))
                self.assertEqual(pending, [])
                self.assertTrue(any("pending" in reason for reason in pending_reasons))
                (root / ".matrik-multi-pending.json").unlink()
            with patch.object(MODULE, "load_reviews", return_value={}):
                blocked, reasons = MODULE.deployment_candidates(root, journal,
                    "2026-12-01T00-00-00-000Z", targets, datetime(2026, 12, 28, tzinfo=timezone.utc))
                self.assertEqual(blocked, [])
                self.assertTrue(reasons)


if __name__ == "__main__":
    unittest.main()
