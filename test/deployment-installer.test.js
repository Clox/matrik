import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import { spawn } from "node:child_process";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createDeploymentInstaller } from "../scripts/deployment-installer.js";
import { hashTree } from "../scripts/release-evidence.js";
import { approvalBinding, signOperatorApproval, signReleaseAttestation } from "../scripts/deployment-security.js";

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extractor = path.join(root, "ops/deployment/safe_extract.py");
const oldRevision = "b".repeat(40);
const newRevision = "a".repeat(40);

async function setReadonly(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await setReadonly(file);
    else await fs.chmod(file, 0o444);
  }
  await fs.chmod(directory, 0o555);
}

async function setWritable(directory) {
  const stat = await fs.lstat(directory).catch(() => null);
  if (!stat || stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    await fs.chmod(directory, 0o700).catch(() => {});
    for (const entry of await fs.readdir(directory)) await setWritable(path.join(directory, entry));
  } else await fs.chmod(directory, 0o600).catch(() => {});
}

async function waitHttp(url, attempts = 50) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { if ((await fetch(url)).ok) return; } catch { /* Wait for the process to bind. */ }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Testservern startade inte: ${url}`);
}

async function fixture({ failHealth = false, strictOwnership = false } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-install-real-"));
  if (strictOwnership) await fs.chmod(directory, 0o755);
  const dirs = {
    config: path.join(directory, "etc/matrik-deployer"),
    approval: path.join(directory, "run/matrik-deployer/approval"),
    releaseRoot: path.join(directory, "var/lib/matrik-deployer/releases"),
    consumed: path.join(directory, "var/lib/matrik-deployer/consumed"),
    staging: path.join(directory, "var/lib/matrik-deployer/installer-staging"),
    app: path.join(directory, "srv/matrik"),
    releases: path.join(directory, "srv/matrik/releases"),
    data: path.join(directory, "var/lib/matrik/.local"),
  };
  for (const folder of Object.values(dirs)) await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  await fs.chmod(dirs.config, 0o755);
  await fs.chmod(dirs.app, 0o755);
  await fs.chmod(dirs.releases, 0o755);
  await fs.chmod(dirs.releaseRoot, 0o755);
  if (strictOwnership) await fs.chmod(path.join(directory, "srv"), 0o755);
  await fs.chmod(dirs.consumed, 0o700);
  await fs.chmod(dirs.staging, 0o700);
  await fs.chmod(dirs.approval, 0o700);
  await fs.chmod(dirs.data, 0o700);
  const passwdFile = strictOwnership ? "/etc/passwd" : path.join(dirs.config, "passwd");
  if (!strictOwnership) await fs.writeFile(passwdFile, [
    "root:x:0:0:root:/root:/bin/sh",
    "matrik-deploy:x:1001:1001::/nonexistent:/usr/sbin/nologin",
    "matrik-verify:x:1002:1002::/nonexistent:/usr/sbin/nologin",
    "matrik-prod:x:1003:1003::/var/lib/matrik:/usr/sbin/nologin",
  ].join("\n"));

  const port = await new Promise((resolve) => {
    const server = http.createServer();
    server.listen(0, "127.0.0.1", () => {
      const selected = server.address().port;
      server.close(() => resolve(selected));
    });
  });
  const healthUrl = `http://127.0.0.1:${port}`;
  const currentLink = path.join(dirs.app, "current");
  const oldRelease = path.join(dirs.releases, oldRevision);
  await fs.mkdir(path.join(oldRelease, "dist"), { recursive: true });
  await fs.copyFile(path.join(root, "test/fixtures/deployment-install-server.js"), path.join(oldRelease, "server.js"));
  await fs.writeFile(path.join(oldRelease, "dist/index.html"), "OLD_RELEASE\n");
  await fs.writeFile(path.join(oldRelease, ".matrik-release.json"), JSON.stringify({
    revision: oldRevision, artifactSha256: "c".repeat(64),
  }));
  await setReadonly(oldRelease);
  await fs.symlink(oldRelease, currentLink);

  const source = path.join(directory, "source");
  await fs.mkdir(source);
  await fs.writeFile(path.join(source, "package.json"), '{"type":"module"}\n');
  await fs.writeFile(path.join(source, "package-lock.json"), '{"lockfileVersion":3,"packages":{}}\n');
  await fs.copyFile(path.join(root, "test/fixtures/deployment-install-server.js"), path.join(source, "server.js"));
  const sourceTreeSha256 = (await hashTree(source)).sha256;
  const sourceArchive = path.join(directory, "source.tar");
  await execFileAsync("tar", ["-cf", sourceArchive, "-C", source, "package.json", "package-lock.json", "server.js"]);

  const runtime = path.join(directory, "runtime");
  await fs.mkdir(path.join(runtime, "node_modules/matrik-runtime"), { recursive: true });
  await fs.writeFile(path.join(runtime, "node_modules/matrik-runtime/index.js"), "export default true;\n");
  const runtimeArchive = path.join(directory, "runtime.tar.gz");
  await execFileAsync("tar", ["-czf", runtimeArchive, "-C", runtime, "node_modules"]);

  const artifactDirectory = path.join(dirs.releaseRoot, newRevision, "artifact");
  await fs.mkdir(path.join(artifactDirectory, "dist"), { recursive: true });
  await fs.copyFile(sourceArchive, path.join(artifactDirectory, "source.tar"));
  await fs.copyFile(runtimeArchive, path.join(artifactDirectory, "runtime-modules.tar.gz"));
  await fs.writeFile(path.join(artifactDirectory, "dist/index.html"), failHealth ? "FAIL_HEALTH\n" : "NEW_RELEASE\n");
  const artifact = await hashTree(artifactDirectory);
  const releasePair = crypto.generateKeyPairSync("ed25519");
  const approvalPair = crypto.generateKeyPairSync("ed25519");
  const publicFile = (pair) => pair.publicKey.export({ type: "spki", format: "pem" });
  const releaseKey = path.join(dirs.config, "release-public.pem");
  const approvalKey = path.join(dirs.config, "approval-public.pem");
  await fs.writeFile(releaseKey, publicFile(releasePair), { mode: 0o644 });
  await fs.writeFile(approvalKey, publicFile(approvalPair), { mode: 0o644 });
  const now = Date.now();
  const payload = {
    schema: 2, revision: newRevision, sourceTreeSha256, verifiedAt: new Date(now).toISOString(),
    environment: { platform: process.platform, architecture: process.arch, nodeVersion: process.version,
      nodeMajor: Number(process.versions.node.split(".")[0]), packageLockSha256: "d".repeat(64) },
    tests: { command: "npm run test:full", result: "passed" },
    backupTests: { command: "npm run test:backup", result: "passed" },
    build: { command: "npm run build", result: "passed" },
    runtimeDependencies: { command: "npm ci --omit=dev", result: "passed" },
    artifact: { sha256: artifact.sha256, files: artifact.files },
  };
  const attestation = signReleaseAttestation(payload, releasePair.privateKey);
  const releaseDirectory = path.dirname(artifactDirectory);
  await fs.writeFile(path.join(releaseDirectory, "attestation.json"), `${JSON.stringify(attestation)}\n`, { mode: 0o444 });
  await setReadonly(artifactDirectory);
  await fs.chmod(releaseDirectory, 0o555);
  const requestId = crypto.randomUUID();
  const expiresAt = new Date(now + 60_000).toISOString();
  const binding = approvalBinding({ action: "deploy", requestId, revision: newRevision,
    productionRevision: oldRevision, artifactSha256: artifact.sha256, sourceTreeSha256,
    attestationSha256: crypto.createHash("sha256").update(JSON.stringify(attestation)).digest("hex"),
    nonce: crypto.randomBytes(32).toString("hex"), expiresAt });
  const approval = signOperatorApproval(binding, "oscar", Math.floor(now / 30_000), new Date(now).toISOString(), approvalPair.privateKey);
  const approvalFile = path.join(dirs.approval, "approval.json");
  await fs.writeFile(approvalFile, `${JSON.stringify(approval)}\n`, { mode: 0o600 });
  let deployUid = null;
  let deployGid = null;
  let verifyUid = null;
  let verifyGid = null;
  let prodUid = null;
  let prodGid = null;
  if (strictOwnership) {
    const userIds = async (name) => {
      const { stdout } = await execFileAsync("getent", ["passwd", name]);
      const fields = stdout.trim().split(":");
      return { uid: Number(fields[2]), gid: Number(fields[3]) };
    };
    ({ uid: deployUid, gid: deployGid } = await userIds("matrik-deploy"));
    ({ uid: verifyUid, gid: verifyGid } = await userIds("matrik-verify"));
    ({ uid: prodUid, gid: prodGid } = await userIds("matrik-prod"));
    await fs.chown(releaseDirectory, verifyUid, verifyGid);
    await fs.chown(path.join(releaseDirectory, "attestation.json"), verifyUid, verifyGid);
    const chownTree = async (directory) => {
      await fs.chown(directory, verifyUid, verifyGid);
      for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) await chownTree(file);
        else await fs.chown(file, verifyUid, verifyGid);
      }
    };
    await chownTree(artifactDirectory);
    await fs.chown(dirs.approval, deployUid, deployGid);
    await fs.chown(approvalFile, deployUid, deployGid);
    await fs.chown(dirs.data, prodUid, prodGid);
    const productionEnv = path.join(dirs.config, "prod.env");
    await fs.writeFile(productionEnv, "MATRIK_TEST_SECRET=not-for-dev\n", { mode: 0o640 });
    await fs.chown(productionEnv, 0, prodGid);
    const approvalPrivate = path.join(dirs.config, "approval-private.pem");
    const releasePrivate = path.join(dirs.config, "release-private.pem");
    await fs.writeFile(approvalPrivate, "private test key\n", { mode: 0o600 });
    await fs.writeFile(releasePrivate, "private test key\n", { mode: 0o600 });
    await fs.chown(approvalPrivate, deployUid, deployGid);
    await fs.chown(releasePrivate, verifyUid, verifyGid);
  }
  const paths = {
    passwdFile, configDirectory: dirs.config, approvalFile,
    releaseRoot: dirs.releaseRoot, consumedRoot: dirs.consumed, stagingRoot: dirs.staging,
    releasePublicKey: releaseKey, approvalPublicKey: approvalKey,
    applicationRoot: dirs.app, releasesDirectory: dirs.releases, currentLink,
    productionData: dirs.data, python: "/usr/bin/python3", safeExtractor: extractor,
    systemctl: "/test/systemctl", serviceName: "matrik.service", healthUrl,
  };

  let child = null;
  let restartCount = 0;
  const startService = async () => {
    const cwd = await fs.realpath(currentLink);
    let childError = "";
    child = spawn(process.execPath, ["server.js"], {
      cwd, env: { PATH: process.env.PATH, PORT: String(port) },
      ...(strictOwnership ? { uid: prodUid, gid: prodGid } : {}),
      stdio: ["ignore", "ignore", "pipe"],
    });
    child.stderr.on("data", (part) => { childError += part.toString("utf8"); });
    try { await waitHttp(`${healthUrl}/api/status`); }
    catch (error) { throw new Error(`${error.message}${childError ? ` · ${childError.trim()}` : ""}`); }
    return child.pid;
  };
  await startService();
  const oldPid = child.pid;
  const run = async (command, args) => {
    if (command === "/test/systemctl" && args[0] === "is-active") return "active";
    if (command === "/test/systemctl" && args[0] === "show") return `User=matrik-prod\nWorkingDirectory=${currentLink}`;
    if (command === "/test/systemctl" && args[0] === "restart") {
      restartCount += 1;
      if (child && child.exitCode === null) {
        child.kill("SIGTERM");
        await new Promise((resolve) => child.once("exit", resolve));
      }
      await startService();
      return "";
    }
    const result = await execFileAsync(command, args, { encoding: "utf8", env: { PATH: process.env.PATH, LANG: "C.UTF-8" } });
    return result.stdout.trim();
  };
  return {
    directory, dirs, currentLink, healthUrl, oldPid,
    installer: createDeploymentInstaller({ paths, run, healthAttempts: 3, testOnlyOwnershipOverride: !strictOwnership }),
    strictOwnership, deployUid,
    get pid() { return child?.pid; }, get restartCount() { return restartCount; },
    async stop() {
      if (child && child.exitCode === null) {
        child.kill("SIGTERM");
        await new Promise((resolve) => child.once("exit", resolve));
      }
      await setWritable(directory);
      await fs.rm(directory, { recursive: true, force: true });
    },
  };
}

