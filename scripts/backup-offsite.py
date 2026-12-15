#!/usr/bin/env python3
"""Upload or verify an existing Matrik backup as encrypted Restic files.

This never changes production data or local retention. Each restore check uses a
temporary, network-isolated PostgreSQL container owned by the current run.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
from datetime import datetime, timezone


RESTORE_TEST_LABEL = "com.matrik.backup.restore-test=true"
RESTORE_TEST_IMAGE = (
    "postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73"
)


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


def matching_source_snapshots(snapshots, source_name, kind, required_tags):
    required = {"matrik", kind, "source:" + source_name, *required_tags}
    matches = [item for item in snapshots
               if required.issubset(set(item.get("tags") or [])) and item.get("id")]
    return sorted(matches, key=lambda item: item.get("time") or "", reverse=True)


def restored_snapshot_root(restored):
    matches = [item.parent for item in restored.rglob("manifest.json")
               if item.parent.name == "snapshot"]
    root_manifest = restored / "manifest.json"
    if not matches and root_manifest.is_file():
        try:
            if json.loads(root_manifest.read_text()).get("format") == "matrik-offsite-v1":
                return restored
        except (OSError, ValueError):
            pass
    if len(matches) != 1:
        fail("Expected exactly one restored Matrik snapshot")
    return matches[0]


def snapshot_subfolder(snapshot):
    """Restore only the Matrik snapshot directory, never temp-directory metadata."""
    paths = snapshot.get("paths")
    if not isinstance(paths, list):
        fail("Snapshot has no source path metadata")
    matches = []
    for value in paths:
        if not isinstance(value, str):
            continue
        candidate = Path(value)
        if candidate.is_absolute() and candidate.name == "snapshot" and ".." not in candidate.parts:
            matches.append(candidate.relative_to("/").as_posix())
    if len(matches) != 1:
        fail("Snapshot does not have one unambiguous Matrik source directory")
    return matches[0]


def docker(args):
    return run(["docker", *args])


def remove_restore_test_container(name):
    try:
        docker(["rm", "--force", name])
    except RuntimeError as error:
        if "No such container" not in str(error):
            raise


def clean_stale_restore_test_containers():
    """Remove only our managed test containers while holding the offsite lock."""
    identifiers = docker(["ps", "--all", "--quiet", "--filter",
                          "label=" + RESTORE_TEST_LABEL]).split()
    for identifier in identifiers:
        docker(["rm", "--force", identifier])


def start_restore_test_container():
    name = f"matrik-restore-test-{os.getpid()}-{secrets.token_hex(6)}"
    docker(["run", "--detach", "--rm", "--pull", "never", "--name", name,
            "--label", RESTORE_TEST_LABEL, "--network", "none",
            "--tmpfs", "/var/lib/postgresql/data:rw,nosuid,nodev,size=512m",
            "--env", "POSTGRES_HOST_AUTH_METHOD=trust", RESTORE_TEST_IMAGE])
    deadline = time.monotonic() + 60
    last_error = "PostgreSQL has not become ready yet"
    try:
        while time.monotonic() < deadline:
            try:
                docker(["exec", name, "pg_isready", "-U", "postgres"])
                return name
            except RuntimeError as error:
                last_error = str(error)
                time.sleep(0.5)
        fail(f"Isolated PostgreSQL restore test did not become ready within 60 seconds: {last_error[-500:]}")
    except Exception:
        try:
            remove_restore_test_container(name)
        except RuntimeError:
            pass
        raise


def verify_database(stage):
    container = start_restore_test_container()
    env = dict(os.environ)
    env["MATRIK_PG_CONTAINER"] = container
    try:
        run(["node", str(Path(__file__).with_name("verify-backup.js")),
             "--backup-dir", str(stage)], env=env)
    finally:
        remove_restore_test_container(container)


def reuse_existing_snapshot(env, source, kind, required_tags):
    timings = {"reuseCheck": 0, "restore": 0, "files": 0, "database": 0, "repositoryCheck": 0}
    phase_started = time.perf_counter()
    snapshots = json.loads(restic(env, "snapshots", "--json"))
    candidates = matching_source_snapshots(snapshots, source.name, kind, required_tags)
    expected_source_hash = sha256(source / "manifest.json")
    timings["reuseCheck"] += round((time.perf_counter() - phase_started) * 1000)
    for candidate in candidates:
        with tempfile.TemporaryDirectory(prefix="matrik-offsite-reuse-") as temporary:
            restored = Path(temporary)
            reference = f"{candidate['id']}:{snapshot_subfolder(candidate)}"
            phase_started = time.perf_counter()
            restic(env, "restore", reference, "--target", str(restored))
            timings["restore"] += round((time.perf_counter() - phase_started) * 1000)
            recovered = restored_snapshot_root(restored)
            phase_started = time.perf_counter()
            offsite_manifest = verify_files(recovered)
            timings["files"] += round((time.perf_counter() - phase_started) * 1000)
            if offsite_manifest.get("sourceManifestSha256") != expected_source_hash:
                continue
            phase_started = time.perf_counter()
            verify_database(recovered)
            timings["database"] += round((time.perf_counter() - phase_started) * 1000)
        phase_started = time.perf_counter()
        restic(env, "check")
        timings["repositoryCheck"] += round((time.perf_counter() - phase_started) * 1000)
        return {"snapshot": candidate["id"], "timingsMs": timings}
    return {"snapshot": None, "timingsMs": timings}


def lock():
    lock_file = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    lock_file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    handle = lock_file.open("a+")
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        handle.close()
        raise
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
        if args.action in ("backup", "restore-test"):
            clean_stale_restore_test_containers()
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
            protected = args.protect_deployment or (source / ".matrik-deployment-hold").exists()
            required_tags = set()
            if args.historical:
                required_tags.update(("historical", "source-time:" + source.name))
            if protected:
                required_tags.add("deployment")
            reuse = reuse_existing_snapshot(env, source, kind, required_tags)
            existing = reuse["snapshot"]
            reuse_timings = reuse["timingsMs"]
            reuse_check_ms = reuse_timings["reuseCheck"]
            if existing:
                now = datetime.now(timezone.utc).isoformat()
                if args.historical:
                    record_status(lastHistoricalMigration=now,
                                  lastHistoricalSnapshot=existing,
                                  lastRestoreTest=now)
                else:
                    record_status(**{f"last{kind.capitalize()}":now,
                                     f"last{kind.capitalize()}Snapshot":existing,
                                     "lastRestoreTest":now})
                print(json.dumps({"snapshot": existing, "source": str(source), "type": kind,
                                  "sourceCreatedAt": manifest.get("createdAt"),
                                  "sourceManifestSha256": sha256(source / "manifest.json"),
                                  "historical":args.historical, "restored": True, "reused": True,
                                  "timingsMs": {**reuse_timings, "staging": 0, "upload": 0}}))
                return
            with tempfile.TemporaryDirectory(prefix="matrik-offsite-") as temporary:
                stage = Path(temporary) / "snapshot"
                stage.mkdir(mode=0o700)
                phase_started = time.perf_counter()
                stage_backup(source, manifest, stage)
                staging_ms = round((time.perf_counter() - phase_started) * 1000)
                tags = ["--tag", "matrik", "--tag", kind, "--tag", "source:" + source.name]
                if args.historical:
                    tags += ["--tag", "historical"]
                    if not manifest.get("createdAt"):
                        fail("Historical backup has no original createdAt")
                    tags += ["--tag", "source-time:" + source.name]
                if protected:
                    tags += ["--tag", "deployment"]
                backup_env = dict(env)
                time_args = []
                if args.historical:
                    backup_env["TZ"] = "UTC"
                    original_time = datetime.fromisoformat(manifest["createdAt"].replace("Z", "+00:00"))
                    time_args = ["--time", original_time.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")]
                phase_started = time.perf_counter()
                output = restic(backup_env, "backup", "--json", *time_args, *tags, str(stage))
                upload_ms = round((time.perf_counter() - phase_started) * 1000)
                snap = snapshot_id(output)
                phase_started = time.perf_counter()
                restic(env, "check")
                repository_check_ms = round((time.perf_counter() - phase_started) * 1000)
                restored = Path(temporary) / "restored"
                phase_started = time.perf_counter()
                reference = f"{snap}:{stage.relative_to('/').as_posix()}"
                restic(env, "restore", reference, "--target", str(restored))
                restore_ms = round((time.perf_counter() - phase_started) * 1000)
                recovered = restored_snapshot_root(restored)
                phase_started = time.perf_counter()
                verify_files(recovered)
                files_ms = round((time.perf_counter() - phase_started) * 1000)
                phase_started = time.perf_counter()
                verify_database(recovered)
                database_ms = round((time.perf_counter() - phase_started) * 1000)
                if args.historical:
                    now = datetime.now(timezone.utc).isoformat()
                    record_status(lastHistoricalMigration=now,
                                  lastHistoricalSnapshot=snap, lastRestoreTest=now)
                else:
                    now = datetime.now(timezone.utc).isoformat()
                    record_status(**{f"last{kind.capitalize()}":now,
                                     f"last{kind.capitalize()}Snapshot":snap,
                                     "lastRestoreTest":now})
                print(json.dumps({"snapshot": snap, "source": str(source), "type": kind,
                                  "sourceCreatedAt": manifest.get("createdAt"),
                                  "sourceManifestSha256": sha256(source / "manifest.json"),
                                  "historical":args.historical, "restored": True,
                                  "timingsMs": {"reuseCheck": reuse_check_ms, "staging": staging_ms,
                                                "upload": upload_ms, "repositoryCheck": repository_check_ms,
                                                "restore": restore_ms, "files": files_ms,
                                                "database": database_ms}}))
            return
        if not args.snapshot:
            fail("--snapshot is required")
        snapshots = json.loads(restic(env, "snapshots", "--json"))
        matches = [item for item in snapshots if item.get("id") == args.snapshot]
        if len(matches) != 1:
            fail("Restore-test snapshot is missing or ambiguous")
        require_space(tempfile.gettempdir())
        with tempfile.TemporaryDirectory(prefix="matrik-offsite-restore-") as temporary:
            restored = Path(temporary)
            reference = f"{args.snapshot}:{snapshot_subfolder(matches[0])}"
            restic(env, "restore", reference, "--target", str(restored))
            recovered = restored_snapshot_root(restored)
            result = verify_files(recovered)
            verify_database(recovered)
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
