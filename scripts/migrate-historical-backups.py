#!/usr/bin/env python3
"""Resume verified migration of the 24 approved historical production points.

Reads the reviewed candidate list, never deletes sources or prunes Restic.
Receipt JSONL is private and can be copied into a reviewed Markdown report.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PLAN = ROOT / "docs/granskning-74-backup-2026-12-10/RADERINGSKANDIDATER.md"
DEFAULT_RECEIPTS = Path.home() / ".local/share/matrik-offsite/historical-receipts.jsonl"
SOURCE_ROOT = Path("/home/oscar/.local/share/matrik-production-backups")
EXTRA_SOURCES = (
    Path("/home/oscar/.local/share/matrik-migration-backup-2026-12-07/d-complete/2026-12-07T13-53-52-151Z"),
    Path("/home/oscar/.local/share/matrik-migration-backup-2026-12-07/d-complete/2026-12-07T14-13-21-505Z"),
    Path("/home/oscar/.local/share/matrik-production-backups/bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z"),
)
ROW = re.compile(r"^\| `(/home/oscar/\.local/share/matrik-production-backups/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)` \|")


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def plan(file):
    sources = [Path(match.group(1)) for line in file.read_text().splitlines()
               if (match := ROW.match(line))]
    if len(sources) != 24 or len(set(sources)) != 24:
        raise RuntimeError(f"Expected exactly 24 distinct reviewed production points, got {len(sources)}")
    for source in sources:
        if source.parent != SOURCE_ROOT or not source.is_dir():
            raise RuntimeError(f"Missing reviewed source: {source}")
    return sources


def receipts(file):
    if not file.exists():
        return {}
    result = {}
    for line in file.read_text().splitlines():
        entry = json.loads(line)
        previous = result.get(entry["source"])
        if previous and entry.get("supersedesSnapshot") != previous["snapshot"]:
            raise RuntimeError(f"Unexplained duplicate receipt: {entry['source']}")
        result[entry["source"]] = entry
    return result


def remote_snapshots():
    env = dict(os.environ, RESTIC_REPOSITORY=os.environ["MATRIK_RESTIC_REPOSITORY"],
               RESTIC_PASSWORD_FILE=os.environ["MATRIK_RESTIC_PASSWORD_FILE"],
               RCLONE_CONFIG=os.environ["MATRIK_RCLONE_CONFIG"])
    result = subprocess.run(["restic", "snapshots", "--json", "--tag", "historical"],
                            capture_output=True, text=True, env=env, check=True)
    return json.loads(result.stdout), env


def existing_snapshot(source, manifest_hash, snapshots, env):
    tagged = [item for item in snapshots if
              "source:" + source.name in item.get("tags", [])]
    if not tagged:
        return None
    matching = []
    for item in tagged:
        manifest_path = item["paths"][0] + "/manifest.json"
        result = subprocess.run(["restic", "dump", item["id"], manifest_path],
                                capture_output=True, text=True, env=env, check=True)
        if json.loads(result.stdout).get("sourceManifestSha256") == manifest_hash:
            matching.append(item["id"])
    if len(matching) != 1:
        raise RuntimeError(f"Expected exactly one matching historical snapshot for {source}, got {len(matching)}")
    return matching[0]


def preserves_source_manifest(snapshot, manifest_hash, snapshots, env):
    matches = [item for item in snapshots if item["id"] == snapshot]
    if len(matches) != 1:
        raise RuntimeError(f"Missing historical snapshot: {snapshot}")
    path = matches[0]["paths"][0] + "/manifest.json"
    result = subprocess.run(["restic", "dump", snapshot, path],
                            capture_output=True, text=True, env=env, check=True)
    remote = json.loads(result.stdout)
    return remote.get("sourceManifestSha256") == manifest_hash and \
        remote.get("files", {}).get("source-manifest.json") == manifest_hash


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--plan", type=Path, default=DEFAULT_PLAN)
    parser.add_argument("--receipts", type=Path, default=DEFAULT_RECEIPTS)
    parser.add_argument("--extras", action="store_true", help="Also migrate two D backups and the preserved first deployment")
    args = parser.parse_args()
    if not all(os.environ.get(name) for name in ("MATRIK_RESTIC_REPOSITORY", "MATRIK_RESTIC_PASSWORD_FILE", "MATRIK_RCLONE_CONFIG", "MATRIK_RESTORE_TEST_CONTAINER")):
        raise RuntimeError("Private Matrik Restic and isolated restore-container variables are required")
    sources = plan(args.plan)
    if args.extras:
        if not all(source.is_dir() for source in EXTRA_SOURCES):
            raise RuntimeError("An additional reviewed source is missing")
        sources.extend(EXTRA_SOURCES)
    done = receipts(args.receipts)
    snapshots, restic_env = remote_snapshots()
    args.receipts.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with args.receipts.open("a", encoding="utf-8") as out:
        os.fchmod(out.fileno(), 0o600)
        for source in sources:
            manifest_hash = sha256(source / "manifest.json")
            old = done.get(str(source))
            if old:
                if old["sourceManifestSha256"] != manifest_hash or not old.get("restored"):
                    raise RuntimeError(f"Source changed or receipt incomplete: {source}")
                if preserves_source_manifest(old["snapshot"], manifest_hash, snapshots, restic_env):
                    print(f"already verified {source.name}: {old['snapshot']}", flush=True)
                    continue
            existing = None if old else existing_snapshot(source, manifest_hash, snapshots, restic_env)
            command = [sys.executable, str(ROOT / "scripts/backup-offsite.py")]
            if existing:
                command += ["restore-test", "--snapshot", existing]
            else:
                command += ["backup", "--historical", "--backup-dir", str(source)]
                if source == EXTRA_SOURCES[-1]:
                    command.append("--protect-deployment")
            result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
            if result.returncode:
                raise RuntimeError(f"Migration failed for {source}: {result.stderr[-1000:]}")
            entry = json.loads(result.stdout.strip().splitlines()[-1])
            if existing:
                original = json.loads((source / "manifest.json").read_text())
                entry = {"snapshot":existing, "source":str(source),
                         "type":"editorial" if original["includesEditorial"] else "operational",
                         "sourceCreatedAt":original["createdAt"],
                         "sourceManifestSha256":manifest_hash,
                         "historical":True, "restored":entry["restored"]}
            if entry["source"] != str(source) or not entry["restored"] or \
               entry["sourceManifestSha256"] != manifest_hash:
                raise RuntimeError(f"Invalid migration receipt: {source}")
            entry["localBytes"] = sum(file.stat().st_size for file in source.rglob("*") if file.is_file())
            if old:
                entry["supersedesSnapshot"] = old["snapshot"]
            out.write(json.dumps(entry, ensure_ascii=False) + "\n")
            out.flush()
            os.fsync(out.fileno())
            print(f"verified {source.name}: {entry['snapshot']}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, json.JSONDecodeError) as error:
        print(f"Historical migration stopped: {error}", file=sys.stderr)
        sys.exit(1)