test("installer performs real staging, atomic switch, process restart and HTTP health verification", async (t) => {
  const isolated = await fixture();
  try {
    const result = await isolated.installer.install();
    assert.equal(result.ok, true);
    assert.equal(result.revision, newRevision);
    assert.equal(result.previousRevision, oldRevision);
    assert.equal(await fs.realpath(isolated.currentLink), path.join(isolated.dirs.releases, newRevision));
    assert.equal(isolated.restartCount, 1);
    assert.notEqual(isolated.pid, isolated.oldPid);
    assert.equal(await (await fetch(`${isolated.healthUrl}/`)).text(), "NEW_RELEASE\n");
    assert.deepEqual(result.timings.map((item) => item.name), [
      "approval", "artifact-hash", "source-extract", "source-hash", "runtime-dependencies-extract", "service-restart", "health-check",
    ]);
    t.diagnostic(`verklig isolerad installation: ${result.timings.map((item) => `${item.name}=${item.elapsedMs}ms`).join("; ")}; total=${result.totalElapsedMs}ms`);
  } finally { await isolated.stop(); }
});

test("failed health check atomically restores and restarts the previous release", async () => {
  const isolated = await fixture({ failHealth: true });
  try {
    await assert.rejects(isolated.installer.install(), /Tidigare version återställd och hälsokontrollerad/);
    assert.equal(await fs.realpath(isolated.currentLink), path.join(isolated.dirs.releases, oldRevision));
    assert.equal(isolated.restartCount, 2);
    assert.notEqual(isolated.pid, isolated.oldPid);
    assert.equal(await (await fetch(`${isolated.healthUrl}/`)).text(), "OLD_RELEASE\n");
  } finally { await isolated.stop(); }
});

