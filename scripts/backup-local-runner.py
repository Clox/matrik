#!/usr/bin/env python3
"""Locked, space-checked runner for Matrik's existing verified local backup."""
import fcntl
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta
from backup_policy import load_backup_policy, would_exceed_local_cap


ROOT = Path(__file__).resolve().parents[1]


def main():
    policy = load_backup_policy()
    if sys.argv[1:] == ["--check-policy"]:
        print(f"Backup policy valid (local cap: {policy['localCapGiB']} GiB).")
        return
    root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR") or ROOT / ".local/backups/complete").resolve()
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    lock_path = root / ".matrik-backup.lock"
    shared_path = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    shared_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with shared_path.open("a+") as shared, lock_path.open("a+") as lock:
        try:
            fcntl.flock(shared, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("Another Matrik backup is running")
        # Older production services do not yet share this lock during transition.
        stale_before = datetime.now(timezone.utc) - timedelta(hours=24)
        for staged in root.glob(".incomplete-*"):
            if staged.is_dir() and not staged.is_symlink() and staged.stat().st_uid == os.getuid() and \
               datetime.fromtimestamp(staged.stat().st_mtime, timezone.utc) < stale_before:
                shutil.rmtree(staged)
        minimum = int(os.environ.get("MATRIK_BACKUP_MIN_FREE_GIB", "5")) * 1024 ** 3
        prior = [p for p in root.iterdir() if p.is_dir() and p.name[:4].isdigit()]
        sizes = [sum(f.stat().st_size for f in p.rglob("*") if f.is_file()) for p in prior]
        largest = max(sizes, default=0)
        if would_exceed_local_cap(sizes, largest, policy):
            raise RuntimeError("Local backup cap would be exceeded; retain existing verified and protected backups")
        required = max(minimum, largest * 2)
        free = shutil.disk_usage(root).free
        if free < required:
            raise RuntimeError(f"Insufficient free space: {free} bytes, need {required} bytes")
        now = datetime.now(timezone.utc)
        stamp = now.strftime("%Y-%m-%dT%H-%M-%S-") + f"{now.microsecond // 1000:03d}Z"
        incomplete = root / (".incomplete-" + stamp)
        env = dict(os.environ, MATRIK_BACKUP_STAMP=stamp)
        export_started = time.perf_counter()
        child = subprocess.Popen(["node",str(ROOT / "scripts/backup-instance.js"),*sys.argv[1:]],
                                 cwd=ROOT,env=env,start_new_session=True)
        def terminate(_signal, _frame):
            try:
                os.killpg(child.pid, signal.SIGTERM)
                child.wait(timeout=10)
            except ProcessLookupError:
                pass
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait()
            raise KeyboardInterrupt()
        old = signal.signal(signal.SIGTERM,terminate)
        try:
            code = child.wait()
        finally:
            signal.signal(signal.SIGTERM,old)
            if incomplete.exists():
                shutil.rmtree(incomplete)
        if code:
            raise RuntimeError(f"Backup failed with exit code {code}")
        export_ms = round((time.perf_counter() - export_started) * 1000)
        print(f"Verified local backup: {root / stamp}")
        print("Matrik backup timings: " + json.dumps({"timingsMs": {"export": export_ms}}))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Matrik local backup interrupted",file=sys.stderr)
        sys.exit(130)
    except (OSError,RuntimeError) as error:
        print(f"Matrik local backup failed: {error}",file=sys.stderr)
        sys.exit(1)
