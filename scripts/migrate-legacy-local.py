#!/usr/bin/env python3
"""Preserve Matrik's old .local tree without changing or deleting its contents."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
from datetime import datetime, timezone, timedelta

SOURCE = Path("/home/oscar/projects/matrik/.local")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def interrupted(_signal, _frame):
    raise RuntimeError("Interrupted by SIGTERM")


def clean_stale_temporary():
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    for path in Path(tempfile.gettempdir()).glob("matrik-legacy-local-restore-*"):
        if path.is_dir() and not path.is_symlink() and path.stat().st_uid == os.getuid() and \
           datetime.fromtimestamp(path.stat().st_mtime, timezone.utc) < cutoff:
            shutil.rmtree(path)


def inventory(root):
    entries = {}
    total = 0
    for directory, dirs, files in os.walk(root, followlinks=False):
        for name in sorted(dirs + files):
            path = Path(directory) / name
            if path.is_symlink():
                raise RuntimeError(f"Legacy tree contains a symlink: {path}")
            info = path.stat()
            relative = path.relative_to(root).as_posix()
            if path.is_dir():
                entries[relative] = ("directory", 0, None, stat.S_IMODE(info.st_mode), int(info.st_mtime))
            elif path.is_file():
                entries[relative] = ("file", info.st_size, sha256(path), stat.S_IMODE(info.st_mode), int(info.st_mtime))
                total += info.st_size
            else:
                raise RuntimeError(f"Legacy tree contains a special file: {path}")
    return entries, total


def run(command, env):
    result = subprocess.run(command, env=env, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(f"{command[0]} failed: {result.stderr[-1000:]}")
    return result.stdout


def snapshot_id(output):
    for line in reversed(output.splitlines()):
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if item.get("message_type") == "summary" and item.get("snapshot_id"):
            return item["snapshot_id"]
    raise RuntimeError("Restic did not report a snapshot ID")


def main():
    if not SOURCE.is_dir():
        raise RuntimeError(f"Missing legacy source: {SOURCE}")
    repo = os.environ.get("MATRIK_RESTIC_REPOSITORY")
    password = os.environ.get("MATRIK_RESTIC_PASSWORD_FILE")
    rclone = os.environ.get("MATRIK_RCLONE_CONFIG")
    if not repo or not password or not rclone or not Path(password).is_file() or not Path(rclone).is_file():
        raise RuntimeError("Private Matrik Restic and rclone configuration is required")
    env = dict(os.environ, RESTIC_REPOSITORY=repo, RESTIC_PASSWORD_FILE=password, RCLONE_CONFIG=rclone)
    lock_path = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    lock_path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    with lock_path.open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        clean_stale_temporary()
        entries, total = inventory(SOURCE)
        digest = hashlib.sha256(json.dumps(entries, sort_keys=True).encode()).hexdigest()
        required = total + 5 * 1024 ** 3
        free = shutil.disk_usage(tempfile.gettempdir()).free
        if free < required:
            raise RuntimeError(f"Insufficient restore-test space: {free} bytes free, {required} required")
        snapshots = json.loads(run(["restic", "snapshots", "--json", "--tag", "legacy-local"], env))
        matching = [item["id"] for item in snapshots if "source-hash:" + digest in item.get("tags", [])]
        if len(matching) > 1:
            raise RuntimeError("Multiple matching legacy-local snapshots")
        if matching:
            snap = matching[0]
        else:
            output = run(["restic", "backup", "--json", "--tag", "matrik", "--tag", "historical",
                          "--tag", "legacy-local", "--tag", "source-hash:" + digest, str(SOURCE)], env)
            snap = snapshot_id(output)
        run(["restic", "check"], env)
        with tempfile.TemporaryDirectory(prefix="matrik-legacy-local-restore-") as temporary:
            run(["restic", "restore", snap, "--target", temporary], env)
            recovered = Path(temporary) / SOURCE.relative_to("/")
            restored, restored_total = inventory(recovered)
            if restored != entries or restored_total != total:
                raise RuntimeError("Remote legacy-local restore differs from original")
        current, current_total = inventory(SOURCE)
        if current != entries or current_total != total:
            raise RuntimeError("Legacy source changed during migration")
        print(json.dumps({"source":str(SOURCE), "snapshot":snap, "files":sum(e[0] == "file" for e in entries.values()),
                          "bytes":total, "sourceHash":digest, "restored":True}))


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Legacy local migration failed: {error}", file=sys.stderr)
        sys.exit(1)
