"""Authoritative, versioned limits for local Matrik backups."""
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
POLICY_FILE = ROOT / "config" / "backup-policy.json"


def load_backup_policy(path=POLICY_FILE):
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise RuntimeError("Backupkvotens auktoritativa konfiguration saknas eller är ogiltig.") from error
    if (not isinstance(value, dict) or set(value) != {"version", "localCapGiB"} or
            type(value.get("version")) is not int or value["version"] != 1 or
            type(value.get("localCapGiB")) is not int or not 1 <= value["localCapGiB"] <= 1024):
        raise RuntimeError("Backupkvotens auktoritativa konfiguration saknas eller är ogiltig.")
    return {"version": value["version"], "localCapGiB": value["localCapGiB"],
            "localCapBytes": value["localCapGiB"] * 1024 ** 3}


def would_exceed_local_cap(existing_sizes, next_estimate, policy):
    return sum(existing_sizes) + next_estimate > policy["localCapBytes"]