test("tampered approval or artifact is denied before any service restart", async () => {
  const badApproval = await fixture();
  try {
    const file = path.join(badApproval.dirs.approval, "approval.json");
    const value = JSON.parse(await fs.readFile(file, "utf8"));
    value.payload.productionRevision = "e".repeat(40);
    await fs.writeFile(file, JSON.stringify(value), { mode: 0o600 });
    await assert.rejects(badApproval.installer.install(), /signatur|annan revision/i);
    assert.equal(badApproval.restartCount, 0);
    assert.equal(await fs.realpath(badApproval.currentLink), path.join(badApproval.dirs.releases, oldRevision));
  } finally { await badApproval.stop(); }

  const badArtifact = await fixture();
  try {
    const index = path.join(badArtifact.dirs.releaseRoot, newRevision, "artifact/dist/index.html");
    await fs.chmod(index, 0o644);
    await fs.writeFile(index, "replaced after verification\n");
    await fs.chmod(index, 0o444);
    await assert.rejects(badArtifact.installer.install(), /hash|skrivskyddad|signatur/i);
    assert.equal(badArtifact.restartCount, 0);
    assert.equal(await fs.realpath(badArtifact.currentLink), path.join(badArtifact.dirs.releases, oldRevision));
  } finally { await badArtifact.stop(); }
});

