#!/usr/bin/env python3
"""Run independent integrity or isolated restore checks for both providers."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def main():
    action = sys.argv[1] if len(sys.argv) == 2 else ""
    if action not in ("check", "restore"):
        raise RuntimeError("Usage: backup-health.py check|restore")
    targets = json.loads(Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"]).read_text())
    errors = {}
    for target in targets:
        env = dict(os.environ, MATRIK_RESTIC_REPOSITORY=target["repository"],
                   MATRIK_RESTIC_PASSWORD_FILE=target["passwordFile"],
                   MATRIK_RCLONE_CONFIG=target["rcloneConfig"],
                   MATRIK_OFFSITE_STATUS=target["statusFile"])
        command = [sys.executable, str(ROOT / "scripts/backup-offsite.py"),
                   "check" if action == "check" else "restore-test"]
        if action == "restore":
            status = json.loads(Path(target["statusFile"]).read_text())
            command += ["--snapshot", status["lastEditorialSnapshot"]]
        result = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
        if result.returncode:
            errors[target["name"]] = result.stderr[-700:]
        else:
            print(f"{target['name']}: {action} passed")
    if errors:
        raise RuntimeError(json.dumps(errors))


if __name__ == "__main__":
    try:
        main()
    except (OSError, KeyError, ValueError, RuntimeError) as error:
        print(f"Matrik health check failed: {error}", file=sys.stderr)
        sys.exit(1)
