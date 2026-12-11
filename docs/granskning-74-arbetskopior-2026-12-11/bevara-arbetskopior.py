#!/usr/bin/env python3
"""One-off, non-destructive Restic migration of two retired Matrik worktrees."""

import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
from datetime import datetime, timezone

REPORT = Path(__file__).with_name("RESTIC-VERIFIERING.json")
TARGETS = Path("/home/oscar/.config/matrik-backup/targets.json")
LOCK = Path("/home/oscar/.local/share/matrik-offsite.lock")
SCRATCH = Path("/home/oscar/.cache/matrik-worktree-retirement-20261211")
D_ROOT = Path("/home/oscar/.codex/worktrees/matrik-households-d/matrik/.local")
I_ROOT = Path("/home/oscar/projects/matrik-i18n-pwa/.local")
DB_DUMP = SCRATCH / "matrik_d_test.dump"


def run(args, env=None):
    result = subprocess.run(args, env=env, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stderr[-600:]}")
    return result.stdout


def target_env(target):
    return dict(os.environ, RESTIC_REPOSITORY=target["repository"],
                RESTIC_PASSWORD_FILE=target["passwordFile"],
                RCLONE_CONFIG=target["rcloneConfig"], TZ="UTC")


def inventory(root):
    """File/symlink data and metadata digest, independent of source root path."""
    records = []
    paths = [root] if root.is_file() else sorted(root.rglob("*"))
    for path in paths:
        rel = root.name if root.is_file() else path.relative_to(root).as_posix()
        info = path.lstat()
        mode = stat.S_IMODE(info.st_mode)
        if path.is_symlink():
            records.append([rel, "link", mode, info.st_mtime_ns, os.readlink(path)])
        elif path.is_file():
            digest = hashlib.sha256()
            with path.open("rb") as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(block)
            records.append([rel, "file", mode, info.st_mtime_ns, info.st_size,
                            digest.hexdigest()])
        elif path.is_dir():
            records.append([rel, "dir", mode])
        else:
            raise RuntimeError(f"Unsupported filesystem object: {path}")
    aggregate = hashlib.sha256(json.dumps(records, ensure_ascii=False,
                                          separators=(",", ":")).encode()).hexdigest()
    return {"sha256": aggregate, "files": sum(x[1] == "file" for x in records),
            "links": sum(x[1] == "link" for x in records),
            "logicalBytes": sum(x[4] for x in records if x[1] == "file")}


def save(data):
    with tempfile.NamedTemporaryFile(mode="w", dir=REPORT.parent,
                                     prefix=".restic-report-", delete=False) as out:
        json.dump(data, out, ensure_ascii=False, indent=2)
        out.write("\n")
        temp = Path(out.name)
    temp.replace(REPORT)


def work_items():
    result = []
    for path in sorted((D_ROOT / "backups/complete").iterdir()):
        manifest = json.loads((path / "manifest.json").read_text())
        backup_class = "editorial" if manifest["includesEditorial"] else "operational"
        result.append({"name": path.name, "path": path,
                       "source": "worktree-households-d-" + path.name,
                       "time": manifest["createdAt"],
                       "tags": ["historical", "development", "worktree-households-d",
                                "backup-class:" + backup_class]})
    result.extend([
        {"name": "households-d-private", "path": D_ROOT,
         "source": "worktree-households-d-private-2026-12-11",
         "time": None, "tags": ["historical", "development", "worktree-households-d"]},
        {"name": "i18n-pwa-private", "path": I_ROOT,
         "source": "worktree-i18n-pwa-private-2026-12-11",
         "time": None, "tags": ["historical", "development", "worktree-i18n-pwa"]},
        {"name": "households-d-test-db", "path": DB_DUMP,
         "source": "worktree-households-d-test-db-2026-12-11",
         "time": None, "tags": ["historical", "development", "worktree-households-d",
                              "backup-class:database"]},
    ])
    return result


