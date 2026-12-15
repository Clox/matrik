"""Failure isolation for the opt-in two-destination Matrik backup runner."""
import importlib.util
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location(
    "backup_multi", Path(__file__).resolve().parents[1] / "scripts/backup-multi.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
MONITOR_SPEC = importlib.util.spec_from_file_location(
    "backup_monitor", Path(__file__).resolve().parents[1] / "scripts/backup-monitor.py")
MONITOR = importlib.util.module_from_spec(MONITOR_SPEC)
MONITOR_SPEC.loader.exec_module(MONITOR)


class MultiDestinationTest(unittest.TestCase):
    def test_one_provider_fails_without_blocking_the_other(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            first = root / "first"
            second = root / "second"
            for source in (first, second):
                source.mkdir()
                (source / "manifest.json").write_text("{}")
            targets = {"drive": {"name": "drive"}, "dropbox": {"name": "dropbox"}}
            exports = []
            uploads = []

            def export(command):
                exports.append(command)
                return f"Verified local backup: {first if len(exports) == 1 else second}\n"

            def upload(source, target):
                uploads.append((source.name, target["name"]))
                if source == first and target["name"] == "dropbox":
                    raise RuntimeError("temporary Dropbox failure")

            first_run = MODULE.perform(root, targets, False, export, upload)
            self.assertEqual(first_run["verifiedTargets"], ["drive"])
            self.assertEqual(first_run["pendingTargets"], ["dropbox"])
            self.assertEqual(json.loads(MODULE.pending_path(root).read_text()),
                             {"dropbox": str(first)})
            self.assertEqual(MODULE.pending_path(root).stat().st_mode & 0o777, 0o600)

            second_run = MODULE.perform(root, targets, True, export, upload)
            self.assertEqual(second_run["verifiedTargets"], ["drive", "dropbox"])
            self.assertEqual(second_run["pendingTargets"], [])
            self.assertFalse(MODULE.pending_path(root).exists())
            self.assertEqual(len(exports), 2)
            self.assertEqual(uploads, [("first", "drive"), ("first", "dropbox"),
                                       ("first", "dropbox"), ("second", "drive"),
                                       ("second", "dropbox")])

    def test_deployment_upload_attempts_both_and_records_failure(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "deployment"
            source.mkdir()
            (source / "manifest.json").write_text("{}")
            targets = {"drive": {"name": "drive"}, "dropbox": {"name": "dropbox"}}
            called = []

            def upload(backup, target, protected):
                called.append((target["name"], protected))
                if target["name"] == "drive":
                    raise RuntimeError("Drive unavailable")

            with self.assertRaisesRegex(RuntimeError, "Both providers must verify"):
                try:
                    MODULE.perform_existing(root, targets, source, upload)
                except RuntimeError as error:
                    self.assertEqual(set(error.timings_ms["targets"]), {"drive", "dropbox"})
                    self.assertIn("elapsedMs", error.timings_ms["targets"]["drive"])
                    raise
            self.assertEqual(called, [("drive", True), ("dropbox", True)])
            self.assertEqual(json.loads(MODULE.pending_path(root).read_text()),
                             {"drive": str(source)})

    def test_deployment_timing_report_separates_each_provider_and_restore_phase(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "deployment"
            source.mkdir()
            (source / "manifest.json").write_text("{}")
            targets = {"drive": {"name": "drive"}, "dropbox": {"name": "dropbox"}}

            def upload(_backup, target, protected):
                self.assertTrue(protected)
                return {"timingsMs": {"staging": 2, "upload": 11 if target["name"] == "drive" else 17,
                                       "repositoryCheck": 3, "restore": 19, "files": 5, "database": 23}}

            result = MODULE.perform_existing(root, targets, source, upload)
            self.assertEqual(result["timingsMs"]["targets"]["drive"]["upload"], 11)
            self.assertEqual(result["timingsMs"]["targets"]["dropbox"]["restore"], 19)
            self.assertEqual(result["timingsMs"]["targets"]["drive"]["database"], 23)

    def test_deployment_protection_refuses_older_pending_backup(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            old = root / "old"
            current = root / "deployment"
            for source in (old, current):
                source.mkdir()
                (source / "manifest.json").write_text("{}")
            targets = {"drive": {"name": "drive"}, "dropbox": {"name": "dropbox"}}
            MODULE.save_pending(root, {"drive": old})
            uploads = []

            with self.assertRaisesRegex(RuntimeError, "older backup remains pending"):
                MODULE.perform_existing(root, targets, current,
                                        lambda *args: uploads.append(args))

            self.assertEqual(uploads, [])
            self.assertEqual(json.loads(MODULE.pending_path(root).read_text()),
                             {"drive": str(old)})

    def test_failed_new_upload_keeps_older_pending_point_protected(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            old = root / "old"
            current = root / "current"
            for source in (old, current):
                source.mkdir()
                (source / "manifest.json").write_text("{}")
            MODULE.save_pending(root, {"dropbox": old})
            targets = {"dropbox": {"name": "dropbox"}}

            def unavailable(*_args):
                raise RuntimeError("Dropbox unavailable")

            outcome = MODULE.perform(root, targets, False,
                                     lambda _command: f"Verified local backup: {current}\n",
                                     unavailable)
            self.assertEqual(outcome["pendingTargets"], ["dropbox"])
            self.assertEqual(MODULE.read_pending(root, targets)["dropbox"], old)

    def test_monitor_reports_only_persistent_provider_failure(self):
        now = datetime.now(timezone.utc)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            files = {name: root / f"{name}.json" for name in ("drive", "dropbox")}
            current = now.isoformat()
            old = (now - timedelta(hours=49)).isoformat()
            editorial = (now - timedelta(days=2)).isoformat()
            files["drive"].write_text(json.dumps({"lastOperational": current, "lastEditorial": editorial}))
            files["dropbox"].write_text(json.dumps({"lastOperational": old, "lastEditorial": editorial}))
            alerts = MONITOR.inspect_all(files, 20 * 1024 ** 3, now)
            self.assertEqual(len(alerts), 1)
            self.assertTrue(alerts[0].startswith("dropbox:"))

    def test_retry_only_does_not_export_another_local_backup(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "verified"
            source.mkdir()
            (source / "manifest.json").write_text("{}")
            MODULE.save_pending(root, {"dropbox": source})
            uploads = []
            outcome = MODULE.perform_pending(root, {"dropbox": {"name": "dropbox"}},
                                             lambda backup, target, protected: uploads.append(
                                                 (backup, target["name"], protected)))
            self.assertEqual(uploads, [(source, "dropbox", False)])
            self.assertEqual(outcome["pendingTargets"], [])
            self.assertFalse(MODULE.pending_path(root).exists())

    def test_monitor_flags_stale_integrity_and_restore_checks(self):
        now = datetime.now(timezone.utc)
        prior = dict(os.environ)
        try:
            os.environ["MATRIK_MONITOR_CHECKS_ENABLED"] = "1"
            status = {"lastOperational": now.isoformat(), "lastEditorial": now.isoformat(),
                      "lastFullCheck": (now - timedelta(days=9)).isoformat(),
                      "lastRestoreTest": (now - timedelta(days=36)).isoformat()}
            alerts = MONITOR.problems(status, 20 * 1024 ** 3, now)
            self.assertEqual(len(alerts), 2)
        finally:
            os.environ.clear()
            os.environ.update(prior)

    def test_monitor_reports_blocked_deployment_release(self):
        now = datetime.now(timezone.utc)
        with tempfile.TemporaryDirectory() as temporary, \
             patch.dict(os.environ, {"MATRIK_RETENTION_MONITOR_ENABLED": "1"}):
            root = Path(temporary)
            status = root / ".matrik-local-retention-status.json"
            status.write_text(json.dumps({"checkedAt": now.isoformat(),
                                          "blockedDeployment": ["old: risk review required"]}))
            self.assertEqual(MONITOR.inspect_local_retention(root, now),
                             ["Local deployment retention blocked: old: risk review required"])
            status.write_text(json.dumps({"checkedAt": now.isoformat(), "blockedDeployment": []}))
            self.assertEqual(MONITOR.inspect_local_retention(root, now), [])

    def test_monitor_notifies_once_per_unresolved_problem(self):
        with tempfile.TemporaryDirectory() as temporary:
            state = Path(temporary) / "state.json"
            calls = []

            def notify(command, **_kwargs):
                calls.append(command)
                return type("Completed", (), {"returncode": 0})()

            with patch.dict(os.environ, {"MATRIK_MONITOR_STATE_FILE": str(state)}), \
                 patch.object(MONITOR.subprocess, "run", notify):
                MONITOR.notify_new(["drive: stale backup"])
                MONITOR.notify_new(["drive: stale backup"])
                MONITOR.notify_new([])
                MONITOR.notify_new(["drive: stale backup"])
            self.assertEqual(len(calls), 2)
            self.assertEqual(json.loads(state.read_text())["problems"], ["drive: stale backup"])


if __name__ == "__main__":
    unittest.main()
