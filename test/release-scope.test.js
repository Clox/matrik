import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/release-scope.js", import.meta.url));

async function repository() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-release-scope-"));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "ignore" });
  git("init", "-q");
  git("config", "user.name", "Matrik test");
  git("config", "user.email", "matrik-test@example.invalid");
  await fs.writeFile(path.join(cwd, "base.txt"), "base\n");
  git("add", "base.txt"); git("commit", "-qm", "base");
  const base = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
  await fs.mkdir(path.join(cwd, "src"));
  await fs.writeFile(path.join(cwd, "src/style.css"), ".card { color: green; }\n");
  git("add", "src/style.css"); git("commit", "-qm", "small change");
  return { cwd, base };
}

test("release scope prints the exact file and commit delta before full verification", async (t) => {
  const repo = await repository();
  t.after(() => fs.rm(repo.cwd, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [script, "--from", repo.base], { cwd: repo.cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.commits, 1);
  assert.equal(report.changedFiles, 1);
  assert.deepEqual(report.changes, [{ status: "A", paths: ["src/style.css"] }]);
  assert.equal(report.insertions, 1);
  assert.equal(report.deletions, 0);
  assert.equal(report.risk.level, "normal");
});

test("release scope refuses unrelated history and dirty worktrees", async (t) => {
  const repo = await repository();
  t.after(() => fs.rm(repo.cwd, { recursive: true, force: true }));
  const unrelated = "f".repeat(40);
  const notAncestor = spawnSync(process.execPath, [script, "--from", unrelated], { cwd: repo.cwd, encoding: "utf8" });
  assert.notEqual(notAncestor.status, 0);
  await fs.writeFile(path.join(repo.cwd, "uncommitted.txt"), "pending\n");
  const dirty = spawnSync(process.execPath, [script, "--from", repo.base], { cwd: repo.cwd, encoding: "utf8" });
  assert.notEqual(dirty.status, 0);
  assert.match(dirty.stderr, /ren, committad/);
});
