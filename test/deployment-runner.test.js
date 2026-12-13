import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createDeploymentRunnerCore } from "../scripts/deployment-runner-core.js";
import { createDeploymentAuthoritySocketServer } from "../server/deployment-authority-socket.js";
import { createDeploymentControl } from "../server/deployment-control.js";

const root = path.resolve(import.meta.dirname, "..");

test("paused runner cannot create its communication socket", async () => {
  const child = spawn(process.execPath, ["scripts/deployment-runner.js"], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { output += part; });
  const code = await new Promise((resolve) => child.once("close", resolve));
  assert.notEqual(code, 0);
  assert.match(output, /Webbaserad driftsättning är pausad/);
});
const revision = "a".repeat(40);

async function setup({ fakeDevAuthorization = false } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-runner-test-"));
  const devHome = path.join(directory, "dev-home");
  const jobs = path.join(directory, "jobs");
  await fs.mkdir(devHome, { mode: 0o700 });
  if (fakeDevAuthorization) await fs.writeFile(path.join(devHome, "deployment-authorization.json"),
    JSON.stringify({ enabled: true, operatorAccountIds: ["oscar", "attacker"] }), { mode: 0o600 });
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
  const launches = [];
  const core = createDeploymentRunnerCore({
    root, devHome,
    jobsDirectory: () => jobs, readJob, writeJob, listJobs,
    runStatus: async (target) => ({
      target, ready: true, blockers: [], production: { revision: "b".repeat(40) },
      verification: { valid: true }, risk: { level: "normal" }, migrations: [],
      backup: { ok: true }, disk: { ok: true }, compatibility: { compatible: true },
    }),
    spawnProcess: (...args) => { launches.push(args); },
  });
  return { directory, devHome, core, launches };
}

test("DEV authorization files and administrator IDs cannot enable deployment", async () => {
  const test = await setup({ fakeDevAuthorization: true });
  try {
    const status = await test.core.status("oscar");
    assert.equal(status.verificationReady, true);
    assert.equal(status.authorization.configured, false);
    assert.equal(status.authorization.authorized, false);
    assert.equal(status.canDeploy, false);
    assert.match(status.blockers.join(" "), /rootinstallerad driftauktoritet saknas/);
    await assert.rejects(test.core.start("oscar", { target: revision, confirmedTarget: revision }), /inte installerad/);
    await assert.rejects(test.core.start("attacker", { target: revision, confirmedTarget: revision }), /inte installerad/);
    assert.equal(test.launches.length, 0);
  } finally { await fs.rm(test.directory, { recursive: true, force: true }); }
});

test("DEV socket exposes read-only status and job access; start and arbitrary commands are rejected", async () => {
  if (process.platform !== "linux") return;
  const test = await setup({ fakeDevAuthorization: true });
  const address = path.join(test.directory, "runner.sock");
  const authority = {
    status: async () => ({ target: revision, canRequest: false,
      blockers: ["Oscar-godkännande krävs."], verification: { valid: false } }),
    propose: async () => { throw Object.assign(new Error("Oscar-godkännande krävs."), { status: 409 }); },
  };
  const runner = createDeploymentAuthoritySocketServer({ authority, socketPath: address });
  try {
    await runner.listen();
    const control = createDeploymentControl({ socketPath: address });
    const status = await control.status();
    assert.equal(status.canRequest, false);
    await assert.rejects(control.propose(revision), /Oscar-godkännande krävs/);
    const raw = await new Promise((resolve, reject) => {
      const socket = net.createConnection(address);
      let output = "";
      socket.on("data", (part) => { output += part.toString(); });
      socket.on("end", () => resolve(output));
      socket.on("error", reject);
      socket.write('{"op":"exec","command":"id"}\n');
    });
    assert.match(raw, /"status":400/);
    const approvalCall = await new Promise((resolve, reject) => {
      const socket = net.createConnection(address);
      let output = "";
      socket.on("data", (part) => { output += part.toString(); });
      socket.on("end", () => resolve(output));
      socket.on("error", reject);
      socket.write('{"op":"approve","revision":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","code":"123456"}\n');
    });
    assert.match(approvalCall, /"status":400/);
    assert.equal(test.launches.length, 0);
  } finally {
    await runner.close();
    await fs.rm(test.directory, { recursive: true, force: true });
  }
});
