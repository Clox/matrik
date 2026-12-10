#!/usr/bin/env python3
"""Opt-in Matrik service entry point: verified local backup, then verified offsite copy.

This file is not installed into production systemd units by the migration.
A failed upload remains a single pending local point and is retried before a
new scheduled backup can be created.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "Verified local backup: "


def pending_path(root):
    return root / ".matrik-offsite-pending.json"


def read_pending(root):
    path = pending_path(root)
    if not path.exists():
        return None
    entry = json.loads(path.read_text())
    source = Path(entry["backup"]).resolve(strict=True)
    if source.parent != root or not (source / "manifest.json").is_file():
        raise RuntimeError("Pending offsite backup is missing or outside the backup root")
    return source


def save_pending(root, source):
    with tempfile.NamedTemporaryFile(mode="w", dir=root, prefix=".pending-", delete=False) as output:
        os.fchmod(output.fileno(), 0o600)
        json.dump({"backup":str(source)}, output)
        output.write("\n")
        temporary = Path(output.name)
    temporary.replace(pending_path(root))


def run(command):
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(f"{Path(command[1]).name} failed: {result.stderr[-1000:]}")
    return result.stdout


def upload(source):
    run([sys.executable, str(ROOT / "scripts/backup-offsite.py"),
         "backup", "--backup-dir", str(source)])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--include-editorial", action="store_true")
    args = parser.parse_args()
    root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR") or ROOT / ".local/backups/complete").resolve()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock_path = root / ".matrik-automatic.lock"
    with lock_path.open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        pending = read_pending(root)
        if pending:
            upload(pending)
            pending_path(root).unlink()
        command = [sys.executable, str(ROOT / "scripts/backup-local-runner.py")]
        if args.include_editorial:
            command.append("--include-editorial")
        output = run(command)
        lines = [line.removeprefix(PREFIX) for line in output.splitlines() if line.startswith(PREFIX)]
        if len(lines) != 1:
            raise RuntimeError("Local runner did not report exactly one verified backup")
        source = Path(lines[0]).resolve(strict=True)
        if source.parent != root or not (source / "manifest.json").is_file():
            raise RuntimeError("Local runner reported a backup outside the expected root")
        save_pending(root, source)
        upload(source)
        pending_path(root).unlink()
        print(json.dumps({"backup":str(source), "editorial":args.include_editorial,
                          "offsiteVerified":True}))


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, KeyError) as error:
        print(f"Automatic Matrik backup failed: {error}", file=sys.stderr)
        sys.exit(1)
