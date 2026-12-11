#!/usr/bin/env python3
"""Restore a protected deployment snapshot to an isolated local recovery directory.

This never changes production data or the deployment journal. The restored
offsite layout is deliberately not accepted as a direct prod:rollback input.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import importlib.util

_spec = importlib.util.spec_from_file_location("matrik_offsite", Path(__file__).with_name("backup-offsite.py"))
offsite = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(offsite)
SNAPSHOT = re.compile(r"^[0-9a-f]{64}$")


def hydrate(provider, snapshot, targets_file, destination_root):
    if not SNAPSHOT.fullmatch(snapshot):
        raise RuntimeError("A full Restic snapshot ID is required")
    targets = json.loads(Path(targets_file).read_text())
    selected = [item for item in targets if item["name"] == provider]
    if len(selected) != 1 or provider not in {"drive", "dropbox"}:
        raise RuntimeError("Select exactly one configured Matrik provider")
    target = selected[0]
    destination_root = Path(destination_root).expanduser().resolve()
    destination_root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if destination_root.stat().st_mode & 0o077:
        raise RuntimeError("Recovery directory must be private")
    destination = destination_root / f"{provider}-{snapshot}"
    if destination.exists():
        raise RuntimeError("Recovery destination already exists")
    env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
               RESTIC_PASSWORD_FILE=target["passwordFile"],
               RCLONE_CONFIG=target["rcloneConfig"])
    # Leave the same 5 GiB emergency margin required by normal large backups.
    offsite.require_space(destination_root, 8 * 1024 ** 3)
    lock_path = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    lock_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with lock_path.open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        snapshots = json.loads(offsite.restic(env, "snapshots", "--json"))
        found = [item for item in snapshots if item["id"] == snapshot]
        if len(found) != 1 or not {"matrik", "editorial", "deployment"}.issubset(found[0].get("tags", [])):
            raise RuntimeError("Snapshot is not a protected Matrik deployment backup")
        with tempfile.TemporaryDirectory(prefix=".matrik-hydrate-", dir=destination_root) as temporary:
            restored = Path(temporary) / "restored"
            offsite.restic(env, "restore", snapshot, "--target", str(restored))
            stages = [p.parent for p in restored.rglob("manifest.json") if p.parent.name == "snapshot"]
            if len(stages) != 1:
                raise RuntimeError("Expected exactly one Matrik backup in the snapshot")
            manifest = offsite.verify_files(stages[0])
            offsite.verify_database(stages[0])
            if manifest.get("source") not in [tag.removeprefix("source:") for tag in found[0]["tags"]
                                               if tag.startswith("source:")]:
                raise RuntimeError("Snapshot source tag and manifest differ")
            stages[0].chmod(0o700)
            stages[0].rename(destination)
    return {"provider": provider, "snapshot": snapshot, "source": manifest["source"],
            "directory": str(destination), "verified": True}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=("drive", "dropbox"), required=True)
    parser.add_argument("--snapshot", required=True)
    args = parser.parse_args()
    targets_file = os.environ.get("MATRIK_OFFSITE_TARGETS_FILE")
    if not targets_file:
        raise RuntimeError("MATRIK_OFFSITE_TARGETS_FILE is required")
    root = Path.home() / ".local/share/matrik-hydrated"
    print(json.dumps(hydrate(args.provider, args.snapshot, targets_file, root)))


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, KeyError, subprocess.SubprocessError) as error:
        parser_message = str(error)
        raise SystemExit("Matrik deployment hydration failed: " + parser_message)
