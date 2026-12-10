#!/usr/bin/env python3
"""Remove only post-activation local points verified in both external repositories."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
STAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$")


def run(args, env=None):
    result = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stderr[-500:]}")
    return result.stdout


def main():
    root = Path(os.environ["MATRIK_BACKUP_DEST_DIR"]).resolve(strict=True)
    journal = Path(os.environ["MATRIK_PRODUCTION_JOURNAL"]).resolve(strict=True)
    activation = json.loads(Path(os.environ["MATRIK_BACKUP_ACTIVATION_FILE"]).read_text())["firstManagedStamp"]
    if not STAMP.fullmatch(activation):
        raise RuntimeError("Invalid activation cutoff")
    targets = json.loads(Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"]).read_text())
    if {t["name"] for t in targets} != {"drive", "dropbox"}:
        raise RuntimeError("Local retention requires both independent targets")
    with (root / ".matrik-automatic.lock").open("a+") as outer, \
         Path(os.environ["MATRIK_OFFSITE_LOCK"]).open("a+") as shared:
        fcntl.flock(outer, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(shared, fcntl.LOCK_EX | fcntl.LOCK_NB)
        plan = json.loads(run(["node", str(ROOT / "scripts/backup-retention-plan.js"), str(root), str(journal)]))
        eligible = []
        for value in plan["candidates"]:
            path = Path(value)
            if path.parent != root or not STAMP.fullmatch(path.name) or path.name < activation:
                continue
            if not path.is_dir() or path.is_symlink() or (path / ".matrik-deployment-hold").exists():
                continue
            manifest = json.loads((path / "manifest.json").read_text())
            kind = "editorial" if manifest["includesEditorial"] else "operational"
            for target in targets:
                env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
                           RESTIC_PASSWORD_FILE=target["passwordFile"],
                           RCLONE_CONFIG=target["rcloneConfig"])
                snapshots = json.loads(run(["restic", "snapshots", "--json", "--tag", "source:" + path.name], env))
                if not any({kind, "matrik"}.issubset(item.get("tags", [])) and
                           not {"historical", "deployment"}.intersection(item.get("tags", []))
                           for item in snapshots):
                    raise RuntimeError(f"No verified {target['name']} snapshot for {path.name}")
            eligible.append(path)
        print(json.dumps({"eligible": [str(path) for path in eligible], "dryRun": "--apply" not in sys.argv}))
        if "--apply" in sys.argv:
            for path in eligible:
                shutil.rmtree(path)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError, BlockingIOError) as error:
        print(f"Matrik local retention failed: {error}", file=sys.stderr)
        sys.exit(1)
