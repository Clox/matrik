import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { deploy, reconcile } from "../scripts/production-flow.js";

const root = path.resolve(import.meta.dirname, "..");
const old = "a".repeat(40);
const next = "b".repeat(40);

async function call(action, dir, target, extra = [], environment = process.env) {
  const child = spawn(process.execPath, ["scripts/production-action.js", action, "--target", target, "--simulate", dir, ...extra], {
    cwd: root, env: environment, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { output += part; });
  const code = await new Promise((resolve) => child.on("close", resolve));
  return { code, output };
}

async function simulation(state = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-deploy-test-"));
  await fs.writeFile(path.join(directory, ".matrik-simulation"), "");
  const stateFile = path.join(directory, "state.json");
  await fs.writeFile(stateFile, JSON.stringify({
    revision: old, active: true, clean: true, ancestor: true, pushed: true,
    migrations: [], sameData: true, ...state,
  }));
  return { directory, stateFile, async state() { return JSON.parse(await fs.readFile(stateFile)); },
    async operations() { return (await fs.readFile(path.join(directory, "operations.log"), "utf8").catch(() => "")).trim().split("\n").filter(Boolean); } };
}

test("normal code-only deployment reuses evidence and artifact without full tests or backup", async () => {
  const sim = await simulation();
  try {
    const result = await call("deploy", sim.directory, next);
    assert.equal(result.code, 0, result.output);
    assert.equal((await sim.state()).revision, next);
    assert.equal((await sim.state()).lastDeployment.mode, "code-only");
    assert.deepEqual(await sim.operations(), [
      `install:${next}`, "restart", "verify:service,web,api,db", "record",
    ]);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("code-only deployment is blocked when either external backup target or the local rollback point is missing", async () => {
  for (const state of [{ backupProviders: ["drive"] }, { localRollback: false }]) {
    const sim = await simulation(state);
    try {
      const result = await call("deploy", sim.directory, next);
      assert.notEqual(result.code, 0, result.output);
      assert.match(result.output, /backupskydd|rollbackpunkt/i);
      assert.equal((await sim.state()).revision, old);
      assert.deepEqual(await sim.operations(), []);
    } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
  }
});

test("a production release is blocked before verification when canonical DEV lacks current production", async () => {
  const sim = await simulation({ canonicalContainsProduction: false });
  try {
    const result = await call("deploy", sim.directory, next);
    assert.notEqual(result.code, 0, result.output);
    assert.match(result.output, /Kanoniska DEV-grenen innehåller inte den aktuella produktionsrevisionen/);
    assert.deepEqual(await sim.operations(), []);
    assert.equal((await sim.state()).revision, old);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("operator confirmation happens after readiness and before any backup or code change", async () => {
  let installs = 0;
  let backups = 0;
  let confirmed = false;
  const adapter = {
    async inspect() { return { revision: old, active: true, clean: true, correctDirectory: true,
      ancestor: true, pushed: true, environment: { platform: "linux", architecture: "x64", nodeMajor: 22 } }; },
    async verifyRelease(revision) { return { valid: true, revision, verifiedAt: new Date().toISOString(),
      artifact: { sha256: "c".repeat(64), files: [] }, artifactDirectory: "/verified/artifact",
      environment: { platform: "linux", architecture: "x64", nodeMajor: 22 },
      tests: { result: "passed" }, backupTests: { result: "passed" }, build: { result: "passed" } }; },
    async assessRisk() { return { level: "normal", reasons: [] }; },
    async migrations() { return []; },
    async artifactCompatibility() { return { compatible: true, reasons: [] }; },
    async checkDiskSpace() { return { ok: true }; },
    async checkBackupProtection() { return { ok: true, providers: ["drive", "dropbox"], localRollback: true }; },
    async completeBackup() { backups += 1; },
    async install() { installs += 1; },
    async restart() {},
    async verifyRunning() {},
    async record() {},
  };
  await assert.rejects(() => deploy(adapter, next, null, { confirm: async (summary) => {
    confirmed = true;
    assert.equal(summary.from, old);
    assert.equal(summary.to, next);
    assert.equal(summary.risk.level, "normal");
    throw new Error("local operator cancelled");
  } }), /local operator cancelled/);
  assert.equal(confirmed, true);
  assert.equal(backups, 0);
  assert.equal(installs, 0);
});

test("extended risk takes a complete backup and verifies it before installing", async () => {
  const sim = await simulation({ risk: { level: "extended", reasons: ["protected path"] } });
  try {
    const result = await call("deploy", sim.directory, next);
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(await sim.operations(), [
      "backup:complete", "backup:verify", `install:${next}`, "restart", "verify:service,web,api,db", "record",
    ]);
    const state = await sim.state();
    assert.equal(state.lastDeployment.mode, "extended");
    assert.equal(state.lastDeployment.backup, "backup-simulated");
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("migration changes require an exact compatibility assessment and remain extended", async () => {
  const sim = await simulation({
    migrations: ["migrations/999_additive.sql"],
    risk: { level: "extended", reasons: ["migration"] },
    assessment: { from: old, to: next, files: ["migrations/999_additive.sql"], backwardCompatible: true },
  });
  try {
    const assessmentFile = path.join(sim.directory, "assessment.json");
    await fs.writeFile(assessmentFile, JSON.stringify((await sim.state()).assessment));
    const rejected = await call("deploy", sim.directory, next);
    assert.notEqual(rejected.code, 0);
    assert.equal((await sim.state()).revision, old);
    const result = await call("deploy", sim.directory, next, ["--migration-assessment", assessmentFile]);
    assert.equal(result.code, 0, result.output);
    assert.deepEqual(await sim.operations(), [
      "backup:complete", "backup:verify", "db:migrate", `install:${next}`, "restart", "verify:service,web,api,db", "record",
    ]);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("migration assessment can be supplied from the local environment without CLI arguments", async () => {
  const sim = await simulation({migrations:["migrations/999_additive.sql"],risk:{level:"extended",reasons:["migration"]},assessment:{from:old,to:next,files:["migrations/999_additive.sql"],backwardCompatible:true}});
  try {
    const assessmentFile=path.join(sim.directory,"assessment.json");
    await fs.writeFile(assessmentFile,JSON.stringify((await sim.state()).assessment),{mode:0o600});
    const result=await call("deploy",sim.directory,next,[],{...process.env,MATRIK_MIGRATION_ASSESSMENT:assessmentFile});
    assert.equal(result.code,0,result.output);
    assert.ok((await sim.operations()).includes("db:migrate"));
  } finally { await fs.rm(sim.directory,{recursive:true,force:true}); }
});

test("missing evidence, changed ancestry, insufficient backup, and disk shortage block before install", async () => {
  for (const blockedState of [
    { evidenceValid: false, evidenceReason: "Verifieringsunderlag saknas." },
    { ancestor: false },
    { backupProtection: false },
    { diskSpace: false },
  ]) {
    const sim = await simulation(blockedState);
    try {
      const result = await call("deploy", sim.directory, next);
      assert.notEqual(result.code, 0);
      assert.equal((await sim.state()).revision, old);
      assert.doesNotMatch((await sim.operations()).join("\n"), /install:/);
    } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
  }
});

test("a failed health check restores code automatically without restoring data", async () => {
  const sim = await simulation({ fail: "health" });
  try {
    const result = await call("deploy", sim.directory, next);
    assert.notEqual(result.code, 0);
    assert.equal((await sim.state()).revision, old);
    assert.deepEqual(await sim.operations(), [
      `install:${next}`, "restart", "verify:service,web,api,db", `recover:${old}`, "verify:service,web,api,db",
    ]);
    assert.doesNotMatch((await sim.operations()).join("\n"), /backup:|restore:data/);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("simultaneous attempts are serialized by the deployment lock", async () => {
  const sim = await simulation({ inspectDelayMs: 120, installDelayMs: 1500 });
  try {
    const first = call("deploy", sim.directory, next);
    const lock = path.join(sim.directory, "deploy.lock");
    let held = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      held = await fs.stat(lock).then((value) => value.isDirectory()).catch(() => false);
      if (held) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(held, "First deployment did not acquire its lock.");
    const second = await call("deploy", sim.directory, next);
    const completed = await first;
    assert.equal(completed.code, 0, completed.output);
    assert.notEqual(second.code, 0);
    assert.match(second.output, /Produktionslås finns redan/);
    assert.equal((await sim.operations()).filter((step) => step.startsWith("install:")).length, 1);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("code rollback uses the preserved artifact and does not create another data backup", async () => {
  const sim = await simulation();
  try {
    const deployed = await call("deploy", sim.directory, next);
    assert.equal(deployed.code, 0, deployed.output);
    const rolledBack = await call("rollback", sim.directory, old, ["--queues-clear"]);
    assert.equal(rolledBack.code, 0, rolledBack.output);
    assert.equal((await sim.state()).revision, old);
    assert.equal((await sim.operations()).filter((step) => step === "backup:complete").length, 0);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }
});

test("extended rollback uses its saved build only after backup data matches", async () => {
  const sim = await simulation({ risk: { level: "extended", reasons: ["protected path"] } });
  try {
    const deployed = await call("deploy", sim.directory, next);
    assert.equal(deployed.code, 0, deployed.output);
    const before = await sim.operations();
    assert.equal((await sim.state()).lastDeployment.rollbackArtifactDirectory, `rollback-artifact:${old}`);

    const rolledBack = await call("rollback", sim.directory, old, ["--queues-clear"]);
    assert.equal(rolledBack.code, 0, rolledBack.output);
    const state = await sim.state();
    assert.equal(state.revision, old);
    assert.equal(state.lastDeployment.mode, "extended");
    assert.equal(state.lastDeployment.rollbackArtifactDirectory, `rollback-artifact:${next}`);
    assert.equal((await sim.operations()).filter((step) => step === "backup:complete").length, 2);
    assert.ok((await sim.operations()).indexOf(`install:${old}`) > before.length);
    assert.doesNotMatch((await sim.operations()).join("\n"), /restore:data/);
  } finally { await fs.rm(sim.directory, { recursive: true, force: true }); }

  const changed = await simulation({ risk: { level: "extended", reasons: ["protected path"] }, sameData: false });
  try {
    const deployed = await call("deploy", changed.directory, next);
    assert.equal(deployed.code, 0, deployed.output);
    const rolledBack = await call("rollback", changed.directory, old, ["--queues-clear"]);
    assert.notEqual(rolledBack.code, 0);
    assert.match(rolledBack.output, /Produktionsdata har ändrats/);
    assert.equal((await changed.state()).revision, next);
    assert.equal((await changed.operations()).includes(`install:${old}`), false);
  } finally { await fs.rm(changed.directory, { recursive: true, force: true }); }
});

test("reconcile records only an already healthy exact release after local confirmation", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-reconcile-test-"));
  try {
    const backupRoot = path.join(directory, "backups");
    const backup = path.join(backupRoot, "complete-point");
    await fs.mkdir(backup, { recursive: true });
    await fs.writeFile(path.join(backup, ".matrik-deployment-hold"), JSON.stringify({ action: "deploy", target: next }));
    await fs.writeFile(path.join(backup, "manifest.json"), JSON.stringify({ includesEditorial: true, stateFingerprints: { db: "f" } }));
    const artifactSha256 = "d".repeat(64);
    const records = [];
    const calls = [];
    const adapter = {
      async inspect() { calls.push("inspect"); return { revision: next, active: true, clean: true, correctDirectory: true, pushed: true }; },
      async isAncestor(ancestor, revision) { return ancestor === old && revision === next; },
      async migrations() { return []; },
      async lastDeployment() { return null; },
      async findRollbackArtifact(from, to) {
        assert.equal(from, old);
        assert.equal(to, next);
        return { directory: path.join(directory, "rollback-dist"), mode: "extended", artifactSha256 };
      },
      async verifyRelease(revision) { return { valid: revision === next, artifact: { sha256: artifactSha256 } }; },
      async verifyInstalledArtifact(revision) { assert.equal(revision, next); },
      async backupRoot() { return backupRoot; },
      async verifyBackupContents(value) { assert.equal(value, backup); calls.push("verify-backup"); },
      async verifyRunning(revision) { assert.equal(revision, next); calls.push("verify-running"); },
      async record(entry) { records.push(entry); calls.push("record"); },
    };

    const result = await reconcile(adapter, { target: next, from: old, backupPath: backup, confirm: async (summary) => {
      calls.push("confirm");
      assert.equal(summary.from, old);
      assert.equal(summary.to, next);
      assert.equal(summary.mode, "extended");
      assert.equal(summary.backup, backup);
      assert.deepEqual(calls, ["inspect", "verify-backup", "verify-running", "confirm"]);
    } });
    assert.equal(result.reconciled, true);
    assert.equal(records.length, 1);
    assert.equal(records[0].kind, "deploy");
    assert.equal(records[0].from, old);
    assert.equal(records[0].to, next);
    assert.equal(records[0].backup, backup);
    assert.equal(records[0].rollbackArtifactDirectory, path.join(directory, "rollback-dist"));
    assert.equal(calls.at(-1), "record");
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("reconcile of an applied migration requires exact assessment and a fresh verified backup", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-reconcile-migration-"));
  try {
    const backupRoot = path.join(directory, "backups");
    const backup = path.join(backupRoot, "post-migration-point");
    await fs.mkdir(backup, { recursive: true });
    await fs.writeFile(path.join(backup, "manifest.json"), JSON.stringify({
      includesEditorial: true, stateFingerprints: { db: "post-migration" },
    }));
    const files = ["migrations/006_membership_people.sql"];
    const artifactSha256 = "e".repeat(64);
    const records = [];
    const calls = [];
    const adapter = {
      async inspect() { return { revision: next, active: true, clean: true, correctDirectory: true, pushed: true }; },
      async isAncestor(ancestor, revision) { return ancestor === old && revision === next; },
      async migrations() { return files; },
      async migrationAssessment(from, to, migrations) {
        return { valid: from === old && to === next && JSON.stringify(migrations) === JSON.stringify(files),
          from, to, files, backwardCompatible: true };
      },
      async verifyAppliedMigrations(migrations) { assert.deepEqual(migrations, files); calls.push("verify-migrations"); return true; },
      async lastDeployment() { return null; },
      async findRollbackArtifact(from, to) {
        assert.equal(from, old); assert.equal(to, next);
        return { directory: path.join(directory, "rollback-dist"), mode: "extended", artifactSha256 };
      },
      async verifyRelease(revision) { return { valid: revision === next, artifact: { sha256: artifactSha256 } }; },
      async verifyInstalledArtifact(revision) { assert.equal(revision, next); },
      async verifyRunning(revision) { assert.equal(revision, next); calls.push("verify-running"); },
      async completeBackup() { calls.push("complete-backup"); return backup; },
      async verifyBackup(value) {
        assert.equal(value, backup); calls.push("verify-backup");
        await fs.writeFile(path.join(value, ".matrik-deployment-hold"), JSON.stringify({ action: "deploy", target: next }));
      },
      async backupRoot() { return backupRoot; },
      async verifyBackupContents(value) { assert.equal(value, backup); calls.push("verify-backup-contents"); },
      async record(entry) { records.push(entry); calls.push("record"); },
    };

    const result = await reconcile(adapter, { target: next, from: old, confirm: async (summary) => {
      calls.push("confirm");
      assert.equal(summary.backup, backup);
      assert.deepEqual(summary.migrations, files);
      assert.deepEqual(calls, ["verify-migrations", "verify-running", "complete-backup", "verify-backup", "verify-backup-contents",
        "verify-running", "confirm"]);
    } });
    assert.equal(result.reconciled, true);
    assert.deepEqual(result.migrations, files);
    assert.equal(records.length, 1);
    assert.deepEqual(records[0].migrations, files);
    assert.equal(records[0].mode, "extended");
    assert.equal(records[0].backup, backup);
    assert.equal(calls.at(-1), "record");

    const unassessed = { ...adapter,
      async migrationAssessment() { return null; },
      async completeBackup() { throw new Error("must not create a backup without assessment"); },
      async record() { throw new Error("must not record without assessment"); },
    };
    await assert.rejects(() => reconcile(unassessed, { target: next, from: old,
      confirm: async () => { throw new Error("must not confirm without assessment"); } }), /granskad kompatibilitetsbedömning/);

    const unapplied = { ...adapter,
      async verifyAppliedMigrations() { return false; },
      async completeBackup() { throw new Error("must not create a backup before migration verification"); },
      async record() { throw new Error("must not record before migration verification"); },
    };
    await assert.rejects(() => reconcile(unapplied, { target: next, from: old,
      confirm: async () => { throw new Error("must not confirm before migration verification"); } }), /aktiva databasstatus/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("reconcile rejects extended releases without their verified complete backup", async () => {
  let recorded = false;
  let confirmed = false;
  const adapter = {
    async inspect() { return { revision: next, active: true, clean: true, correctDirectory: true, pushed: true }; },
    async isAncestor(ancestor, revision) { return ancestor === old && revision === next; },
    async migrations() { return []; },
    async lastDeployment() { return null; },
    async findRollbackArtifact() { return { directory: "/private/rollback", mode: "extended", artifactSha256: "d".repeat(64) }; },
    async verifyRelease() { return { valid: true, artifact: { sha256: "d".repeat(64) } }; },
    async verifyInstalledArtifact() {},
    async record() { recorded = true; },
  };
  await assert.rejects(() => reconcile(adapter, { target: next, from: old, confirm: async () => { confirmed = true; } }),
    /Utökad driftsättning kräver --backup-dir/);
  assert.equal(confirmed, false);
  assert.equal(recorded, false);
});

test("simulation refuses an unmarked directory and symlinked state", async () => {
  const unmarked = await call("deploy", root, next);
  assert.notEqual(unmarked.code, 0);
  assert.match(unmarked.output, /Simulering kräver markerad katalog/);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-deploy-link-"));
  try {
    await fs.writeFile(path.join(directory, ".matrik-simulation"), "");
    await fs.writeFile(path.join(directory, "real-state.json"), JSON.stringify({ revision: old, active: true, clean: true, ancestor: true, pushed: true }));
    await fs.symlink(path.join(directory, "real-state.json"), path.join(directory, "state.json"));
    const linked = await call("deploy", directory, next);
    assert.notEqual(linked.code, 0);
    assert.match(linked.output, /Simuleringsstatus måste vara en vanlig fil/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("environment and session markers cannot bypass the local interactive terminal requirement", async () => {
  for (const [action, args] of [
    ["deploy", []],
    ["rollback", ["--target", old, "--queues-clear"]],
    ["reconcile", ["--target", next, "--from", old]],
  ]) {
    const child = spawn(process.execPath, ["scripts/production-action.js", action, ...args], {
      cwd: root,
      env: { PATH: process.env.PATH, HOME: process.env.HOME,
        MATRIK_PRODUCTION_ACTION: `${action}:${"f".repeat(40)}`, MATRIK_SYSTEM_ADMIN: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { output += part; });
    const code = await new Promise((resolve) => child.on("close", resolve));
    assert.notEqual(code, 0);
    assert.match(output, /interaktivt lokalt terminalfönster/);
    assert.doesNotMatch(output, /request\.sock|approval\.json|Startar tjänst|install:/);
  }
});
