// A backup-only checkout must not be mistaken for an application deployment.
// This intentionally narrow set covers the documented self-managed restore
// hotfix; any other changed file still requires an exact journal entry.
const allowed = new Set([
  'AGENTS.md',
  'docs/backupinfrastruktur.md',
  'docs/drift-omgang-d.md',
  'scripts/backup-offsite.py',
  'scripts/migrate-historical-backups.py',
  'test/test_backup_restore_container.py',
]);
export function isBackupOnlyCheckout({ journalRevision, currentRevision, ancestor, changedFiles }) {
  return /^[a-f0-9]{40}$/.test(journalRevision || '') && /^[a-f0-9]{40}$/.test(currentRevision || '') &&
    journalRevision !== currentRevision && ancestor === true && Array.isArray(changedFiles) &&
    changedFiles.length > 0 && changedFiles.every(file => allowed.has(file));
}
