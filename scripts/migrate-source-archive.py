#!/usr/bin/env python3
"""Migrate one legacy Matrik source archive as individual encrypted files.

No source archive is modified or deleted. Private temporary extraction and
remote restore coexist only while their file hashes and metadata are checked.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile

ALLOWED = {
    Path("/home/oscar/projects/matrik-backups/pre-etapper-2026-12-05.tgz"),
    Path("/home/oscar/.local/share/matrik-migration-backup-2026-12-07/legacy-source.tar.zst"),
}


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def interrupted(_signal, _frame):
    raise RuntimeError("Interrupted by SIGTERM")


def clean_stale_temporary():
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    for path in Path(tempfile.gettempdir()).glob("matrik-source-archive-*"):
        if path.is_dir() and not path.is_symlink() and path.stat().st_uid == os.getuid() and \
           datetime.fromtimestamp(path.stat().st_mtime, timezone.utc) < cutoff:
            shutil.rmtree(path)


def run(args, env):
    result = subprocess.run(args, env=env, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stderr[-1000:]}")
    return result.stdout


@contextmanager
def migration_lock():
    path = Path(os.environ.get("MATRIK_OFFSITE_LOCK", Path.home() / ".local/share/matrik-offsite.lock"))
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open("a+") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


@contextmanager
def members(source):
    if source.suffix == ".tgz":
        with tarfile.open(source, "r|gz") as archive:
            yield archive
    else:
        child = subprocess.Popen(["zstd", "-dc", str(source)], stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE)
        try:
            with tarfile.open(fileobj=child.stdout, mode="r|") as archive:
                yield archive
        finally:
            child.stdout.close()
            stderr = child.stderr.read()
            if child.wait():
                raise RuntimeError(f"zstd decompression failed: {stderr[-500:].decode(errors='replace')}")


def safe_name(member):
    name = PurePosixPath(member.name)
    if name.is_absolute() or ".." in name.parts or not (member.isfile() or member.isdir()):
        raise RuntimeError(f"Unsupported or unsafe source-archive member: {member.name}")
    normalized = str(name)
    if normalized in ("", "."):
        raise RuntimeError("Archive member has no path")
    return normalized


def scan(source):
    names = set()
    total = 0
    count = 0
    with members(source) as archive:
        for member in archive:
            name = safe_name(member)
            if name in names:
                raise RuntimeError(f"Duplicate source-archive path: {name}")
            names.add(name)
            count += 1
            if member.isfile():
                total += member.size
    return total, count


def extract(source, target):
    entries = []
    directories = []
    with members(source) as archive:
        for member in archive:
            name = safe_name(member)
            destination = target / name
            if member.isdir():
                destination.mkdir(parents=True, exist_ok=True)
                directories.append((destination, member.mode, member.mtime))
                digest = None
            else:
                destination.parent.mkdir(parents=True, exist_ok=True)
                digest_hash = hashlib.sha256()
                with archive.extractfile(member) as source_file, destination.open("xb") as output:
                    while chunk := source_file.read(1024 * 1024):
                        output.write(chunk)
                        digest_hash.update(chunk)
                os.chmod(destination, member.mode & 0o7777)
                os.utime(destination, (member.mtime, member.mtime))
                digest = digest_hash.hexdigest()
            entries.append({"path":name, "type":"directory" if member.isdir() else "file",
                            "size":member.size if member.isfile() else 0,
                            "sha256":digest, "mode":member.mode,
                            "mtime":member.mtime, "uid":member.uid,
                            "gid":member.gid, "uname":member.uname, "gname":member.gname,
                            "paxHeaders":member.pax_headers})
    for destination, mode, mtime in sorted(directories, key=lambda item:len(item[0].parts), reverse=True):
        os.chmod(destination, mode & 0o7777)
        os.utime(destination, (mtime, mtime))
    return entries


def verify_restored(target, manifest):
    for entry in manifest["entries"]:
        file = target / entry["path"]
        if file.is_symlink():
            raise RuntimeError(f"Unexpected restored symlink: {entry['path']}")
        if entry["type"] == "directory":
            if not file.is_dir():
                raise RuntimeError(f"Missing restored directory: {entry['path']}")
        elif not file.is_file() or file.stat().st_size != entry["size"] or \
             sha256(file) != entry["sha256"]:
            raise RuntimeError(f"Restored file mismatch: {entry['path']}")
        if stat.S_IMODE(file.stat().st_mode) != (entry["mode"] & 0o7777) or \
           int(file.stat().st_mtime) != int(entry["mtime"]):
            raise RuntimeError(f"Restored metadata mismatch: {entry['path']}")


def snapshot_id(output):
    for line in reversed(output.splitlines()):
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if item.get("message_type") == "summary" and item.get("snapshot_id"):
            return item["snapshot_id"]
    raise RuntimeError("Restic did not report a snapshot ID")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    source = args.archive.resolve(strict=True)
    if source not in ALLOWED:
        raise RuntimeError("Archive must be one of the two reviewed Matrik source archives")
    repo = os.environ.get("MATRIK_RESTIC_REPOSITORY")
    password = os.environ.get("MATRIK_RESTIC_PASSWORD_FILE")
    rclone = os.environ.get("MATRIK_RCLONE_CONFIG")
    if not repo or not password or not rclone or not Path(password).is_file() or not Path(rclone).is_file():
        raise RuntimeError("Private Matrik Restic and rclone configuration is required")
    env = dict(os.environ, RESTIC_REPOSITORY=repo, RESTIC_PASSWORD_FILE=password,
               RCLONE_CONFIG=rclone, TZ="UTC")
    with migration_lock():
        migrate(source, env)


def migrate(source, env):
    clean_stale_temporary()
    bytes_expected, count = scan(source)
    required = 2 * bytes_expected + 5 * 1024 ** 3
    free = shutil.disk_usage(tempfile.gettempdir()).free
    if free < required:
        raise RuntimeError(f"Insufficient temporary space: {free} bytes free, {required} required")
    with tempfile.TemporaryDirectory(prefix="matrik-source-archive-") as temporary:
        stage = Path(temporary) / "snapshot"
        contents = stage / "contents"
        contents.mkdir(parents=True, mode=0o700)
        entries = extract(source, contents)
        if len(entries) != count or sum(e["size"] for e in entries) != bytes_expected:
            raise RuntimeError("Archive changed during extraction")
        manifest = {"format":"matrik-source-archive-v1", "archive":source.name,
                    "archivePath":str(source), "archiveSha256":sha256(source),
                    "archiveMtime":source.stat().st_mtime, "entries":entries}
        sidecar = source.with_name(source.name + ".sha256")
        if sidecar.is_file():
            sidecar_text = sidecar.read_text()
            if not sidecar_text.startswith(manifest["archiveSha256"] + "  "):
                raise RuntimeError("Archive checksum sidecar differs from source archive")
            shutil.copy2(sidecar, stage / "archive-checksum.sha256")
            manifest["checksumSidecarPath"] = str(sidecar)
            manifest["checksumSidecarSha256"] = sha256(sidecar)
        (stage / "archive-manifest.json").write_text(json.dumps(manifest,ensure_ascii=False))
        (stage / "archive-manifest.json").chmod(0o600)
        original_time = datetime.fromtimestamp(source.stat().st_mtime,timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        existing = json.loads(run(["restic", "snapshots", "--json", "--tag", "archive-sha256:" + manifest["archiveSha256"]], env))
        if len(existing) > 1:
            raise RuntimeError("Multiple matching source-archive snapshots")
        if existing:
            snap = existing[0]["id"]
            snapshot_path = Path(existing[0]["paths"][0])
        else:
            output = run(["restic", "backup", "--json", "--time", original_time,
                          "--tag", "matrik", "--tag", "historical", "--tag", "source-archive",
                          "--tag", "archive:" + source.name, "--tag", "archive-sha256:" + manifest["archiveSha256"],
                          str(stage)], env)
            snap = snapshot_id(output)
            snapshot_path = stage
        run(["restic", "check"], env)
        restored = Path(temporary) / "restored"
        run(["restic", "restore", snap, "--target", str(restored)], env)
        recovered = restored / snapshot_path.relative_to("/")
        recovered_manifest = json.loads((recovered / "archive-manifest.json").read_text())
        if recovered_manifest != manifest:
            raise RuntimeError("Archive manifest changed after remote restore")
        if manifest.get("checksumSidecarSha256") and \
           sha256(recovered / "archive-checksum.sha256") != manifest["checksumSidecarSha256"]:
            raise RuntimeError("Restored archive checksum sidecar differs")
        verify_restored(recovered / "contents", recovered_manifest)
        print(json.dumps({"archive":str(source), "snapshot":snap, "files":sum(e["type"] == "file" for e in entries),
                          "directories":sum(e["type"] == "directory" for e in entries),
                          "uncompressedBytes":bytes_expected, "archiveSha256":manifest["archiveSha256"],
                          "restored":True}))


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except (OSError, RuntimeError, tarfile.TarError, ValueError) as error:
        print(f"Source archive migration failed: {error}", file=sys.stderr)
        sys.exit(1)
