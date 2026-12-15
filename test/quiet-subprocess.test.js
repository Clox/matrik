import test from 'node:test';
import assert from 'node:assert/strict';
import { quietSubprocess } from '../scripts/quiet-subprocess.js';

test('providerfel vidarebefordrar inte extern diagnostik', async () => {
  const marker = `prov-${Date.now()}`;
  await assert.rejects(quietSubprocess(process.execPath, ['-e', `process.stderr.write(${JSON.stringify(marker)});process.exit(7)`], {cwd:process.cwd(),env:process.env}),
    error => error.message.includes('status 7') && !error.message.includes(marker));
});

test('safe structured stdout can be captured without exposing provider stderr', async () => {
  const marker = `secret-diagnostic-${Date.now()}`;
  const output = await quietSubprocess(process.execPath,
    ['-e', `process.stdout.write(JSON.stringify({timingsMs:{upload:12}}));process.stderr.write(${JSON.stringify(marker)})`],
    {cwd:process.cwd(),env:process.env,captureStdout:true});
  assert.equal(output, '{"timingsMs":{"upload":12}}');
  assert.ok(!output.includes(marker));
});
