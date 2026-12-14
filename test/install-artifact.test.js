import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { removeInstallDirectory, resolveInstallDirectory } from '../scripts/install-artifact.js';

test('deployment installs the verified dist folder and not the artifact bundle root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'matrik-install-artifact-'));
  try {
    const artifact = path.join(root, 'artifact');
    const dist = path.join(artifact, 'dist');
    await fs.mkdir(dist, { recursive: true });
    await fs.writeFile(path.join(dist, 'index.html'), '<main>release</main>');
    await fs.writeFile(path.join(artifact, 'runtime-modules.tar.gz'), 'runtime');

    assert.equal(await resolveInstallDirectory({ artifactDirectory: artifact }), await fs.realpath(dist));
    await assert.rejects(resolveInstallDirectory({ artifactDirectory: root }), { code: 'ENOENT' });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('rollback installs the saved distribution directory itself', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'matrik-rollback-artifact-'));
  try {
    const dist = path.join(root, 'previous-dist');
    await fs.mkdir(dist);
    await fs.writeFile(path.join(dist, 'index.html'), '<main>previous</main>');
    assert.equal(await resolveInstallDirectory({ rollbackArtifactDirectory: dist }), await fs.realpath(dist));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('read-only installed directories can be removed without broadening file permissions', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'matrik-readonly-install-'));
  try {
    const dist = path.join(root, 'dist');
    const nested = path.join(dist, 'assets');
    await fs.mkdir(nested, { recursive: true });
    await fs.writeFile(path.join(dist, 'index.html'), '<main>release</main>', { mode: 0o400 });
    await fs.writeFile(path.join(nested, 'app.js'), 'export {}', { mode: 0o400 });
    await fs.chmod(nested, 0o000);
    await fs.chmod(dist, 0o500);

    await removeInstallDirectory(dist);
    await assert.rejects(fs.lstat(dist), { code: 'ENOENT' });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
