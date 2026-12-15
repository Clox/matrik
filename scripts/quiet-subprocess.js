import { spawn } from 'node:child_process';

// Backup providers may write credentials into diagnostic output. Never forward
// their output into a terminal or the system journal.
export async function quietSubprocess(command, args, {cwd, env, captureStdout = false}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, env, stdio: captureStdout ? ['ignore', 'pipe', 'ignore'] : 'ignore'});
    let output = '';
    let oversized = false;
    if (captureStdout) child.stdout.on('data', chunk => {
      if (output.length + chunk.length > 256 * 1024) oversized = true;
      else output += chunk.toString('utf8');
    });
    child.once('error', () => reject(new Error('Backupkommandot kunde inte startas.')));
    child.once('close', (code) => {
      if (code !== 0) {
        const error = new Error(`Backupkommandot misslyckades (status ${Number.isInteger(code) ? code : 'okänd'}).`);
        if (captureStdout && !oversized) error.stdout = output;
        reject(error);
      }
      else if (oversized) reject(new Error('Backupkommandot överskred tillåten rapportstorlek.'));
      else resolve(captureStdout ? output : undefined);
    });
  });
}
