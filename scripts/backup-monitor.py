#!/usr/bin/env python3
"""Report actionable Matrik offsite backup problems without one-off failure alerts."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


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
    if os.environ.get("MATRIK_MONITOR_CHECKS_ENABLED") == "1" and \
       hours_since(status.get("lastFullCheck"),now) > 8 * 24:
        result.append("Matrik repository integrity check has not succeeded in 8 days")
    if os.environ.get("MATRIK_MONITOR_CHECKS_ENABLED") == "1" and \
       hours_since(status.get("lastRestoreTest"),now) > 35 * 24:
        result.append("Matrik isolated restore check has not succeeded in 35 days")
    retention_since = status.get("lastRetention") or os.environ.get("MATRIK_RETENTION_ACTIVATED_AT")
    if os.environ.get("MATRIK_RETENTION_MONITOR_ENABLED") == "1" and \
       hours_since(retention_since,now) > 35 * 24:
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


def inspect_local_retention(backup_root, now=None):
    if os.environ.get("MATRIK_RETENTION_MONITOR_ENABLED") != "1":
        return []
    now = now or datetime.now(timezone.utc)
    try:
        status = json.loads((backup_root / ".matrik-local-retention-status.json").read_text())
        checked = datetime.fromisoformat(status["checkedAt"])
        if (now - checked).total_seconds() > 48 * 3600:
            return ["Matrik local retention has not completed in 48 hours"]
        blocked = status.get("blockedDeployment", [])
        if not isinstance(blocked, list) or not all(isinstance(item, str) for item in blocked):
            raise ValueError("Invalid local retention blockers")
        return ["Local deployment retention blocked: " + item for item in blocked]
    except (OSError, ValueError, KeyError, TypeError):
        return ["Matrik local retention status is missing or invalid"]


def notify_new(alerts):
    state = Path(os.environ.get("MATRIK_MONITOR_STATE_FILE", Path.home() / ".local/share/matrik-offsite/monitor-state.json"))
    state.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    try:
        previous = set(json.loads(state.read_text()).get("problems", []))
    except (OSError, ValueError):
        previous = set()
    new = sorted(set(alerts) - previous)
    if new:
        message = "\n".join(new)
        result = subprocess.run(["notify-send", "-u", "critical", "Matrik backup kräver åtgärd", message],
                                capture_output=True, text=True)
        if result.returncode:
            print(f"Desktop notification failed: {result.stderr[-300:]}", file=sys.stderr)
            return
    with tempfile.NamedTemporaryFile(mode="w", dir=state.parent, prefix=".monitor-", delete=False) as output:
        os.fchmod(output.fileno(), 0o600)
        json.dump({"problems": sorted(set(alerts))}, output)
        output.write("\n")
        temporary = Path(output.name)
    temporary.replace(state)


if __name__ == "__main__":
    backup_root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR", Path.home() / ".local/share/matrik-production-backups"))
    alerts = inspect_all(monitored_status_files(), shutil.disk_usage(backup_root).free)
    alerts += inspect_local_retention(backup_root)
    if "--notify" in sys.argv:
        notify_new(alerts)
    print(json.dumps({"ok": not alerts, "problems": alerts}))
    sys.exit(1 if alerts else 0)
