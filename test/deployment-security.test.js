import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createDeploymentAuthority, verifyAuthorityApproval } from "../scripts/deployment-authority.js";
import { hashTree } from "../scripts/release-evidence.js";
import { deploy } from "../scripts/production-flow.js";
import { createDeploymentAuthoritySocketServer } from "../server/deployment-authority-socket.js";
import { createDeploymentControl } from "../server/deployment-control.js";
import { createDeploymentApprovalServer } from "../server/deployment-approval.js";
import { createPrivateAuthorityStateStore, generateTotpSecret, signReleaseAttestation,
  totpCode, verifyReleaseAttestation, verifyTotp } from "../scripts/deployment-security.js";

const revision = "a".repeat(40);
const sourceTreeSha256 = "b".repeat(64);
const now = () => Date.UTC(2026, 11, 12, 12, 0, 0);

test("authority state is private to its Linux owner and rejects relaxed permissions", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-authority-state-"));
  const stateDirectory = path.join(directory, "private-state");
  const store = createPrivateAuthorityStateStore(stateDirectory);
  try {
    const initial = await store.read();
    assert.equal(initial.schema, 1);
    initial.lastTotpCounter = 123;
    await store.write(initial);
    const stateFile = path.join(stateDirectory, "state.json");
    const stat = await fs.stat(stateFile);
    assert.equal(stat.mode & 0o777, 0o600);
    assert.equal(stat.uid, process.getuid());
    assert.equal((await store.read()).lastTotpCounter, 123);
    await fs.chmod(stateFile, 0o644);
    await assert.rejects(store.read(), /säkerhetsfil|rättigheter/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

async function releaseFixture() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-authority-"));
  const artifactDirectory = path.join(directory, "artifact");
  await fs.mkdir(artifactDirectory);
  const artifactFile = path.join(artifactDirectory, "index.html");
  await fs.writeFile(artifactFile, "verified artifact\n");
  const artifact = await hashTree(artifactDirectory);
  await fs.chmod(artifactFile, 0o444);
  await fs.chmod(artifactDirectory, 0o555);
  const pair = crypto.generateKeyPairSync("ed25519");
  const payload = {
    schema: 2, revision, sourceTreeSha256, verifiedAt: new Date(now()).toISOString(),
    tests: { command: "npm run test:full", result: "passed" },
    backupTests: { command: "npm run test:backup", result: "passed" },
    build: { command: "npm run build", result: "passed" },
    runtimeDependencies: { command: "npm ci --omit=dev", result: "passed" },
    environment: { nodeVersion: "v22.1.0", nodeMajor: 22, packageLockSha256: "c".repeat(64) },
    artifact: { sha256: artifact.sha256, files: artifact.files },
  };
  const attestation = signReleaseAttestation(payload, pair.privateKey);
  return { directory, artifactDirectory, artifact, pair, payload, attestation,
    async cleanup() {
      await fs.chmod(artifactFile, 0o600).catch(() => {});
      await fs.chmod(artifactDirectory, 0o700).catch(() => {});
      await fs.rm(directory, { recursive: true, force: true });
    } };
}

test("Ed25519 release attestation binds test results, exact revision and artifact hash", async () => {
  const fixture = await releaseFixture();
  try {
    assert.equal(verifyReleaseAttestation(fixture.attestation, fixture.pair.publicKey, { revision, now: now() }).valid, true);
    assert.equal(verifyReleaseAttestation(fixture.attestation, fixture.pair.publicKey, { revision: "d".repeat(40), now: now() }).valid, false);
    const changed = structuredClone(fixture.attestation);
    changed.payload.tests.result = "skipped";
    assert.equal(verifyReleaseAttestation(changed, fixture.pair.publicKey, { revision, now: now() }).valid, false);
  } finally { await fixture.cleanup(); }
});

test("TOTP is one-time and release authorization is bound to the exact signed artifact", async () => {
  const fixture = await releaseFixture();
  const secret = generateTotpSecret();
  const authorityPair = crypto.generateKeyPairSync("ed25519");
  const state = { proposals: {}, lastTotpCounter: -1 };
  const dispatched = [];
  const authority = createDeploymentAuthority({
    publicKey: fixture.pair.publicKey,
    privateKey: authorityPair.privateKey,
    totpSecret: secret,
    origin: "http://127.0.0.1:4175",
    now,
    allowCurrentArtifactOwner: true,
    getReadiness: async () => ({ target: revision, ready: true, blockers: [],
      production: { revision: "d".repeat(40) }, risk: { level: "normal" }, migrations: [] }),
    loadRelease: async () => ({ attestation: fixture.attestation, artifactDirectory: fixture.artifactDirectory,
      sourceTreeSha256 }),
    readState: async () => structuredClone(state),
    writeState: async (value) => Object.assign(state, structuredClone(value)),
    dispatch: async (invocation) => { dispatched.push(invocation); return { mode: "code-only" }; },
  });
  try {
    const request = await authority.propose(revision);
    const details = await authority.proposal(request.id);
    assert.equal(details.revision, revision);
    assert.equal(details.artifactSha256, fixture.artifact.sha256);
    assert.equal(details.tests.result, "passed");
    await assert.rejects(authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: "123456", requestOrigin: "https://matrik.se" }), /separata driftportalen/);
    await assert.rejects(authority.approve({ id: request.id, revision: "d".repeat(40), artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, Math.floor(now() / 30_000)), requestOrigin: "http://127.0.0.1:4175" }), /visade revisionen/);

    const counter = Math.floor(now() / 30_000);
    const result = await authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, counter), requestOrigin: "http://127.0.0.1:4175" });
    assert.equal(result.status, "dispatched");
    assert.equal(dispatched.length, 1);
    assert.deepEqual(Object.keys(dispatched[0]).sort(), ["approval", "artifactDirectory", "artifactSha256", "revision"]);
    const verified = verifyAuthorityApproval(dispatched[0].approval, authorityPair.publicKey,
      { revision, productionRevision: "d".repeat(40), artifactSha256: fixture.artifact.sha256, sourceTreeSha256,
        attestationSha256: dispatched[0].approval.payload.attestationSha256 }, { now: now() });
    assert.equal(verified.valid, true);
    await assert.rejects(authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, counter + 1), requestOrigin: "http://127.0.0.1:4175" }), /redan använts/);
    assert.equal(dispatched.length, 1);
    assert.equal(verifyTotp(secret, totpCode(secret, counter), { now: now(), lastAcceptedCounter: counter }).valid, false);
  } finally { await fixture.cleanup(); }
});

