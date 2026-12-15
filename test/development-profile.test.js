import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDevelopmentProfile, findProfilePorts, validateProfileName } from "../scripts/development-profile.js";

test("profile names cannot escape the private profile directory", () => {
  assert.equal(validateProfileName("calendar-review"), "calendar-review");
  for (const name of ["../escape", "Upper", "one/two", "-start", "end-"])
    assert.throws(() => validateProfileName(name));
});

test("port allocator retries a colliding profile range", async () => {
  const visited = [];
  const result = await findProfilePorts({
    random: (() => { const values = [22000, 23000]; return () => values.shift(); })(),
    available: async port => { visited.push(port); return port >= 23000; },
  });
  assert.deepEqual(result, { dbPort: 23000, apiPort: 23001, webPort: 23002, smtpPort: 23003, mailPort: 23004 });
  assert.equal(visited.length, 10);
});

test("profile creation stores unique ports and secrets in private files", async () => {
  const profilesRoot = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-dev-profiles-"));
  try {
    const profile = await createDevelopmentProfile("calendar", {
      profilesRoot,
      available: async () => true,
      random: () => 24000,
    });
    const directoryStat = await fs.stat(profile.home);
    const fileStat = await fs.stat(profile.file);
    const config = JSON.parse(await fs.readFile(profile.file, "utf8"));
    assert.equal(directoryStat.mode & 0o777, 0o700);
    assert.equal(fileStat.mode & 0o777, 0o600);
    assert.deepEqual([config.dbPort, config.apiPort, config.webPort, config.smtpPort, config.mailPort], [24000, 24001, 24002, 24003, 24004]);
    assert.equal(/^[a-f0-9]{64}$/.test(config.dbPassword), true);
    assert.equal(/^[a-f0-9]{64}$/.test(config.appPassword), true);
    assert.equal(/^[a-f0-9]{64}$/.test(config.inviteSecret), true);
    await assert.rejects(() => createDevelopmentProfile("calendar", { profilesRoot }), /EEXIST/);
  } finally {
    await fs.rm(profilesRoot, { recursive: true, force: true });
  }
});
