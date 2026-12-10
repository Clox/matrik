#!/usr/bin/env python3
"""Report actionable Matrik offsite backup problems without one-off failure alerts."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import shutil
import sys


def hours_since(value, now):
    if not value:
        return float("inf")
    return (now - datetime.fromisoformat(value)).total_seconds() / 3600


def problems(status, free_bytes, now=None, include_disk=True):
    now = now or datetime.now(timezone.utc)
    result = []
    if hours_since(status.get("lastOperational"),now) > 48:
        result.append("No successful operational Matrik offsite backup in 48 hours")
    if hours_since(status.get("lastEditorial"),now) > 8 * 24:
        result.append("Editorial Matrik offsite backup is more than 8 days old")
    if include_disk and free_bytes < 5 * 1024 ** 3:
        result.append("Less than 5 GiB free on the local backup filesystem")
    if os.environ.get("MATRIK_RETENTION_MONITOR_ENABLED") == "1" and \
       hours_since(status.get("lastRetention"),now) > 35 * 24:
        result.append("Matrik offsite retention has not succeeded in 35 days")
    return result


def monitored_status_files():
    targets_file = os.environ.get("MATRIK_OFFSITE_TARGETS_FILE")
    if not targets_file:
        return {"drive": Path(os.environ.get("MATRIK_OFFSITE_STATUS", Path.home() / ".local/share/matrik-offsite/status.json"))}
    targets = json.loads(Path(targets_file).read_text())
    names = [target["name"] for target in targets]
    if len(set(names)) != len(names):
        raise RuntimeError("Duplicate monitored offsite target")
    return {target["name"]: Path(target["statusFile"]) for target in targets}


def inspect_all(status_files, free_bytes, now=None):
    alerts = []
    for index, (name, status_path) in enumerate(status_files.items()):
        try:
            status = json.loads(status_path.read_text())
        except (OSError, ValueError):
            status = {}
        alerts += [f"{name}: {message}" for message in
                   problems(status, free_bytes, now, include_disk=index == 0)]
    return alerts


if __name__ == "__main__":
    backup_root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR", Path.home() / ".local/share/matrik-production-backups"))
    alerts = inspect_all(monitored_status_files(), shutil.disk_usage(backup_root).free)
    print(json.dumps({"ok": not alerts, "problems": alerts}))
    sys.exit(1 if alerts else 0)
