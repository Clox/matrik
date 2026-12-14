import fs from 'node:fs/promises';
import path from 'node:path';

export async function resolveInstallDirectory({ artifactDirectory, rollbackArtifactDirectory }) {
  const directory = rollbackArtifactDirectory
    ? path.resolve(rollbackArtifactDirectory)
    : path.join(path.resolve(artifactDirectory), 'dist');
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error('Byggartefakten måste vara en vanlig katalog.');
  const index = await fs.lstat(path.join(directory, 'index.html'));
  if (!index.isFile() || index.isSymbolicLink())
    throw new Error('Byggartefakten saknar en vanlig index.html.');
  return fs.realpath(directory);
}

export async function removeInstallDirectory(directory) {
  const root = path.resolve(directory);
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
    throw new Error('Installerad byggnad måste vara en vanlig katalog.');

  async function makeDirectoriesOwnerWritable(current) {
    const currentStat = await fs.lstat(current);
    if (!currentStat.isDirectory() || currentStat.isSymbolicLink())
      throw new Error('Installerad byggnad innehåller en katalogtyp som inte stöds.');
    await fs.chmod(current, (currentStat.mode & 0o7777) | 0o700);
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        if (!entry.isFile())
          throw new Error('Installerad byggnad innehåller en filtyp som inte stöds.');
        continue;
      }
      const child = path.join(current, entry.name);
      const stat = await fs.lstat(child);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error('Installerad byggnad innehåller en katalogtyp som inte stöds.');
      await makeDirectoriesOwnerWritable(child);
    }
  }

  await makeDirectoriesOwnerWritable(root);
  await fs.rm(root, { recursive: true, force: true });
}
