#!/usr/bin/env python3
"""Remove only the two explicitly approved worktrees after dual restore checks."""

import importlib.util
import json
import os
from pathlib import Path
import subprocess
from shutil import disk_usage
import tempfile

ROOT = Path("/home/oscar/projects/matrik")
REPORT_DIR = Path(__file__).parent
VERIFY = REPORT_DIR / "RESTIC-VERIFIERING.json"
RESULT = REPORT_DIR / "AVVECKLING-RESULTAT.json"
BACKUP_SCRIPT = REPORT_DIR / "bevara-arbetskopior.py"
WORKTREES = [
    (Path("/home/oscar/.codex/worktrees/matrik-households-d/matrik"),
     "codex/matrik-households-d", "1969f409c79f3c6bd9d58aeb8844a64f6775b76a",
     ["2026-12-07T09-16-55-968Z", "2026-12-07T09-52-46-891Z",
      "2026-12-07T11-49-19-707Z", "households-d-private", "households-d-test-db"]),
    (Path("/home/oscar/projects/matrik-i18n-pwa"),
     "codex/matrik-i18n-pwa", "8071984f38e4da3c332226db6e0466d63d62150a",
     ["i18n-pwa-private"]),
]


def command(args):
    result = subprocess.run(args, text=True, capture_output=True, check=True)
    return result.stdout.strip()


def process_references(path):
    target = str(path) + "/"
    hits = []
    for pid in Path("/proc").iterdir():
        if not pid.name.isdigit() or int(pid.name) == os.getpid():
            continue
        for field in (pid / "cwd", pid / "exe"):
            try:
                value = os.readlink(field)
                if value == str(path) or value.startswith(target):
                    hits.append(f"{pid.name}:{field.name}")
            except (OSError, PermissionError):
                pass
        try:
            for fd in (pid / "fd").iterdir():
                try:
                    value = os.readlink(fd)
                    if value == str(path) or value.startswith(target):
                        hits.append(f"{pid.name}:fd")
                        break
                except (OSError, PermissionError):
                    pass
        except (OSError, PermissionError):
            pass
    return hits


def main():
    module_spec = importlib.util.spec_from_file_location("retirement_backup", BACKUP_SCRIPT)
    module = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(module)
    verification = json.loads(VERIFY.read_text())
    expected_names = {name for _, _, _, names in WORKTREES for name in names}
    if set(verification["items"]) != expected_names:
        raise RuntimeError("Not all approved sources were verified")
    for name in expected_names:
        row = verification["items"][name]
        if set(row["snapshots"]) != {"drive", "dropbox"} or not all(
            value.get("fullRestoreMatch") for value in row["snapshots"].values()
        ):
            raise RuntimeError(f"Dual full restore missing: {name}")
        if module.inventory(Path(row["path"])) != row["inventory"]:
            raise RuntimeError(f"Source changed since restore verification: {name}")
    result = {"deleted": [], "exceptions": []}
    for path, branch, revision, _ in WORKTREES:
        if not path.is_dir() or path.is_symlink():
            raise RuntimeError(f"Worktree missing or symlink: {path}")
        if command(["git", "-C", str(path), "rev-parse", "HEAD"]) != revision:
            raise RuntimeError(f"Revision changed: {path}")
        if command(["git", "-C", str(path), "status", "--porcelain"]):
            raise RuntimeError(f"Worktree has uncommitted changes: {path}")
        if command(["git", "-C", str(path), "rev-parse", "@{u}"]) != revision:
            raise RuntimeError(f"Origin branch changed: {path}")
        if command(["git", "-C", str(path), "symbolic-ref", "--short", "HEAD"]) != branch:
            raise RuntimeError(f"Branch changed: {path}")
        references = process_references(path)
        if references:
            raise RuntimeError(f"Active process references: {path}: {references[:8]}")
        allocated = int(command(["du", "-sB1", str(path)]).split()[0])
        before = disk_usage(path).free
        command(["git", "-C", str(ROOT), "worktree", "remove", "--force", str(path)])
        after = disk_usage(path.parent).free
        if path.exists():
            raise RuntimeError(f"Worktree still exists: {path}")
        if command(["git", "-C", str(ROOT), "rev-parse", branch]) != revision:
            raise RuntimeError(f"Branch no longer points to expected revision: {branch}")
        result["deleted"].append({"path": str(path), "branch": branch,
                                  "revision": revision, "allocatedBytes": allocated,
                                  "freeBeforeBytes": before, "freeAfterBytes": after,
                                  "freeDeltaBytes": after - before})
        with tempfile.NamedTemporaryFile(mode="w", dir=REPORT_DIR,
                                         prefix=".retirement-", delete=False) as out:
            json.dump(result, out, ensure_ascii=False, indent=2)
            out.write("\n")
            temp = Path(out.name)
        temp.replace(RESULT)
        print(path, allocated, after - before, flush=True)


if __name__ == "__main__":
    main()
