#!/usr/bin/env python3
"""Remove only post-activation local points verified in both external repositories."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
import tempfile

ROOT = Path(__file__).resolve().parents[1]
STAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$")


def run(args, env=None):
    result = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"{args[0]} failed: {result.stderr[-500:]}")
    return result.stdout


def read_journal(path):
    entries = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    if not entries or any(not isinstance(item, dict) for item in entries):
        raise RuntimeError("Invalid or empty production journal")
    return entries


def snapshot_for(target, source, kind, protected=False):
    env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
               RESTIC_PASSWORD_FILE=target["passwordFile"],
               RCLONE_CONFIG=target["rcloneConfig"])
    snapshots = json.loads(run(["restic", "snapshots", "--json", "--tag", "source:" + source], env))
    required = {"matrik", kind, "source:" + source}
    return next((item for item in snapshots if required.issubset(item.get("tags", [])) and
                 (not protected or "deployment" in item.get("tags", []))), None)


def load_reviews():
    value = os.environ.get("MATRIK_DEPLOYMENT_RELEASE_REVIEWS")
    if not value:
        return {}
    path = Path(value)
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise RuntimeError("Deployment release reviews must be a private regular file")
    data = json.loads(path.read_text())
    if not isinstance(data, dict):
        raise RuntimeError("Invalid deployment release reviews")
    return data


def deployment_candidates(root, journal, activation, targets, now=None):
    """Release only post-activation deploy points after a fresh explicit risk review."""
    now = now or datetime.now(timezone.utc)
    entries = read_journal(journal)
    current = entries[-1]
    if current.get("kind") != "deploy" or not current.get("backup") or not current.get("at"):
        return [], ["Current journal entry is not a complete deployment"]
    current_backup = Path(current["backup"])
    if current_backup.parent != root or not current_backup.is_dir() or current_backup.is_symlink():
        raise RuntimeError("Current journal-referenced rollback backup is missing")
    current_at = datetime.fromisoformat(current["at"].replace("Z", "+00:00"))
    cutoff = current_at + timedelta(days=7)
    reviews = load_reviews()
    pending_file = root / ".matrik-multi-pending.json"
    pending = json.loads(pending_file.read_text()) if pending_file.exists() else {}
    if not isinstance(pending, dict) or any(not isinstance(value, str) for value in pending.values()):
        raise RuntimeError("Invalid pending external backups")
    releases, blocked = [], []
    for item in entries[:-1]:
        if item.get("kind") != "deploy" or not item.get("backup"):
            continue
        path = Path(item["backup"])
        if path.parent != root or not STAMP.fullmatch(path.name) or path.name < activation or \
           not path.is_dir() or path.is_symlink():
            continue
        if not (path / ".matrik-deployment-hold").is_file():
            continue
        if str(path) in pending.values():
            blocked.append(f"{path.name}: external upload is still pending")
            continue
        if now < cutoff:
            continue
        review = reviews.get(path.name)
        if not isinstance(review, dict) or not all(review.get(key) is True for key in
            ("incidentsResolved", "migrationsResolved", "offlineQueuesReviewed")):
            blocked.append(f"{path.name}: incident, migration and offline queue review is required")
            continue
        try:
            reviewed_at = datetime.fromisoformat(review["reviewedAt"].replace("Z", "+00:00"))
        except (KeyError, ValueError, AttributeError, TypeError):
            blocked.append(f"{path.name}: invalid review time")
            continue
        if reviewed_at.tzinfo is None or not cutoff <= reviewed_at <= now or now - reviewed_at > timedelta(days=1):
            blocked.append(f"{path.name}: risk review must be within 24 hours after the seven-day hold")
            continue
        if not (path / "manifest.json").is_file():
            blocked.append(f"{path.name}: local manifest is missing")
            continue
        newer = []
        for candidate in root.iterdir():
            if candidate == current_backup or candidate == path or not candidate.is_dir() or \
               candidate.is_symlink() or not STAMP.fullmatch(candidate.name):
                continue
            manifest_file = candidate / "manifest.json"
            if not manifest_file.is_file():
                continue
            try:
                manifest = json.loads(manifest_file.read_text())
                created = datetime.fromisoformat(manifest["createdAt"].replace("Z", "+00:00"))
                if manifest.get("includesEditorial") and manifest.get("stateFingerprints") and manifest.get("counts") and \
                   created.tzinfo is not None and created > current_at:
                    newer.append(candidate)
            except (OSError, KeyError, ValueError, TypeError, AttributeError):
                continue
        if not newer:
            blocked.append(f"{path.name}: no newer complete local backup after replacement")
            continue
        if not all(snapshot_for(target, path.name, "editorial", protected=True) for target in targets):
            blocked.append(f"{path.name}: protected deployment snapshot missing at a provider")
            continue
        verified_newer = False
        for candidate in newer:
            try:
                verified = []
                for target in targets:
                    snapshot = snapshot_for(target, candidate.name, "editorial")
                    status = json.loads(Path(target["statusFile"]).read_text())
                    verified.append(bool(snapshot and status.get("lastEditorialSnapshot") == snapshot["id"]))
            except (OSError, ValueError, KeyError, RuntimeError):
                verified = []
            if len(verified) == len(targets) and all(verified):
                verified_newer = True
                break
        if not verified_newer:
            blocked.append(f"{path.name}: newer complete backup has not been restore-verified by both providers")
            continue
        releases.append(path)
    return releases, blocked


def record_status(root, blocked):
    status = root / ".matrik-local-retention-status.json"
    with tempfile.NamedTemporaryFile(mode="w", dir=root, prefix=".retention-status-", delete=False) as output:
        os.fchmod(output.fileno(), 0o600)
        json.dump({"checkedAt": datetime.now(timezone.utc).isoformat(), "blockedDeployment": blocked}, output)
        output.write("\n")
        temporary = Path(output.name)
    temporary.replace(status)


def main():
    root = Path(os.environ["MATRIK_BACKUP_DEST_DIR"]).resolve(strict=True)
    journal = Path(os.environ["MATRIK_PRODUCTION_JOURNAL"]).resolve(strict=True)
    activation = json.loads(Path(os.environ["MATRIK_BACKUP_ACTIVATION_FILE"]).read_text())["firstManagedStamp"]
    if not STAMP.fullmatch(activation):
        raise RuntimeError("Invalid activation cutoff")
    targets = json.loads(Path(os.environ["MATRIK_OFFSITE_TARGETS_FILE"]).read_text())
    if {t["name"] for t in targets} != {"drive", "dropbox"}:
        raise RuntimeError("Local retention requires both independent targets")
    with (root / ".matrik-automatic.lock").open("a+") as outer, \
         Path(os.environ["MATRIK_OFFSITE_LOCK"]).open("a+") as shared:
        fcntl.flock(outer, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(shared, fcntl.LOCK_EX | fcntl.LOCK_NB)
        plan = json.loads(run(["node", str(ROOT / "scripts/backup-retention-plan.js"), str(root), str(journal)]))
        eligible = []
        for value in plan["candidates"]:
            path = Path(value)
            if path.parent != root or not STAMP.fullmatch(path.name) or path.name < activation:
                continue
            if not path.is_dir() or path.is_symlink() or (path / ".matrik-deployment-hold").exists():
                continue
            manifest = json.loads((path / "manifest.json").read_text())
            kind = "editorial" if manifest["includesEditorial"] else "operational"
            for target in targets:
                env = dict(os.environ, RESTIC_REPOSITORY=target["repository"],
                           RESTIC_PASSWORD_FILE=target["passwordFile"],
                           RCLONE_CONFIG=target["rcloneConfig"])
                snapshots = json.loads(run(["restic", "snapshots", "--json", "--tag", "source:" + path.name], env))
                if not any({kind, "matrik"}.issubset(item.get("tags", [])) and
                           not {"historical", "deployment"}.intersection(item.get("tags", []))
                           for item in snapshots):
                    raise RuntimeError(f"No verified {target['name']} snapshot for {path.name}")
            eligible.append(path)
        deployment, blocked = deployment_candidates(root, journal, activation, targets)
        eligible.extend(deployment)
        print(json.dumps({"eligible": [str(path) for path in eligible], "blockedDeployment": blocked,
                          "dryRun": "--apply" not in sys.argv}))
        if "--apply" in sys.argv:
            for path in eligible:
                shutil.rmtree(path)
            record_status(root, blocked)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError, BlockingIOError) as error:
        print(f"Matrik local retention failed: {error}", file=sys.stderr)
        sys.exit(1)
