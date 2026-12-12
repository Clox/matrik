import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createDeploymentRunnerCore } from "../scripts/deployment-runner-core.js";
import { createDeploymentRunnerServer } from "../scripts/deployment-runner.js";
import { createDeploymentControl } from "../server/deployment-control.js";

const root = path.resolve(import.meta.dirname, "..");
const target = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const operator = "operator-1";
async function setup({ authorized = true } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-runner-test-"));
  const devHome = path.join(directory, "dev-home");
  const jobs = path.join(directory, "jobs");
  await fs.mkdir(devHome, { mode: 0o700 });
  if (authorized) await fs.writeFile(path.join(devHome, "deployment-authorization.json"),
    JSON.stringify({ enabled: true, operatorAccountIds: [operator] }), { mode: 0o600 });
  const jobDir = () => jobs;
  const readJob = async (id) => JSON.parse(await fs.readFile(path.join(jobs, `${id}.json`), "utf8"));
  const writeJob = async (job) => {
    await fs.mkdir(jobs, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(jobs, `${job.id}.json`), JSON.stringify(job), { mode: 0o600 });
  };
  const listJobs = async (limit = 10) => {
    const names = await fs.readdir(jobs).catch((error) => error.code === "ENOENT" ? [] : Promise.reject(error));
    const values = [];
    for (const name of names.filter((item) => item.endsWith(".json"))) values.push(await readJob(name.slice(0, -5)));
    return values.sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt))).slice(0, limit);
  };
  const calls = [];
  let nextPid = 10000;
  const core = createDeploymentRunnerCore({
    root, devHome,
    jobsDirectory: jobDir, readJob, writeJob, listJobs,
    runStatus: async (revision) => ({
      target: revision, ready: true, blockers: [],
      production: { revision: "b".repeat(40) },
      verification: { valid: true }, risk: { level: "normal" },
      migrations: [], backup: { ok: true }, disk: { ok: true }, compatibility: { compatible: true },
    }),
    spawnProcess: (command, args, options) => {
      calls.push({ command, args, options });
      const child = new EventEmitter();
      child.pid = nextPid++;
      child.unref = () => {};
      return child;
    },
    isProcessAlive: () => true,
  });
  return { directory, devHome, core, calls, jobs };
}

test("runner requires a separate private operator allowlist and an exact target", async () => {
  const denied = await setup({ authorized: false });
  try {
    const result = await denied.core.status(operator);
    assert.equal(result.authorization.configured, false);
    assert.equal(result.canDeploy, false);
    await assert.rejects(denied.core.start(operator, { target, confirmedTarget: target, requestId: crypto.randomUUID() }), /inte konfigurerad/);
  } finally { await fs.rm(denied.directory, { recursive: true, force: true }); }

  const allowed = await setup();
  try {
    await assert.rejects(allowed.core.start(operator, { target: "f".repeat(40), confirmedTarget: "f".repeat(40), requestId: crypto.randomUUID() }), /revisionen ändrades/);
    await assert.rejects(allowed.core.start(operator, { target, confirmedTarget: "f".repeat(40), requestId: crypto.randomUUID() }), /exakta fullständiga Git-revisionen/);
    await assert.rejects(allowed.core.start(operator, { target, confirmedTarget: target, requestId: "not-a-uuid" }), /engångs-ID/);
    await assert.rejects(allowed.core.start("another-account", { target, confirmedTarget: target, requestId: crypto.randomUUID() }), /saknar separat driftbehörighet/);
  } finally { await fs.rm(allowed.directory, { recursive: true, force: true }); }
});

test("runner starts only the fixed deployment command and keeps the job idempotent", async () => {
  const test = await setup();
  const id = crypto.randomUUID();
  try {
    const first = await test.core.start(operator, { target, confirmedTarget: target, requestId: id });
    assert.equal(first.status, "queued");
    assert.equal(test.calls.length, 1);
    assert.deepEqual(test.calls[0].args, [
      path.join(path.resolve(import.meta.dirname, ".."), "scripts/production-action.js"),
      "deploy", "--target", target, "--confirm", target, "--job-id", id,
    ]);
    assert.equal(test.calls[0].options.shell, false);
    assert.equal(test.calls[0].options.detached, true);
    assert.equal(test.calls[0].options.env.MATRIK_PRODUCTION_ACTION, `deploy:${target}`);
    assert.equal(test.calls[0].options.env.GOOGLE_CLIENT_SECRET, undefined);
    const replay = await test.core.start(operator, { target, confirmedTarget: target, requestId: id });
    assert.equal(replay.id, id);
    assert.equal(test.calls.length, 1);
    const status = await test.core.status(operator);
    assert.equal(status.job.id, id);
    assert.equal(status.canDeploy, false);
    await assert.rejects(test.core.start(operator, { target, confirmedTarget: target, requestId: crypto.randomUUID() }), /pågår redan/);
  } finally { await fs.rm(test.directory, { recursive: true, force: true }); }
});

test("local Unix socket exposes only the narrow status, job and start protocol", async () => {
  if (process.platform !== "linux") return;
  const test = await setup();
  const address = path.join(test.directory, "runner.sock");
  const runner = createDeploymentRunnerServer({ core: test.core, socketPath: address });
  try {
    await runner.listen();
    const control = createDeploymentControl({ socketPath: address });
    const status = await control.status({ id: operator });
    assert.equal(status.target, target);
    const job = await control.start({ id: operator }, { target, confirmedTarget: target, requestId: crypto.randomUUID() });
    assert.equal(job.status, "queued");
    assert.equal((await control.job({ id: operator }, job.id)).id, job.id);
  } finally {
    await runner.close();
    await fs.rm(test.directory, { recursive: true, force: true });
  }
});

test("runner returns unauthorized and malformed calls without spawning", async () => {
  if (process.platform !== "linux") return;
  const test = await setup();
  const address = path.join(test.directory, "runner.sock");
  const runner = createDeploymentRunnerServer({ core: test.core, socketPath: address });
  try {
    await runner.listen();
    const deniedClient = createDeploymentControl({ socketPath: address });
    await assert.rejects(deniedClient.start({ id: "unknown" }, { target, confirmedTarget: target, requestId: crypto.randomUUID() }), /saknar separat driftbehörighet/);
    assert.equal(test.calls.length, 0);
    const raw = await new Promise((resolve, reject) => {
      const socket = net.createConnection(address);
      let output = "";
      socket.on("data", (part) => { output += part.toString(); });
      socket.on("end", () => resolve(output));
      socket.on("error", reject);
      socket.write('{"op":"exec","accountId":"operator-1","command":"id"}\n');
    });
    assert.match(raw, /"status":400/);
    assert.equal(test.calls.length, 0);
  } finally {
    await runner.close();
    await fs.rm(test.directory, { recursive: true, force: true });
  }
});

test("concurrent requests are serialized and only one process is started", async () => {
  const test = await setup();
  try {
    const results = await Promise.allSettled([
      test.core.start(operator, { target, confirmedTarget: target, requestId: crypto.randomUUID() }),
      test.core.start(operator, { target, confirmedTarget: target, requestId: crypto.randomUUID() }),
    ]);
    assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(test.calls.length, 1);
  } finally { await fs.rm(test.directory, { recursive: true, force: true }); }
});