def snapshot(target, item, source_inventory):
    env = target_env(target)
    source_tag = "source:" + item["source"]
    existing = json.loads(run(["restic", "snapshots", "--json", "--tag", source_tag], env))
    existing = [s for s in existing if source_tag in s.get("tags", []) and
                "historical" in s.get("tags", [])]
    if item["time"]:
        expected = datetime.fromisoformat(item["time"].replace("Z", "+00:00"))
        existing = [s for s in existing if datetime.fromisoformat(
            s["time"].replace("Z", "+00:00")) == expected.replace(microsecond=0)]
    if existing:
        if len(existing) != 1:
            raise RuntimeError(f"Multiple historical snapshots for {item['source']}")
        snap_id = existing[0]["id"]
    else:
        command = ["restic", "backup", "--json", "--tag", source_tag]
        for tag in item["tags"]:
            command.extend(["--tag", tag])
        if item["time"]:
            parsed = datetime.fromisoformat(item["time"].replace("Z", "+00:00"))
            command.extend(["--time", parsed.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")])
        command.append(str(item["path"]))
        events = [json.loads(line) for line in run(command, env).splitlines() if line.strip()]
        summaries = [event for event in events if event.get("message_type") == "summary"]
        if len(summaries) != 1:
            raise RuntimeError("Restic backup did not return one summary")
        snap_id = summaries[0]["snapshot_id"]
    details = json.loads(run(["restic", "snapshots", "--json", snap_id], env))
    if len(details) != 1 or not ({"historical", source_tag} | set(item["tags"])).issubset(details[0].get("tags", [])):
        raise RuntimeError("Snapshot tags or ID mismatch")
    if item["time"]:
        expected = datetime.fromisoformat(item["time"].replace("Z", "+00:00"))
        actual = datetime.fromisoformat(details[0]["time"].replace("Z", "+00:00"))
        if actual != expected.replace(microsecond=0):
            raise RuntimeError("Historical snapshot time mismatch")
    restored_root = SCRATCH / "restore" / target["name"] / item["name"]
    if restored_root.exists():
        shutil.rmtree(restored_root)
    restored_root.mkdir(parents=True, mode=0o700)
    try:
        run(["restic", "restore", snap_id, "--target", str(restored_root)], env)
        restored = restored_root / item["path"].relative_to("/")
        if not restored.exists():
            raise RuntimeError("Restored source path is missing")
        verified = inventory(restored)
        if verified != source_inventory:
            raise RuntimeError(f"Full restore differs for {item['source']} at {target['name']}")
    finally:
        shutil.rmtree(restored_root)
    return snap_id


def main():
    SCRATCH.mkdir(mode=0o700, parents=True, exist_ok=True)
    targets = json.loads(TARGETS.read_text())
    if {t["name"] for t in targets} != {"drive", "dropbox"}:
        raise RuntimeError("Expected two independent Matrik targets")
    report = json.loads(REPORT.read_text()) if REPORT.exists() else {
        "checkedAt": None, "items": {}}
    with LOCK.open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        for item in work_items():
            path = item["path"]
            if not path.exists() or path.is_symlink():
                raise RuntimeError(f"Source path missing or symlink: {path}")
            before = inventory(path)
            row = report["items"].setdefault(item["name"], {"path": str(path),
                    "source": item["source"], "originalTime": item["time"],
                    "inventory": before, "snapshots": {}})
            if row["inventory"] != before:
                raise RuntimeError(f"Source changed: {path}")
            for target in targets:
                snap_id = snapshot(target, item, before)
                row["snapshots"][target["name"]] = {"id": snap_id,
                    "fullRestoreMatch": True}
                report["checkedAt"] = datetime.now(timezone.utc).isoformat()
                save(report)
                print(item["name"], target["name"], snap_id, flush=True)
            after = inventory(path)
            if after != before:
                raise RuntimeError(f"Source changed during backup: {path}")


if __name__ == "__main__":
    main()
