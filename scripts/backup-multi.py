#!/usr/bin/env python3
"""Opt-in runner: one verified local export, independent Restic destinations.

This composes the existing local and offsite backup implementations. No
production systemd unit invokes it until a separate transition is approved.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "Verified local backup: "
NAME = re.compile(r"^[a-z][a-z0-9-]{0,31}$")


def load_targets():
    path = Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"])
    if not path.is_file() or path.stat().st_mode & 0o077:
        raise RuntimeError("Targets file must exist with mode 0600")
    raw = json.loads(path.read_text())
    if not isinstance(raw, list) or not raw:
        raise RuntimeError("Targets file must contain a nonempty array")
    result = {}
    repositories = set()
    for item in raw:
        name, repo = item["name"], item["repository"]
        if not isinstance(name, str) or not NAME.fullmatch(name) or name in result:
            raise RuntimeError("Invalid or repeated target name")
        if not isinstance(repo, str) or not repo.startswith("rclone:") or "teleleta" in repo.lower() or repo in repositories:
            raise RuntimeError("Invalid or shared repository")
        for key in ("passwordFile", "rcloneConfig"):
            value = item[key]
            if not isinstance(value, str) or not Path(value).is_file() or Path(value).stat().st_mode & 0o077:
                raise RuntimeError("Credential files must exist with private permissions")
        status = item["statusFile"]
        if not isinstance(status, str) or not Path(status).is_absolute():
            raise RuntimeError("Status file must have an absolute path")
        result[name] = item
        repositories.add(repo)
    return result


def validate_source(root, value):
    source = Path(value).resolve(strict=True)
    if source.parent != root or not (source / "manifest.json").is_file():
        raise RuntimeError("Pending backup is outside verified backup root")
    return source


def pending_path(root):
    return root / ".matrik-multi-pending.json"


def read_pending(root, targets):
    path = pending_path(root)
    if not path.exists():
        return {}
    content = json.loads(path.read_text())
    if not isinstance(content, dict) or set(content) - set(targets):
        raise RuntimeError("Pending file refers to an unconfigured target")
    return {name: validate_source(root, value) for name, value in content.items()}


def save_pending(root, pending):
    path = pending_path(root)
    if not pending:
        path.unlink(missing_ok=True)
        return
    with tempfile.NamedTemporaryFile(mode="w", dir=root, prefix=".pending-", delete=False) as output:
        os.fchmod(output.fileno(), 0o600)
        json.dump({name: str(source) for name, source in pending.items()}, output)
        output.write("\n")
        temporary = Path(output.name)
    temporary.replace(path)


def run(command, env=None):
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, env=env, check=False)
    if result.returncode:
        raise RuntimeError(f"{Path(command[1]).name} failed: {result.stderr[-1000:]}")
    return result.stdout


def upload(source, target, protect_deployment=False):
    env = dict(os.environ)
    env.update(MATRIK_RESTIC_REPOSITORY=target["repository"],
               MATRIK_RESTIC_PASSWORD_FILE=target["passwordFile"],
               MATRIK_RCLONE_CONFIG=target["rcloneConfig"],
               MATRIK_OFFSITE_STATUS=target["statusFile"])
    command = [sys.executable, str(ROOT / "scripts/backup-offsite.py"),
               "backup", "--backup-dir", str(source)]
    if protect_deployment:
        command.append("--protect-deployment")
    output = run(command, env=env)
    for line in reversed(output.splitlines()):
        try:
            result = json.loads(line)
            if isinstance(result, dict):
                return {"timingsMs": result.get("timingsMs", {}), "reused": bool(result.get("reused"))}
        except json.JSONDecodeError:
            continue
    raise RuntimeError("Offsite backup returned no timing result")


def elapsed_upload(source, target, protected, uploader, explicit_protection_argument=False):
    started = time.perf_counter()
    try:
        result = uploader(source, target, protected) if explicit_protection_argument else \
            uploader(source, target, True) if protected else uploader(source, target)
    except RuntimeError as error:
        error.elapsed_ms = round((time.perf_counter() - started) * 1000)
        raise
    elapsed_ms = round((time.perf_counter() - started) * 1000)
    phase = result.get("timingsMs", {}) if isinstance(result, dict) else {}
    return {"elapsedMs": elapsed_ms, "reused": bool(result.get("reused")) if isinstance(result, dict) else False,
            **{key: value for key, value in phase.items()
               if key in {"reuseCheck", "staging", "upload", "repositoryCheck", "restore", "files", "database"}
               and isinstance(value, int) and value >= 0}}


def perform(root, targets, include_editorial, local_runner=run, uploader=upload):
    pending = read_pending(root, targets)
    errors = {}
    target_timings = {}
    for name, source in list(pending.items()):
        try:
            target_timings[name] = elapsed_upload(source, targets[name],
                                                  (source / ".matrik-deployment-hold").exists(), uploader)
            pending.pop(name)
            save_pending(root, pending)
        except RuntimeError as error:
            target_timings[name] = {"elapsedMs": getattr(error, "elapsed_ms", 0)}
            errors[name] = str(error)
    command = [sys.executable, str(ROOT / "scripts/backup-local-runner.py")]
    if include_editorial:
        command.append("--include-editorial")
    export_started = time.perf_counter()
    output = local_runner(command)
    export_ms = round((time.perf_counter() - export_started) * 1000)
    lines = [line.removeprefix(PREFIX) for line in output.splitlines() if line.startswith(PREFIX)]
    if len(lines) != 1:
        raise RuntimeError("Local runner did not report one verified backup")
    source = validate_source(root, lines[0])
    # Persist every target before the first upload. If the process is killed,
    # a later run can retry this complete point for each remaining target.
    pending = {name: pending.get(name, source) for name in targets}
    save_pending(root, pending)
    for name, target in targets.items():
        try:
            target_timings[name] = elapsed_upload(source, target, False, uploader)
            pending.pop(name, None)
            errors.pop(name, None)
        except RuntimeError as error:
            target_timings[name] = {"elapsedMs": getattr(error, "elapsed_ms", 0)}
            errors[name] = str(error)
        save_pending(root, pending)
    return {"backup": str(source), "editorial": include_editorial,
            "verifiedTargets": sorted(set(targets) - set(pending)),
            "pendingTargets": sorted(pending), "errors": errors,
            "timingsMs": {"export": export_ms, "targets": target_timings}}


def perform_existing(root, targets, source, uploader=upload):
    source = validate_source(root, source)
    pending = read_pending(root, targets)
    if set(targets) != {"drive", "dropbox"}:
        raise RuntimeError("Protected deployment backups require both independent providers")
    if any(pending_source != source for pending_source in pending.values()):
        raise RuntimeError("An older backup remains pending; protected deployment was refused")
    pending = {name: source for name in targets}
    save_pending(root, pending)
    errors = {}
    target_timings = {}
    for name, target in targets.items():
        try:
            target_timings[name] = elapsed_upload(source, target, True, uploader)
            pending.pop(name, None)
        except RuntimeError as error:
            target_timings[name] = {"elapsedMs": getattr(error, "elapsed_ms", 0)}
            errors[name] = str(error)
        save_pending(root, pending)
    if errors or pending:
        error = RuntimeError("Both providers must verify the protected deployment backup")
        error.timings_ms = {"targets": target_timings}
        raise error
    return {"backup": str(source), "protectedDeployment": True,
            "verifiedTargets": sorted(set(targets) - set(pending)),
            "pendingTargets": sorted(pending), "errors": errors,
            "timingsMs": {"targets": target_timings}}


def perform_pending(root, targets, uploader=upload):
    pending = read_pending(root, targets)
    errors = {}
    target_timings = {}
    for name, source in list(pending.items()):
        try:
            target_timings[name] = elapsed_upload(source, targets[name],
                                                  (source / ".matrik-deployment-hold").exists(), uploader,
                                                  explicit_protection_argument=True)
            pending.pop(name)
            save_pending(root, pending)
        except RuntimeError as error:
            errors[name] = str(error)
    return {"retried": True, "pendingTargets": sorted(pending), "errors": errors,
            "timingsMs": {"targets": target_timings}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--include-editorial", action="store_true")
    parser.add_argument("--backup-dir", type=Path,
                        help="Upload an existing verified deployment backup instead of exporting again")
    parser.add_argument("--protect-deployment", action="store_true")
    parser.add_argument("--retry-only", action="store_true")
    args = parser.parse_args()
    if args.retry_only and (args.backup_dir or args.include_editorial or args.protect_deployment):
        raise RuntimeError("--retry-only cannot create or select a backup")
    if args.protect_deployment != bool(args.backup_dir):
        raise RuntimeError("--backup-dir requires --protect-deployment and vice versa")
    root = Path(os.environ.get("MATRIK_BACKUP_DEST_DIR") or ROOT / ".local/backups/complete").resolve()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    targets = load_targets()
    try:
        with (root / ".matrik-automatic.lock").open("a+") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            outcome = perform_pending(root, targets) if args.retry_only else \
                      perform_existing(root, targets, args.backup_dir) if args.backup_dir else \
                      perform(root, targets, args.include_editorial)
    except RuntimeError as error:
        timings = getattr(error, "timings_ms", None)
        if timings:
            print(json.dumps({"timingsMs": timings}))
        raise
    errors = outcome.pop("errors")
    print(json.dumps(outcome))
    if errors:
        for name, error in errors.items():
            print(f"Matrik offsite target {name} failed: {error}", file=sys.stderr)
        if args.retry_only or (not args.backup_dir or not outcome["verifiedTargets"]):
            raise RuntimeError("One or more required offsite targets remain pending")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, KeyError) as error:
        print(f"Automatic Matrik backup failed: {error}", file=sys.stderr)
        sys.exit(1)
