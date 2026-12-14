import { spawn } from 'node:child_process';

// Backup providers may write credentials into diagnostic output. Never forward
// their output into a terminal or the system journal.
export async function quietSubprocess(command, args, {cwd, env}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, env, stdio: 'ignore'});
    child.once('error', () => reject(new Error('Backupkommandot kunde inte startas.')));
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`Backupkommandot misslyckades (status ${Number.isInteger(code) ? code : 'okänd'}).`)));
  });
}
