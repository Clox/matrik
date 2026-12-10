#!/usr/bin/env python3
"""Apply calendar snapshot retention independently after a fresh protected dry run."""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def main():
    action = sys.argv[1] if len(sys.argv) == 2 else ""
    if action not in ("plan", "apply"):
        raise RuntimeError("Usage: backup-retention-multi.py plan|apply")
    targets = json.loads(Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"]).read_text())
    journal = os.environ["MATRIK_PRODUCTION_JOURNAL"]
    errors = {}
    for target in targets:
        env = dict(os.environ, MATRIK_RESTIC_REPOSITORY=target["repository"],
                   MATRIK_RESTIC_PASSWORD_FILE=target["passwordFile"],
                   MATRIK_RCLONE_CONFIG=target["rcloneConfig"],
                   MATRIK_OFFSITE_STATUS=target["statusFile"])
        script = str(ROOT / "scripts/backup-offsite.py")
        dry = subprocess.run([sys.executable, script, "retention-plan"], cwd=ROOT,
                             env=env, capture_output=True, text=True)
        if dry.returncode:
            errors[target["name"]] = dry.stderr[-500:]
            continue
        plan = [json.loads(line) for line in dry.stdout.splitlines()]
        print(json.dumps({"target": target["name"], "plan": plan}), flush=True)
        if action == "apply":
            env["MATRIK_RETENTION_APPLY"] = target["repository"]
            result = subprocess.run([sys.executable, script, "retention-apply", "--journal", journal],
                                    cwd=ROOT, env=env, capture_output=True, text=True)
            if result.returncode:
                errors[target["name"]] = result.stderr[-500:]
            else:
                print(f"{target['name']}: {result.stdout.strip()}", flush=True)
    if errors:
        raise RuntimeError(json.dumps(errors))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"Matrik retention failed: {error}", file=sys.stderr)
        sys.exit(1)
