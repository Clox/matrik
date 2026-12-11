#!/usr/bin/env python3
"""Run the previously interrupted complete Dropbox Restic data check."""

import fcntl
import json
import os
from pathlib import Path
import subprocess
from datetime import datetime, timezone

ROOT = Path(__file__).parent
TARGETS = Path("/home/oscar/.config/matrik-backup/targets.json")
LOCK = Path("/home/oscar/.local/share/matrik-offsite.lock")
RESULT = ROOT / "DROPBOX-CHECK.json"
LOG = Path("/home/oscar/.cache/matrik-worktree-retirement-20261211/dropbox-full-check.log")


def now():
    return datetime.now(timezone.utc).isoformat()


def main():
    target = next(x for x in json.loads(TARGETS.read_text()) if x["name"] == "dropbox")
    env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
               RESTIC_PASSWORD_FILE=target["passwordFile"],
               RCLONE_CONFIG=target["rcloneConfig"])
    LOG.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with LOCK.open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        started = now()
        with LOG.open("w") as output:
            os.fchmod(output.fileno(), 0o600)
            result = subprocess.run(["restic", "check", "--read-data"],
                                    env=env, stdout=output, stderr=subprocess.STDOUT)
        finished = now()
    tail = LOG.read_text(errors="replace")[-4000:]
    RESULT.write_text(json.dumps({"startedAt": started, "finishedAt": finished,
                                  "exitCode": result.returncode, "logTail": tail},
                                 ensure_ascii=False, indent=2) + "\n")
    os.chmod(RESULT, 0o644)
    print(json.dumps({"exitCode": result.returncode, "startedAt": started,
                      "finishedAt": finished}), flush=True)
    raise SystemExit(result.returncode)


if __name__ == "__main__":
    main()