test("changed artifact blocks approval after a valid release request", async () => {
  const fixture = await releaseFixture();
  const secret = generateTotpSecret();
  const authorityPair = crypto.generateKeyPairSync("ed25519");
  const state = { proposals: {}, lastTotpCounter: -1 };
  let dispatches = 0;
  const authority = createDeploymentAuthority({ publicKey: fixture.pair.publicKey, privateKey: authorityPair.privateKey,
    totpSecret: secret, origin: "http://127.0.0.1:4175", now, allowCurrentArtifactOwner: true,
    getReadiness: async () => ({ target: revision, ready: true, blockers: [], production: { revision: "d".repeat(40) }, risk: { level: "normal" }, migrations: [] }),
    loadRelease: async () => ({ attestation: fixture.attestation, artifactDirectory: fixture.artifactDirectory, sourceTreeSha256 }),
    readState: async () => structuredClone(state), writeState: async (value) => Object.assign(state, structuredClone(value)),
    dispatch: async () => { dispatches += 1; },
  });
  try {
    const request = await authority.propose(revision);
    await fs.chmod(path.join(fixture.artifactDirectory, "index.html"), 0o600);
    await fs.writeFile(path.join(fixture.artifactDirectory, "index.html"), "changed artifact\n");
    const details = await authority.proposal(request.id);
    assert.equal(details.status, "blocked");
    await assert.rejects(authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, Math.floor(now() / 30_000)), requestOrigin: "http://127.0.0.1:4175" }), /ändrats|skrivskyddad/);
    assert.equal(dispatches, 0);
  } finally { await fixture.cleanup(); }
});

