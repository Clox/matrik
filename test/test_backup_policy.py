import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.backup_policy import load_backup_policy, would_exceed_local_cap


class BackupPolicyTests(unittest.TestCase):
    def test_repository_has_one_valid_authoritative_quota(self):
        raw = json.loads((ROOT / "config" / "backup-policy.json").read_text(encoding="utf-8"))
        policy = load_backup_policy()
        self.assertEqual(set(raw), {"version", "localCapGiB"})
        self.assertEqual(policy["localCapGiB"], raw["localCapGiB"])
        self.assertEqual(policy["localCapBytes"], raw["localCapGiB"] * 1024 ** 3)

    def test_environment_cannot_override_the_authoritative_quota(self):
        expected = json.loads((ROOT / "config" / "backup-policy.json").read_text(encoding="utf-8"))["localCapGiB"]
        with patch.dict(os.environ, {"MATRIK_BACKUP_LOCAL_CAP_GIB": "1"}):
            self.assertEqual(load_backup_policy()["localCapGiB"], expected)

    def test_quota_blocks_growth_past_cap_but_allows_the_exact_limit(self):
        policy = load_backup_policy()
        cap = policy["localCapBytes"]
        self.assertFalse(would_exceed_local_cap([cap - 100], 100, policy))
        self.assertTrue(would_exceed_local_cap([cap - 99], 100, policy))

    def test_missing_malformed_or_ambiguous_policy_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "policy.json"
            for value in (
                "{",
                json.dumps({"version": 1, "localCapGiB": 0}),
                json.dumps({"version": 1, "localCapGiB": True}),
                json.dumps({"version": 1, "localCapGiB": 30, "other": 1}),
                json.dumps({"version": 2, "localCapGiB": 30}),
            ):
                file.write_text(value, encoding="utf-8")
                with self.assertRaises(RuntimeError):
                    load_backup_policy(file)
            file.unlink()
            with self.assertRaises(RuntimeError):
                load_backup_policy(file)


if __name__ == "__main__":
    unittest.main()
