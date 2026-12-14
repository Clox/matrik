import test from 'node:test';
import assert from 'node:assert/strict';
import { isBackupOnlyCheckout } from '../scripts/backup-checkpoint.js';

test('enbart granskat backupverktyg kan behålla den journalförda appens rollbackpunkt', () => {
  const base={journalRevision:'a'.repeat(40),currentRevision:'b'.repeat(40),ancestor:true,
    changedFiles:['AGENTS.md','docs/backupinfrastruktur.md','docs/drift-omgang-d.md','scripts/backup-offsite.py','scripts/migrate-historical-backups.py','test/test_backup_restore_container.py']};
  assert.equal(isBackupOnlyCheckout(base),true);
  for(const changedFiles of [[],[...base.changedFiles,'server/index.js'],['package.json'],['scripts/backup-local-runner.py']])
    assert.equal(isBackupOnlyCheckout({...base,changedFiles}),false);
  assert.equal(isBackupOnlyCheckout({...base,ancestor:false}),false);
  assert.equal(isBackupOnlyCheckout({...base,journalRevision:base.currentRevision}),false);
  assert.equal(isBackupOnlyCheckout({...base,journalRevision:'invalid'}),false);
});
