#!/usr/bin/env python3
"""One-time deletion of exactly five explicitly approved local Matrik points.

Run --preflight first, then --apply-exact-approved after RESTORE-RESULTAT.json is complete.
No parent directory is ever selected for recursive deletion.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from datetime import datetime, timezone

BASE = Path('/home/oscar/.local/share/matrik-production-backups')
REPORT = Path(__file__).resolve().parent
APPROVED = [
    ('2026-12-10T11-11-31-258Z', 'f9f1306c38ff53bcb22ec1ecc78b99d7d35cefe305f19704ab9dad8e439d6e92',
     '59111da33471d51a7e630fb6c04676805bfb64aa1592021a779d63c59832f987',
     '52c673b9c7b613978f6c8de4ea7c2b7fa67784fc457c1f7b83cc7676aac54d19', 'deployment'),
    ('2026-12-10T18-59-35-227Z', '317cba331825465dba78865276214adedad6d698b5fb3fb60d07cf5b44897ad5',
     '6f9aab93fa43344ef74d1f31933e12542f85136e489bffb35d2f396cc0a853fb',
     'a183e61db0e72ca714b063dae30cbcb733eb8045d41959072f9da30b44152a73', 'deployment'),
    ('bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z',
     '1f7a24c7effbaf4d46b0fb8f2ebed2893df7c504c1ef7d9a0866ece6f1f5f253',
     'a9af7c5ffce3e1397f0c3ad83405d82ad6b8edb171be81bf7f3fdfae5d33bd3c',
     'c1ed043ec42ae3191d661f36e8b1cdfd7ef34f5814fa3ec1335ccfb16e856390', 'deployment'),
    ('2026-12-09T23-00-46-149Z', 'dee354e0b92ade136c7c67c3265449ce0eb26d7e9a4376688214406eef1b07ce',
     'e022040a6bb7018f2ab523c9581e2e5cd32bcca9eda557ca6515ad804baf76e4',
     '5785f369f61986731e40de643b101b2ba40e2ac348346d5f3e5477034cd234e3', 'historical'),
    ('2026-12-10T17-39-02-724Z', 'd3bbc08dac541fbf91d26657ae2bd58af022d2b2e4cb7f34ed9997271f2b1f64',
     '92d0d9c13eea39cb4eabca01b4d67a32cc0e570ad7453dffd2885d30e9149eb3',
     '23e4e73c82fdb4b9033b3af467c0ac522c43722292691e492bb49dadb708db35', 'historical'),
]


def fail(message):
    raise SystemExit(message)


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def active_reference(path):
    prefix = str(path) + os.sep
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit():
            continue
        for entry in [proc / 'cwd', proc / 'exe', *(proc / 'fd').glob('*')]:
            try:
                target = os.readlink(entry)
            except (OSError, PermissionError):
                continue
            if target == str(path) or target.startswith(prefix):
                return f'{proc.name}:{entry.name}'
    return None


def main():
    if sys.argv[1:] not in (['--preflight'], ['--apply-exact-approved']):
        fail('Explicit --preflight or --apply-exact-approved is required')
    if BASE.is_symlink() or not BASE.is_dir():
        fail('Unexpected backup root')
    journal = Path(os.environ['MATRIK_PRODUCTION_JOURNAL'])
    entries = [json.loads(line) for line in journal.read_text().splitlines() if line.strip()]
    if not entries or entries[-1].get('kind') != 'deploy':
        fail('Current production journal is missing or invalid')
    current = Path(entries[-1]['backup'])
    if current.parent != BASE or not current.is_dir() or current.is_symlink():
        fail('Current rollback backup is missing')
    targets = {item['name']: item for item in
               json.loads(Path(os.environ['MATRIK_OFFSITE_TARGETS_FILE']).read_text())}
    if set(targets) != {'drive', 'dropbox'}:
        fail('Exactly two independent targets are required')
    evidence = json.loads((REPORT / 'RESTORE-RESULTAT.json').read_text())
    snapshots = {}
    environments = {}
    for name, target in targets.items():
        env = dict(os.environ, RESTIC_REPOSITORY=target['repository'],
                   RESTIC_PASSWORD_FILE=target['passwordFile'],
                   RCLONE_CONFIG=target['rcloneConfig'])
        environments[name] = env
        result = subprocess.run(['restic', 'snapshots', '--json'], env=env,
                                capture_output=True, text=True, check=True)
        snapshots[name] = {item['id']: item for item in json.loads(result.stdout)}
    verified = []
    for relative, expected_hash, drive_id, dropbox_id, protection in APPROVED:
        path = BASE / relative
        if path == current or not path.is_dir() or path.is_symlink() or '..' in Path(relative).parts:
            fail(f'Unsafe or missing approved path: {path}')
        if path.parent not in (BASE, BASE / 'bevarade-forsta-driftsattningen'):
            fail(f'Unexpected parent: {path}')
        if any(child.is_symlink() for child in path.rglob('*')):
            fail(f'Symlink in approved directory: {path}')
        if active_reference(path):
            fail(f'Active process references approved directory: {path}')
        if sha256(path / 'manifest.json') != expected_hash:
            fail(f'Source manifest changed: {path}')
        manifest = json.loads((path / 'manifest.json').read_text())
        if not manifest.get('stateFingerprints') or not manifest.get('counts') or \
           not {'database.dump', 'files.tar.gz'}.issubset(manifest.get('files', {})):
            fail(f'Incomplete source backup: {path}')
        for relative_file, expected in manifest['files'].items():
            file = path / relative_file
            if file.is_symlink() or not file.is_file() or sha256(file) != expected:
                fail(f'Source file changed: {file}')
        for name, snapshot_id in [('drive', drive_id), ('dropbox', dropbox_id)]:
            item = snapshots[name].get(snapshot_id)
            required = {'matrik', 'editorial' if manifest['includesEditorial'] else 'operational',
                        protection, 'source:' + path.name}
            if not item or not required.issubset(item.get('tags', [])):
                fail(f'Protected external snapshot missing: {name}/{snapshot_id}')
            if evidence.get(path.name, {}).get(name) != snapshot_id:
                fail(f'Full restore evidence missing: {name}/{path.name}')
            listing = subprocess.run(['restic', 'ls', '--json', snapshot_id],
                                     env=environments[name], capture_output=True, text=True, check=True)
            nodes = list(map(json.loads, listing.stdout.splitlines()))
            source_paths = [node['path'] for node in nodes
                            if node.get('name') == 'source-manifest.json' and
                            node.get('path', '').endswith('/snapshot/source-manifest.json')]
            if not source_paths:
                # The first deployment snapshots predate source-manifest.json.
                source_paths = [node['path'] for node in nodes if node.get('name') == 'manifest.json'
                                and node.get('path', '').endswith('/snapshot/manifest.json')]
            if len(source_paths) != 1:
                fail(f'External source metadata missing: {name}/{path.name}')
            remote = subprocess.run(['restic', 'dump', snapshot_id, source_paths[0]],
                                    env=environments[name], capture_output=True, check=True).stdout
            if source_paths[0].endswith('/source-manifest.json'):
                if hashlib.sha256(remote).hexdigest() != expected_hash:
                    fail(f'External source manifest differs: {name}/{path.name}')
            else:
                metadata = json.loads(remote)
                if metadata.get('source') != path.name or metadata.get('counts') != manifest['counts'] or \
                   metadata.get('stateFingerprints') != manifest['stateFingerprints']:
                    fail(f'Legacy external metadata differs: {name}/{path.name}')
        verified.append({'path': str(path), 'manifestSha256': expected_hash,
                         'allocatedBytes': sum(file.stat().st_blocks * 512 for file in path.rglob('*') if file.is_file()),
                         'drive': drive_id, 'dropbox': dropbox_id})
    free_before = shutil.disk_usage(BASE).free
    if sys.argv[1:] == ['--preflight']:
        print(json.dumps({'verified': verified, 'currentRollback': str(current),
                          'freeBytes': free_before, 'dryRun': True}))
        return
    for item in verified:
        shutil.rmtree(item['path'])
    free_after = shutil.disk_usage(BASE).free
    output = {'at': datetime.now(timezone.utc).isoformat(), 'currentRollback': str(current),
              'deleted': verified, 'freeBeforeBytes': free_before,
              'freeAfterBytes': free_after, 'freeDeltaBytes': free_after - free_before}
    (REPORT / 'FEM-BACKUP-RESULTAT.json').write_text(json.dumps(output, indent=2) + '\n')
    print(json.dumps(output))


if __name__ == '__main__':
    main()
