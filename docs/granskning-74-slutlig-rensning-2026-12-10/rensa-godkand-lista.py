#!/usr/bin/env python3
"""One-off, fail-closed local cleanup for Matrik #74's reviewed 27 paths."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
APPROVED_REVISION = "acaa66d9a60874469fd7487e6250478d1bddf885"
APPROVED_DOC = "docs/granskning-74-aktivering-2026-12-10/RADERINGSKANDIDATER.md"
MANIFEST = HERE / "GODKAND-LISTA.json"
PREFLIGHT = HERE / "FORHANDS-KONTROLL.json"
RESULT = HERE / "RADERINGSRESULTAT.json"
STAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$")


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def command(args, env=None):
    result = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stderr[-500:]}")
    return result.stdout


def approved_rows(document):
    rows = {}
    for line in document.splitlines():
        if not line.startswith("| `/home/oscar/") or not ("Radera efter" in line or "Radera tillsammans" in line):
            continue
        cells = [part.strip() for part in line.split("|")]
        path = cells[1].strip("`")
        size = int(re.sub(r"\D", "", cells[2]))
        # Production rows have a backup-class column; archive/migration rows do not.
        index = 4 if cells[3] in ("operational", "editorial") else 3
        drive, dropbox = cells[index].strip("`"), cells[index + 1].strip("`")
        if path in rows:
            raise RuntimeError("Duplicate approved path")
        rows[path] = {"path": path, "fileBytes": size,
                      "driveSnapshot": drive, "dropboxSnapshot": dropbox}
    return rows


def local_measure(path):
    if path.is_symlink() or path.resolve(strict=True) != path:
        raise RuntimeError(f"Symlink or changed path: {path}")
    files = [path] if path.is_file() else list(path.rglob("*"))
    if not path.is_file() and not path.is_dir():
        raise RuntimeError(f"Not a regular file or directory: {path}")
    if any(entry.is_symlink() for entry in files):
        raise RuntimeError(f"Symlink inside approved path: {path}")
    regular = [entry for entry in files if entry.is_file()]
    return sum(entry.stat().st_size for entry in regular), \
           sum(entry.stat().st_blocks * 512 for entry in regular)


def verify_backup(path):
    manifest = json.loads((path / "manifest.json").read_text())
    if not manifest.get("stateFingerprints") or not manifest.get("counts") or \
       not {"database.dump", "files.tar.gz"}.issubset(manifest.get("files", {})):
        raise RuntimeError(f"Incomplete backup manifest: {path}")
    for name, expected in manifest["files"].items():
        file = path / name
        if not file.is_file() or file.is_symlink() or sha256(file) != expected:
            raise RuntimeError(f"Backup file changed: {file}")
    return "manifest SHA-256 and database fingerprints present"


def open_file_dependents(paths):
    candidates = tuple(str(path) for path in paths)
    users = []
    for fd in Path("/proc").glob("[0-9]*/fd/*"):
        try:
            target = os.readlink(fd)
        except (OSError, PermissionError):
            continue
        if any(target == path or target.startswith(path + "/") for path in candidates):
            users.append(str(fd))
    return users


def save(path, value):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
    temporary.replace(path)


def main():
    if sys.argv[1:] != ["--apply"]:
        raise RuntimeError("Exact --apply is required")
    approved = json.loads(MANIFEST.read_text())
    pinned = approved_rows(command(["git", "show", f"{APPROVED_REVISION}:{APPROVED_DOC}"]))
    if len(approved) != 27 or {item["path"]: item for item in approved} != pinned:
        raise RuntimeError("Exact list differs from reviewed commit")
    root = Path(os.environ["MATRIK_BACKUP_DEST_DIR"]).resolve(strict=True)
    targets = json.loads(Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"]).read_text())
    if {target["name"] for target in targets} != {"drive", "dropbox"}:
        raise RuntimeError("Both independent providers are required")
    lock_path = Path(os.environ["MATRIK_OFFSITE_LOCK"])
    with (root / ".matrik-automatic.lock").open("a+") as automatic, lock_path.open("a+") as offsite:
        fcntl.flock(automatic, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(offsite, fcntl.LOCK_EX | fcntl.LOCK_NB)
        journal = Path(os.environ["MATRIK_PRODUCTION_JOURNAL"])
        rollback = {Path(json.loads(line)["backup"]) for line in journal.read_text().splitlines()
                    if line and json.loads(line).get("backup")}
        paths = [Path(item["path"]) for item in approved]
        if rollback.intersection(paths):
            raise RuntimeError("A reviewed path is referenced by the deployment journal")
        if open_file_dependents(paths):
            raise RuntimeError("A reviewed path is open in a running process")
        snapshots = {}
        for target in targets:
            env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
                       RESTIC_PASSWORD_FILE=target["passwordFile"],
                       RCLONE_CONFIG=target["rcloneConfig"])
            command(["restic", "check"], env)
            snapshots[target["name"]] = {snap["id"]: snap for snap in
                                          json.loads(command(["restic", "snapshots", "--json"], env))}
        archives = {str(path): sha256(path) for path in paths if path.name.endswith((".tgz", ".tar.zst"))}
        checks = []
        for item, path in zip(approved, paths):
            if not path.exists() or path.is_symlink():
                raise RuntimeError(f"Missing or symlinked approved path: {path}")
            if path.is_dir() and (path / ".matrik-deployment-hold").exists():
                raise RuntimeError(f"Protected deployment hold on approved path: {path}")
            size, allocated = local_measure(path)
            if size != item["fileBytes"]:
                raise RuntimeError(f"Size changed: {path}: {size} != {item['fileBytes']}")
            is_archive = path.name.endswith((".tgz", ".tar.zst", ".sha256"))
            if is_archive:
                archive = str(path).removesuffix(".sha256")
                digest = archives.get(archive)
                if not digest:
                    raise RuntimeError(f"Missing approved archive for checksum: {path}")
                if path.name.endswith(".sha256") and not path.read_text().startswith(digest + "  "):
                    raise RuntimeError(f"Checksum sidecar mismatch: {path}")
                local_check = "archive SHA-256: " + digest
            else:
                local_check = verify_backup(path)
            for target in targets:
                snap_id = item[target["name"] + "Snapshot"]
                snap = snapshots[target["name"]].get(snap_id)
                if not snap:
                    raise RuntimeError(f"Missing {target['name']} snapshot for {path}")
                tags = set(snap.get("tags", []))
                if not {"matrik", "historical"}.issubset(tags):
                    raise RuntimeError(f"Unprotected external snapshot for {path}")
                if is_archive:
                    if {"source-archive", "archive-sha256:" + digest} - tags:
                        raise RuntimeError(f"Archive does not match external {target['name']} snapshot: {path}")
                elif not STAMP.fullmatch(path.name) or "source:" + path.name not in tags:
                    raise RuntimeError(f"Backup source tag differs in {target['name']} snapshot: {path}")
            checks.append({**item, "allocatedBytes": allocated, "localCheck": local_check,
                           "externalCheck": "snapshot ID, source/hash tag, historical tag and restic check on both"})
        before = shutil.disk_usage(root).free
        report = {"approvedRevision": APPROVED_REVISION, "checkedAt": datetime.now(timezone.utc).isoformat(),
                  "freeBytesBefore": before, "entries": checks}
        save(PREFLIGHT, report)
        result = {"freeBytesBefore": before, "deleted": [], "failed": []}
        save(RESULT, result)
        for item, path in zip(approved, paths):
            try:
                if path.is_dir() and not path.is_symlink():
                    shutil.rmtree(path)
                elif path.is_file() and not path.is_symlink():
                    path.unlink()
                else:
                    raise RuntimeError("Path changed immediately before deletion")
                result["deleted"].append(item["path"])
            except Exception as error:
                result["failed"].append({"path": item["path"], "error": str(error)})
            result["freeBytesAfter"] = shutil.disk_usage(root).free
            save(RESULT, result)
        print(json.dumps({"deleted": len(result["deleted"]), "failed": result["failed"],
                          "freeBytesBefore": before, "freeBytesAfter": result["freeBytesAfter"]}))
        if result["failed"]:
            raise RuntimeError("Some approved objects could not be removed")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Approved Matrik cleanup stopped: {error}", file=sys.stderr)
        sys.exit(1)