test("repeated invalid operator codes keep a persistent lockout across authority restarts", async () => {
  const fixture = await releaseFixture();
  const secret = generateTotpSecret();
  const authorityPair = crypto.generateKeyPairSync("ed25519");
  const store = createPrivateAuthorityStateStore(path.join(fixture.directory, "authority-state"));
  let dispatches = 0;
  const createAuthority = () => createDeploymentAuthority({ publicKey: fixture.pair.publicKey, privateKey: authorityPair.privateKey,
      totpSecret: secret, origin: "http://127.0.0.1:4175", now, allowCurrentArtifactOwner: true,
      getReadiness: async () => ({ target: revision, ready: true, blockers: [], production: { revision: "d".repeat(40) }, risk: { level: "normal" }, migrations: [] }),
      loadRelease: async () => ({ attestation: fixture.attestation, artifactDirectory: fixture.artifactDirectory, sourceTreeSha256 }),
      readState: () => store.read(), writeState: (value) => store.write(value),
      dispatch: async () => { dispatches += 1; },
    });
  const authority = createAuthority();
  try {
    const request = await authority.propose(revision);
    const invalidCode = totpCode(secret, Math.floor(now() / 30_000)) === "000000" ? "000001" : "000000";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await assert.rejects(authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
        code: invalidCode, requestOrigin: "http://127.0.0.1:4175" }), /Engångskoden/);
    }
    await assert.rejects(authority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: invalidCode, requestOrigin: "http://127.0.0.1:4175" }), (error) => error.status === 429);
    assert.ok((await store.read()).failedTotpUntil > now());
    const restartedAuthority = createAuthority();
    await assert.rejects(restartedAuthority.approve({ id: request.id, revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, Math.floor(now() / 30_000)), requestOrigin: "http://127.0.0.1:4175" }), /spärrtiden/);
    assert.equal(dispatches, 0);
  } finally { await fixture.cleanup(); }
});

test("trusted approval portal shows the signed exact target and rejects cross-origin approval", async () => {
  const fixture = await releaseFixture();
  const secret = generateTotpSecret();
  const authorityPair = crypto.generateKeyPairSync("ed25519");
  const state = { proposals: {}, lastTotpCounter: -1 };
  let dispatches = 0;
  const portProbe = http.createServer();
  await new Promise((resolve) => portProbe.listen(0, "127.0.0.1", resolve));
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const authority = createDeploymentAuthority({ publicKey: fixture.pair.publicKey, privateKey: authorityPair.privateKey,
    totpSecret: secret, origin, now, allowCurrentArtifactOwner: true,
    getReadiness: async () => ({ target: revision, ready: true, blockers: [], production: { revision: "d".repeat(40) }, risk: { level: "normal" }, migrations: [] }),
    loadRelease: async () => ({ attestation: fixture.attestation, artifactDirectory: fixture.artifactDirectory, sourceTreeSha256 }),
    readState: async () => structuredClone(state), writeState: async (value) => Object.assign(state, structuredClone(value)),
    dispatch: async () => { dispatches += 1; return { mode: "code-only" }; },
  });
  const portal = createDeploymentApprovalServer({ authority, port, origin });
  try {
    await portal.listen();
    const request = await authority.propose(revision);
    const page = await fetch(request.approvalUrl);
    const markup = await page.text();
    assert.equal(page.status, 200);
    assert.match(markup, new RegExp(revision));
    assert.match(markup, new RegExp(fixture.artifact.sha256));
    assert.match(markup, /Oscars autentiseringsapp/);
    const form = new URLSearchParams({ revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, Math.floor(now() / 30_000)) });
    const denied = await fetch(request.approvalUrl, { method: "POST", headers: {
      Origin: "https://matrik.se", "Content-Type": "application/x-www-form-urlencoded",
    }, body: form });
    assert.equal(denied.status, 403);
    assert.equal(dispatches, 0);
    const approved = await fetch(request.approvalUrl, { method: "POST", headers: {
      Origin: origin, "Content-Type": "application/x-www-form-urlencoded",
    }, body: form });
    assert.equal(approved.status, 200);
    assert.match(await approved.text(), /Godkännande registrerat/);
    assert.equal(dispatches, 1);
    const replay = await fetch(request.approvalUrl, { method: "POST", headers: {
      Origin: origin, "Content-Type": "application/x-www-form-urlencoded",
    }, body: form });
    assert.equal(replay.status, 409);
    assert.equal(dispatches, 1);
  } finally {
    await portal.close();
    await fixture.cleanup();
  }
});

