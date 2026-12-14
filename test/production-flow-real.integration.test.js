import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { deploy, rollback } from "../scripts/production-flow.js";
import { artifactCompatibility, hashTree } from "../scripts/release-evidence.js";
import { verifyReleaseEvidence } from "../scripts/release-evidence.js";

const root = path.resolve(import.meta.dirname, "..");
const productionRevision = "fb306f5ed5c16dfd59a776909ce0c334895100e9";

async function unusedPort() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForProcess(port, { requireHealthy = true } = {}) {
  let lastError;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(200) });
      if (!requireHealthy || response.ok) return response;
      throw new Error(`health returned ${response.status}`);
    } catch (error) {
      lastError = error;
      if (String(error.message).startsWith("health returned")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw lastError || new Error("Isolerad testprocess startade inte.");
}

async function fixture({ failHealth = false, failRollbackHealth = false } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-local-flow-"));
  const production = path.join(directory, "production");
  const source = path.join(directory, "source");
  await fs.mkdir(source);
  const git = (...args) => execFileSync("git", args, { cwd: source, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q");
  git("config", "user.name", "Matrik isolated test");
  git("config", "user.email", "matrik-isolated@example.invalid");
  await fs.writeFile(path.join(source, ".gitignore"), ".local/\n");
  await fs.copyFile(path.join(root, "test-support/deployment-install-server.js"), path.join(source, "server.js"));
  await fs.writeFile(path.join(source, "package.json"), '{"name":"matrik-isolated","type":"module"}\n');
  await fs.writeFile(path.join(source, "package-lock.json"), '{"name":"matrik-isolated","lockfileVersion":3,"packages":{}}\n');
  git("add", ".gitignore", "server.js", "package.json", "package-lock.json");
  git("commit", "-qm", "isolated production base");
  const previous = productionRevision;
  await fs.writeFile(path.join(source, "release-marker.txt"), "verified target\n");
  git("add", "release-marker.txt");
  git("commit", "-qm", "isolated verified release");
  const target = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/isolated-test", target);

  const release = path.join(source, ".local/verified-releases", target);
  const artifactDirectory = path.join(release, "artifact");
  const port = await unusedPort();
  await fs.mkdir(path.join(production, "dist"), { recursive: true });
  await fs.mkdir(path.join(artifactDirectory, "dist"), { recursive: true });
  await fs.chmod(release, 0o700);
  await fs.copyFile(path.join(root, "test-support/deployment-install-server.js"), path.join(production, "server.js"));
  await fs.writeFile(path.join(production, "dist/index.html"), "OLD_RELEASE\n");
  await fs.writeFile(path.join(artifactDirectory, "dist/index.html"), failHealth ? "FAIL_HEALTH\n" : "NEW_RELEASE\n");
  execFileSync("git", ["archive", "--format=tar", `--output=${path.join(artifactDirectory, "source.tar")}`, target], { cwd: source });
  const sourceCheck = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-local-source-"));
  execFileSync("tar", ["-xf", path.join(artifactDirectory, "source.tar"), "-C", sourceCheck]);
  const sourceTreeSha256 = (await hashTree(sourceCheck)).sha256;
  await fs.rm(sourceCheck, { recursive: true, force: true });
  const runtimeRoot = path.join(directory, "runtime");
  await fs.mkdir(path.join(runtimeRoot, "node_modules"), { recursive: true });
  execFileSync("tar", ["-czf", path.join(artifactDirectory, "runtime-modules.tar.gz"), "-C", runtimeRoot, "node_modules"]);
  const evidenceArtifact = await hashTree(artifactDirectory);
  await fs.writeFile(path.join(release, "verification.json"), JSON.stringify({
    schema: 2, revision: target, verifiedAt: new Date().toISOString(), sourceTreeSha256,
    environment: { platform: process.platform, architecture: process.arch, nodeMajor: Number(process.versions.node.split(".")[0]) },
    tests: { command: "npm run test:full", result: "passed" },
    backupTests: { command: "npm run test:backup", result: "passed" },
    build: { command: "npm run build", result: "passed" },
    runtimeDependencies: { command: "npm ci --omit=dev", result: "passed" },
    artifact: evidenceArtifact,
  }), { mode: 0o600 });
  let revision = previous;
  let child = null;
  let recorded = null;
  let backupCalls = 0;
  const rejectProductionRevisionHealth = failRollbackHealth;
  const dataPath = path.join(directory, "production-data.json");
  await fs.writeFile(dataPath, "unchanged-production-data\n");

  const start = async () => {
    child = spawn(process.execPath, ["server.js"], {
      cwd: production,
      env: { PATH: process.env.PATH, PORT: String(port) },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (part) => { stderr += part.toString("utf8"); });
    try { await waitForProcess(port, { requireHealthy: false }); }
    catch (error) { throw new Error(`${error.message}${stderr ? ` · ${stderr.trim()}` : ""}`); }
    return child.pid;
  };
  const stop = async () => {
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  };
  await start();
  const initialPid = child.pid;

  const adapter = {
    async inspect() {
      const cwd = child?.pid ? await fs.realpath(`/proc/${child.pid}/cwd`).catch(() => null) : null;
      return { revision, active: Boolean(child && child.exitCode === null), clean: true,
        correctDirectory: cwd === production, ancestor: true, pushed: true,
        environment: { platform: process.platform, architecture: process.arch,
          nodeMajor: Number(process.versions.node.split(".")[0]) } };
    },
    async verifyRelease(requested) {
      return requested === target ? verifyReleaseEvidence(source, requested, { requirePushed: true })
        : { valid: false, reason: "Isolerad revision stämmer inte.", revision: requested };
    },
    async assessRisk() { return { level: "normal", reasons: [] }; },
    artifactCompatibility: artifactCompatibility,
    async checkDiskSpace() { return { ok: true, availableBytes: 2 ** 32, requiredBytes: 2 ** 28 }; },
    async checkBackupProtection() { return { ok: true, localRollback: true, providers: ["drive", "dropbox"] }; },
    async isAncestor() { return true; },
    async migrations() { return []; },
    async completeBackup() { backupCalls += 1; return path.join(directory, "backup"); },
    async verifyBackup() {},
    async migrate() { throw new Error("Migrering ska inte köras i kod-only-provet."); },
    async install(requested, { artifactDirectory: source, artifact, rollbackArtifactDirectory }) {
      await stop();
      const savedCurrentArtifact = path.join(directory, `rollback-dist-${crypto.randomUUID()}`);
      await fs.cp(path.join(production, "dist"), savedCurrentArtifact, { recursive: true });
      let selectedArtifact = rollbackArtifactDirectory;
      if (source) {
        assert.equal(requested, target);
        const actual = await hashTree(source);
        assert.equal(actual.sha256, artifact.sha256);
        selectedArtifact = path.join(source, "dist");
      } else {
        assert.equal(requested, previous);
        assert.ok(rollbackArtifactDirectory);
      }
      await fs.rm(path.join(production, "dist"), { recursive: true });
      await fs.cp(selectedArtifact, path.join(production, "dist"), { recursive: true });
      revision = requested;
      return { rollbackArtifactDirectory: savedCurrentArtifact };
    },
    async recover(oldRevision, { rollbackArtifactDirectory }) {
      await stop();
      await fs.rm(path.join(production, "dist"), { recursive: true });
      await fs.cp(rollbackArtifactDirectory, path.join(production, "dist"), { recursive: true });
      revision = oldRevision;
      await start();
    },
    async restart() { await start(); },
    async verifyRunning(expectedRevision) {
      assert.equal(revision, expectedRevision);
      if (rejectProductionRevisionHealth && expectedRevision === previous)
        throw new Error("Isolated rollback health failure.");
      const cwd = await fs.realpath(`/proc/${child.pid}/cwd`);
      assert.equal(cwd, production);
      const response = await waitForProcess(port);
      assert.equal(response.status, 200);
      const status = await response.json();
      assert.equal(status.configured, true);
      const page = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), expectedRevision === target ? /NEW_RELEASE/ : /OLD_RELEASE/);
    },
    async record(entry) { recorded = entry; },
    async lastDeployment() { return recorded; },
    async sameData() { return true; },
  };

  return {
    directory, production, artifactDirectory, dataPath, port, adapter, initialPid, target,
    get pid() { return child?.pid; }, get backupCalls() { return backupCalls; }, get recorded() { return recorded; },
    async close() { await stop(); await fs.rm(directory, { recursive: true, force: true }); },
  };
}

test("isolated terminal flow copies verified files, restarts a real process and checks HTTP health", {
  skip: process.platform !== "linux",
}, async (t) => {
  const isolated = await fixture();
  t.after(() => isolated.close());
  const before = await fs.readFile(isolated.dataPath, "utf8");
  const result = await deploy(isolated.adapter, isolated.target);
  assert.equal(result.mode, "code-only");
  assert.equal(result.backup, null);
  assert.equal(isolated.backupCalls, 0);
  assert.notEqual(isolated.pid, isolated.initialPid);
  assert.equal(await fs.readFile(isolated.dataPath, "utf8"), before);
  assert.equal(isolated.recorded.to, isolated.target);
  assert.deepEqual(result.timings.map((item) => item.name), [
    "verify-production", "verify-release", "risk-assessment", "migration-check", "artifact-check",
    "disk-space-check", "backup-check", "install", "restart", "health-check", "record",
  ]);
  console.log(`ISOLATED_REAL_FLOW_TIMING ${JSON.stringify({ totalMs: result.totalElapsedMs, steps: result.timings })}`);
});

test("realistic health failure restores only previous code and keeps data unchanged", {
  skip: process.platform !== "linux",
}, async (t) => {
  const isolated = await fixture({ failHealth: true });
  t.after(() => isolated.close());
  const before = await fs.readFile(isolated.dataPath, "utf8");
  await assert.rejects(() => deploy(isolated.adapter, isolated.target), /health returned 503/);
  assert.notEqual(isolated.pid, isolated.initialPid);
  assert.equal(await fs.readFile(isolated.dataPath, "utf8"), before);
  const page = await fetch(`http://127.0.0.1:${isolated.port}/`);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "OLD_RELEASE\n");
  assert.equal(isolated.backupCalls, 0);
});

test("manual rollback restores the current production revision and preserves user data", {
  skip: process.platform !== "linux",
}, async (t) => {
  const isolated = await fixture();
  t.after(() => isolated.close());
  const dataBefore = await fs.readFile(isolated.dataPath, "utf8");
  await deploy(isolated.adapter, isolated.target);
  const activePid = isolated.pid;
  let confirmations = 0;
  const result = await rollback(isolated.adapter, productionRevision, true, { confirm: async (summary) => {
    confirmations += 1;
    assert.equal(summary.from, isolated.target);
    assert.equal(summary.to, productionRevision);
    assert.equal(summary.backupRequired, false);
    assert.equal(isolated.pid, activePid);
  } });

  assert.equal(confirmations, 1);
  assert.equal(result.to, productionRevision);
  assert.notEqual(isolated.pid, activePid);
  assert.equal(await fs.readFile(isolated.dataPath, "utf8"), dataBefore);
  assert.equal(isolated.backupCalls, 0);
  const page = await fetch(`http://127.0.0.1:${isolated.port}/`);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "OLD_RELEASE\n");
  assert.equal(isolated.recorded.kind, "rollback");
  assert.equal(isolated.recorded.to, productionRevision);
});

test("failed manual rollback restores the active code and leaves production data untouched", {
  skip: process.platform !== "linux",
}, async (t) => {
  const isolated = await fixture({ failRollbackHealth: true });
  t.after(() => isolated.close());
  const dataBefore = await fs.readFile(isolated.dataPath, "utf8");
  await deploy(isolated.adapter, isolated.target);
  await assert.rejects(() => rollback(isolated.adapter, productionRevision, true, { confirm: async () => {} }),
    /Manuell rollback misslyckades; tidigare kod/);
  assert.equal((await isolated.adapter.inspect()).revision, isolated.target);
  assert.equal(await fs.readFile(isolated.dataPath, "utf8"), dataBefore);
  const page = await fetch(`http://127.0.0.1:${isolated.port}/`);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "NEW_RELEASE\n");
  assert.equal(isolated.recorded.to, isolated.target);
});
