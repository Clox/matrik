#!/usr/bin/env python3
"""Archive an existing verified Matrik backup as individual encrypted Restic files.

No production service, database, local retention or source backup is modified.
Configuration is explicit so a development test can use a separate local repo.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
from datetime import datetime, timezone


def fail(message):
    raise RuntimeError(message)


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run(args, *, env=None):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, env=env, check=False)
    if result.returncode:
        fail(f"{args[0]} {args[1] if len(args)>1 else ''} failed: {result.stderr[-1000:]}")
    return result.stdout


def config():
    repo = os.environ.get("MATRIK_RESTIC_REPOSITORY")
    password = os.environ.get("MATRIK_RESTIC_PASSWORD_FILE")
    if not repo or not password or not Path(password).is_file():
        fail("MATRIK_RESTIC_REPOSITORY and an existing MATRIK_RESTIC_PASSWORD_FILE are required")
    if "Teleleta" in repo or "teleleta" in repo.lower():
        fail("Matrik must use a separate repository from Teleleta")
    env = dict(os.environ)
    env.update(RESTIC_REPOSITORY=repo, RESTIC_PASSWORD_FILE=password)
    if os.environ.get("MATRIK_RCLONE_CONFIG"):
        if not Path(os.environ["MATRIK_RCLONE_CONFIG"]).is_file():
            fail("MATRIK_RCLONE_CONFIG does not exist")
        env["RCLONE_CONFIG"] = os.environ["MATRIK_RCLONE_CONFIG"]
    return env


def require_space(path, required_bytes=3 * 1024 ** 3):
    free = shutil.disk_usage(path).free
    if free < required_bytes:
        fail(f"Insufficient free space before staging/restore: {free} bytes available, {required_bytes} required")


def staging_space(source):
    with tarfile.open(source / "files.tar.gz", "r:gz") as archive:
        extracted = sum(item.size for item in archive if item.isfile())
    other = sum(file.stat().st_size for file in source.rglob("*")
                if file.is_file() and file.name != "files.tar.gz")
    # Backup and immediate remote restore coexist in the temporary directory.
    return max(3 * 1024 ** 3, 2 * (extracted + other) + 1024 ** 3)


def restic(env, *args):
    return run(["restic", *args], env=env)


def source_manifest(directory):
    directory = directory.resolve(strict=True)
    manifest = json.loads((directory / "manifest.json").read_text())
    if not manifest.get("stateFingerprints") or not manifest.get("counts"):
        fail("Source has no verified database restore fingerprints")
    required = {"database.dump", "files.tar.gz"}
    if not required.issubset(manifest.get("files", {})):
        fail("Source is not a complete Matrik backup")
    for relative, expected in manifest["files"].items():
        file = directory / relative
        if not file.is_file() or file.is_symlink() or sha256(file) != expected:
            fail(f"Missing or corrupt source file: {relative}")
    return directory, manifest


def safe_extract(archive, target):
    with tarfile.open(archive, "r:gz") as tar:
        for item in tar:
            name = Path(item.name)
            if name.is_absolute() or ".." in name.parts or not (item.isdir() or item.isfile()):
                fail(f"Unsafe tar member: {item.name}")
            if name.parts and name.parts[0] == "external":
                fail("Unexpected external member in files.tar.gz")
        tar.extractall(target, filter="data")


def stage_backup(source, manifest, stage):
    files = stage / "files"
    files.mkdir()
    safe_extract(source / "files.tar.gz", files)
    shutil.copy2(source / "database.dump", stage / "database.dump")
    shutil.copy2(source / "manifest.json", stage / "source-manifest.json")
    for optional in ("editorial", "external"):
        if (source / optional).exists():
            shutil.copytree(source / optional, stage / optional, symlinks=False)
    hashes = {}
    for file in sorted(stage.rglob("*")):
        if file.is_symlink():
            fail(f"Symlink in staged backup: {file}")
        if file.is_file():
            hashes[file.relative_to(stage).as_posix()] = sha256(file)
    required = ["files/" + name for name in manifest.get("requiredLocalFiles", [])]
    for name in required:
        if not (stage / name).exists():
            fail(f"Required source path absent after extraction: {name}")
    offsite = {
        "format": "matrik-offsite-v1", "source": source.name,
        "sourceCreatedAt": manifest.get("createdAt"),
        "sourceManifestSha256": sha256(source / "manifest.json"),
        "includesEditorial": manifest["includesEditorial"],
        "counts": manifest["counts"], "stateFingerprints": manifest["stateFingerprints"],
        "requiredLocalFiles": required, "files": hashes,
    }
    (stage / "manifest.json").write_text(json.dumps(offsite, indent=2) + "\n")
    (stage / "manifest.json").chmod(0o600)
    return offsite


def verify_files(stage):
    manifest = json.loads((stage / "manifest.json").read_text())
    if manifest.get("format") != "matrik-offsite-v1":
        fail("Unexpected offsite manifest format")
    for name, expected in manifest["files"].items():
        file = stage / name
        if not file.is_file() or file.is_symlink() or sha256(file) != expected:
            fail(f"Offsite file failed hash verification: {name}")
    if "source-manifest.json" in manifest["files"] and \
       manifest["files"]["source-manifest.json"] != manifest.get("sourceManifestSha256"):
        fail("Original source manifest differs from recorded SHA-256")
    for name in manifest.get("requiredLocalFiles", []):
        if not (stage / name).exists():
            fail(f"Required restored file absent: {name}")
    return manifest


def verify_database(stage):
    container = os.environ.get("MATRIK_RESTORE_TEST_CONTAINER")
    if not container or container == "matrik-db":
        fail("MATRIK_RESTORE_TEST_CONTAINER must name an isolated non-production PostgreSQL container")
    env = dict(os.environ)
    env["MATRIK_PG_CONTAINER"] = container
    run(["node", str(Path(__file__).with_name("verify-backup.js")),
         "--backup-dir", str(stage)], env=env)


def lock():
    lock_file = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    lock_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    handle = lock_file.open("a+")
    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    return handle


def clean_stale_temporary():
    temporary_root = Path(tempfile.gettempdir())
    # All Matrik writers share the lock held by the caller, so any existing
    # owned temporary directory with these prefixes belongs to an ended run.
    for prefix in ("matrik-offsite-",
                   "matrik-source-archive-", "matrik-legacy-local-restore-"):
        for directory in temporary_root.glob(prefix + "*"):
            if directory.is_dir() and not directory.is_symlink() and \
               directory.stat().st_uid == os.getuid():
                shutil.rmtree(directory)


def snapshot_id(output):
    for line in reversed(output.splitlines()):
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if item.get("message_type") == "summary" and item.get("snapshot_id"):
            return item["snapshot_id"]
    fail("Restic did not return a snapshot ID")


def record_status(**fields):
    status = Path(os.environ.get("MATRIK_OFFSITE_STATUS", Path.home() / ".local/share/matrik-offsite/status.json"))
    status.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    try:
        value = json.loads(status.read_text())
    except (OSError,ValueError):
        value = {}
    value.update(fields)
    with tempfile.NamedTemporaryFile(mode="w",dir=status.parent,prefix=".status-",delete=False) as out:
        os.fchmod(out.fileno(),0o600)
        json.dump(value,out,indent=2)
        out.write("\n")
        temporary = Path(out.name)
    temporary.replace(status)


def retention_args(kind):
    return ("--group-by", "", "--tag", kind, "--keep-tag", "deployment",
            "--keep-tag", "historical",
            "--keep-daily", "14", "--keep-weekly", "8",
            "--keep-monthly", "12", "--keep-yearly", "2")


def retention_selection(env, kind):
    groups = json.loads(restic(env, "forget", "--dry-run", "--json", *retention_args(kind)))
    removed = [item for group in groups for item in (group.get("remove") or [])]
    for item in removed:
        if set(item.get("tags") or ()) & {"historical", "deployment"}:
            fail("Retention selected a protected historical or deployment snapshot")
    return removed


def check_deployment_protection(env, journal_file):
    if not journal_file or not journal_file.is_file():
        fail("Retention requires an existing deployment journal")
    entries = [json.loads(line) for line in journal_file.read_text().splitlines() if line.strip()]
    if not entries or entries[-1].get("kind") != "deploy":
        return
    name = Path(entries[-1]["backup"]).name
    snapshots = json.loads(restic(env,"snapshots","--json"))
    if not any("deployment" in item.get("tags",[]) and
               "source:" + name in item.get("tags",[]) for item in snapshots):
        fail("Active deployment has no protected offsite snapshot")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("init", "backup", "check", "restore-test", "retention-plan", "retention-apply"))
    parser.add_argument("--backup-dir", type=Path)
    parser.add_argument("--snapshot")
    parser.add_argument("--journal", type=Path)
    parser.add_argument("--historical", action="store_true", help="Preserve source time and protect migrated history from retention")
    parser.add_argument("--protect-deployment", action="store_true", help="Protect a historical deployment point")
    args = parser.parse_args()
    env = config()
    with lock():
        clean_stale_temporary()
        if args.action == "init":
            restic(env, "init")
            print("Matrik Restic repository initialized")
            return
        if args.action == "check":
            restic(env, "check", "--read-data")
            record_status(lastFullCheck=datetime.now(timezone.utc).isoformat())
            print("Restic full data check passed")
            return
        if args.action == "retention-plan":
            for kind in ("operational", "editorial"):
                removed = retention_selection(env, kind)
                print(json.dumps({"kind":kind,"remove":[item["id"] for item in removed]}))
            return
        if args.action == "retention-apply":
            if os.environ.get("MATRIK_RETENTION_APPLY") != env["RESTIC_REPOSITORY"]:
                fail("Set MATRIK_RETENTION_APPLY to the exact repository for real retention")
            check_deployment_protection(env,args.journal)
            restic(env,"check")
            for kind in ("operational","editorial"):
                retention_selection(env, kind)
                restic(env,"forget",*retention_args(kind))
            restic(env,"check")
            record_status(lastRetention=datetime.now(timezone.utc).isoformat())
            print("Calendar snapshot retention completed without repository prune")
            return
        if args.action == "backup":
            if not args.backup_dir:
                fail("--backup-dir is required")
            source, manifest = source_manifest(args.backup_dir)
            kind = "editorial" if manifest["includesEditorial"] else "operational"
            require_space(tempfile.gettempdir(), staging_space(source))
            with tempfile.TemporaryDirectory(prefix="matrik-offsite-") as temporary:
                stage = Path(temporary) / "snapshot"
                stage.mkdir(mode=0o700)
                stage_backup(source, manifest, stage)
                tags = ["--tag", "matrik", "--tag", kind, "--tag", "source:" + source.name]
                if args.historical:
                    tags += ["--tag", "historical"]
                    if not manifest.get("createdAt"):
                        fail("Historical backup has no original createdAt")
                    tags += ["--tag", "source-time:" + source.name]
                if args.protect_deployment or (source / ".matrik-deployment-hold").exists():
                    tags += ["--tag", "deployment"]
                backup_env = dict(env)
                time_args = []
                if args.historical:
                    backup_env["TZ"] = "UTC"
                    original_time = datetime.fromisoformat(manifest["createdAt"].replace("Z", "+00:00"))
                    time_args = ["--time", original_time.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")]
                output = restic(backup_env, "backup", "--json", *time_args, *tags, str(stage))
                snap = snapshot_id(output)
                restic(env, "check")
                restored = Path(temporary) / "restored"
                restic(env, "restore", snap, "--target", str(restored))
                recovered = restored / stage.relative_to("/")
                verify_files(recovered)
                verify_database(recovered)
                if args.historical:
                    record_status(lastHistoricalMigration=datetime.now(timezone.utc).isoformat(),
                                  lastHistoricalSnapshot=snap)
                else:
                    record_status(**{f"last{kind.capitalize()}":datetime.now(timezone.utc).isoformat(),
                                     f"last{kind.capitalize()}Snapshot":snap})
                print(json.dumps({"snapshot": snap, "source": str(source), "type": kind,
                                  "sourceCreatedAt": manifest.get("createdAt"),
                                  "sourceManifestSha256": sha256(source / "manifest.json"),
                                  "historical":args.historical, "restored": True}))
            return
        if not args.snapshot:
            fail("--snapshot is required")
        require_space(tempfile.gettempdir())
        with tempfile.TemporaryDirectory(prefix="matrik-offsite-restore-") as temporary:
            restored = Path(temporary)
            restic(env, "restore", args.snapshot, "--target", str(restored))
            stages = list(restored.rglob("manifest.json"))
            matches = [p.parent for p in stages if p.parent.name == "snapshot"]
            if len(matches) != 1:
                fail("Expected exactly one restored Matrik snapshot")
            result = verify_files(matches[0])
            verify_database(matches[0])
            record_status(lastRestoreTest=datetime.now(timezone.utc).isoformat())
            print(json.dumps({"snapshot": args.snapshot, "source": result["source"],
                              "files": len(result["files"]), "restored": True}))


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda _signal, _frame: fail("Interrupted by SIGTERM"))
    try:
        main()
    except (OSError, RuntimeError, tarfile.TarError) as error:
        print(f"Matrik offsite backup failed: {error}", file=sys.stderr)
        sys.exit(1)
