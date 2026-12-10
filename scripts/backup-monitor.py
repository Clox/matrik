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


def problems(status, free_bytes, now=None):
    now = now or datetime.now(timezone.utc)
    result = []
    if hours_since(status.get("lastOperational"),now) > 48:
        result.append("No successful operational Matrik offsite backup in 48 hours")
    if hours_since(status.get("lastEditorial"),now) > 8 * 24:
        result.append("Editorial Matrik offsite backup is more than 8 days old")
    if free_bytes < 5 * 1024 ** 3:
        result.append("Less than 5 GiB free on the local backup filesystem")
    if os.environ.get("MATRIK_RETENTION_MONITOR_ENABLED") == "1" and \
       hours_since(status.get("lastRetention"),now) > 35 * 24:
        result.append("Matrik offsite retention has not succeeded in 35 days")
    return result


if __name__ == "__main__":
    status_path = Path(os.environ.get("MATRIK_OFFSITE_STATUS", Path.home() / ".local/share/matrik-offsite/status.json"))
    try:
        status = json.loads(status_path.read_text())
    except (OSError,ValueError):
        status = {}
    backup_root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR", Path.home() / ".local/share/matrik-production-backups"))
    alerts = problems(status,shutil.disk_usage(backup_root).free)
    print(json.dumps({"ok":not alerts,"problems":alerts}))
    sys.exit(1 if alerts else 0)