test("safe release extractor rejects symlink entries", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-safe-extract-test-"));
  try {
    const source = path.join(directory, "source");
    const destination = path.join(directory, "destination");
    const outside = path.join(directory, "outside.txt");
    const archive = path.join(directory, "link.tar");
    await fs.mkdir(source);
    await fs.mkdir(destination);
    await fs.writeFile(outside, "keep");
    await fs.symlink(outside, path.join(source, "escape"));
    await execFileAsync("tar", ["-cf", archive, "-C", source, "escape"]);
    const error = await execFileAsync("/usr/bin/python3", [extractor, archive, destination]).catch((issue) => issue);
    assert.notEqual(error.code, 0);
    assert.match(error.stderr, /länk eller specialfil/);
    assert.equal(await fs.readFile(outside, "utf8"), "keep");
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("DEV cannot read secrets, alter approved files, write production code, or run the fixed installer", {
  skip: process.getuid?.() !== 0 || process.env.MATRIK_INSTALLER_UID_TEST !== "1",
}, async () => {
  const isolated = await fixture({ strictOwnership: true });
  const runAsDev = async (args) => execFileAsync("/usr/sbin/runuser", ["-u", "matrik-dev", "--", ...args], {
    encoding: "utf8", env: { PATH: process.env.PATH, LANG: "C.UTF-8" },
  });
  try {
    const dataSecret = path.join(isolated.dirs.data, "secret.txt");
    await fs.writeFile(dataSecret, "production secret\n", { mode: 0o600 });
    const prod = await execFileAsync("getent", ["passwd", "matrik-prod"]);
    const prodFields = prod.stdout.trim().split(":");
    await fs.chown(dataSecret, Number(prodFields[2]), Number(prodFields[3]));

    for (const privateFile of [
      path.join(isolated.dirs.config, "approval-private.pem"),
      path.join(isolated.dirs.config, "release-private.pem"),
      path.join(isolated.dirs.config, "prod.env"), dataSecret,
    ]) await assert.rejects(runAsDev(["/bin/cat", privateFile]));

    const attestation = path.join(isolated.dirs.releaseRoot, newRevision, "attestation.json");
    const artifactFile = path.join(isolated.dirs.releaseRoot, newRevision, "artifact/dist/index.html");
    const approvalFile = path.join(isolated.dirs.approval, "approval.json");
    const productionCode = path.join(isolated.dirs.releases, oldRevision, "server.js");
    for (const protectedFile of [attestation, artifactFile, approvalFile, productionCode])
      await assert.rejects(runAsDev(["/bin/sh", "-c", "printf 'change' > \"$1\"", "sh", protectedFile]));

    const direct = await runAsDev([process.execPath, path.join(root, "scripts/deployment-installer.js")]).catch((error) => error);
    assert.notEqual(direct.code, 0);
    assert.match(direct.stderr, /måste köras som root/);
    const injection = await runAsDev([process.execPath, path.join(root, "scripts/deployment-installer.js"), "--exec", "id"]).catch((error) => error);
    assert.notEqual(injection.code, 0);
    assert.match(injection.stderr, /tar inga argument/);

    const result = await isolated.installer.install();
    assert.equal(result.ok, true);
    assert.equal(await fs.realpath(isolated.currentLink), path.join(isolated.dirs.releases, newRevision));
    await assert.rejects(runAsDev(["/bin/sh", "-c", "printf 'change' > \"$1\"", "sh",
      path.join(isolated.dirs.releases, newRevision, "server.js")]));
  } finally { await isolated.stop(); }
});
