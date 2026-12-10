import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pruneVerifiedBackups } from "../scripts/backup-retention.js";

test("gallring behåller senaste verifierade kopior per typ och orör ofullständiga", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-retention-"));
  try {
    for (let n = 0; n < 4; n++) {
      const directory = path.join(root, `2026-12-0${n + 1}T00-00-00-000Z`);
      await fs.mkdir(directory);
      await fs.writeFile(path.join(directory, "manifest.json"), JSON.stringify({
        includesEditorial: n === 3,
        files: { "database.dump": "sha", "files.tar.gz": "sha" },
      }));
    }
    const incomplete = path.join(root, "2026-12-05T00-00-00-000Z");
    await fs.mkdir(incomplete);
    await fs.writeFile(path.join(root,"2026-12-01T00-00-00-000Z",".matrik-deployment-hold"),"");
    await pruneVerifiedBackups(root, { daily: 2, weekly: 1 });
    assert.deepEqual((await fs.readdir(root)).sort(), [
      "2026-12-01T00-00-00-000Z", "2026-12-02T00-00-00-000Z", "2026-12-03T00-00-00-000Z",
      "2026-12-04T00-00-00-000Z", "2026-12-05T00-00-00-000Z",
    ]);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