test("isolated DEV request, operator portal, signed approval and code-only production flow", async (t) => {
  const fixture = await releaseFixture();
  const secret = generateTotpSecret();
  const authorityPair = crypto.generateKeyPairSync("ed25519");
  const state = { proposals: {}, lastTotpCounter: -1 };
  const calls = [];
  let productionResult;
  const productionAdapter = {
    inspect: async () => ({ revision: "d".repeat(40), active: true, clean: true,
      correctDirectory: true, ancestor: true, pushed: true, environment: { platform: "linux", architecture: "x64", nodeMajor: 22 } }),
    verifyRelease: async () => ({ valid: true, revision, verifiedAt: fixture.payload.verifiedAt,
      artifact: fixture.payload.artifact, artifactDirectory: fixture.artifactDirectory,
      environment: fixture.payload.environment }),
    assessRisk: async () => ({ level: "normal", reasons: [] }),
    migrations: async () => [],
    artifactCompatibility: async () => ({ compatible: true, reasons: [] }),
    checkDiskSpace: async () => ({ ok: true }),
    checkBackupProtection: async () => ({ ok: true, providers: ["drive", "dropbox"] }),
    install: async (target, options) => { calls.push(["install", target, options.artifact.sha256]); await new Promise((resolve) => setTimeout(resolve, 20)); return { rollbackArtifactDirectory: "rollback:prior" }; },
    restart: async () => { calls.push(["restart"]); await new Promise((resolve) => setTimeout(resolve, 15)); },
    verifyRunning: async (target) => { calls.push(["health", target]); await new Promise((resolve) => setTimeout(resolve, 10)); },
    record: async (result) => { calls.push(["record"]); productionResult = result; },
  };
  const portProbe = http.createServer();
  await new Promise((resolve) => portProbe.listen(0, "127.0.0.1", resolve));
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const readiness = { target: revision, ready: true, blockers: [],
    production: { revision: "d".repeat(40) }, verification: { valid: true },
    risk: { level: "normal", reasons: [] }, migrations: [], backup: { ok: true }, disk: { ok: true } };
  const authority = createDeploymentAuthority({ publicKey: fixture.pair.publicKey, privateKey: authorityPair.privateKey,
    totpSecret: secret, origin, now, allowCurrentArtifactOwner: true,
    getReadiness: async () => readiness,
    loadRelease: async () => ({ attestation: fixture.attestation, artifactDirectory: fixture.artifactDirectory, sourceTreeSha256 }),
    readState: async () => structuredClone(state), writeState: async (value) => Object.assign(state, structuredClone(value)),
    dispatch: async (invocation) => {
      const approval = verifyAuthorityApproval(invocation.approval, authorityPair.publicKey,
        { action: "deploy", revision, productionRevision: "d".repeat(40), artifactSha256: fixture.artifact.sha256 }, { now: now() });
      assert.equal(approval.valid, true);
      assert.equal(invocation.artifactDirectory, fixture.artifactDirectory);
      productionResult = await deploy(productionAdapter, invocation.revision);
      return productionResult;
    },
  });
  const socketDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-authority-socket-"));
  const socketPath = path.join(socketDirectory, "request.sock");
  const requestServer = createDeploymentAuthoritySocketServer({ authority, socketPath, socketMode: 0o600 });
  const portal = createDeploymentApprovalServer({ authority, port, origin });
  try {
    await requestServer.listen();
    await portal.listen();
    const dev = createDeploymentControl({ socketPath });
    const devStatus = await dev.status();
    assert.equal(devStatus.canRequest, true);
    const proposal = await dev.propose(revision);
    const confirmPage = await fetch(proposal.approvalUrl);
    assert.equal(confirmPage.status, 200);
    assert.match(await confirmPage.text(), new RegExp(revision));
    const form = new URLSearchParams({ revision, artifactSha256: fixture.artifact.sha256,
      code: totpCode(secret, Math.floor(now() / 30_000)) });
    const approvalResponse = await fetch(proposal.approvalUrl, { method: "POST", headers: {
      Origin: origin, "Content-Type": "application/x-www-form-urlencoded",
    }, body: form });
    assert.equal(approvalResponse.status, 200);
    assert.equal(productionResult.mode, "code-only");
    assert.equal(productionResult.backup, null);
    assert.deepEqual(productionResult.migrations, []);
    assert.deepEqual(calls.map((item) => item[0]), ["install", "restart", "health", "record"]);
    assert.equal(productionResult.timings.some((item) => ["complete-backup", "verify-backup", "migrate"].includes(item.name)), false);
    const timingReport = productionResult.timings.map(({ name, elapsedMs }) => `${name}=${elapsedMs}ms`).join("; ");
    t.diagnostic(`normal code-only simulation: ${timingReport}; total=${productionResult.totalElapsedMs}ms`);
  } finally {
    await requestServer.close();
    await portal.close();
    await fs.rm(socketDirectory, { recursive: true, force: true });
    await fixture.cleanup();
  }
});
