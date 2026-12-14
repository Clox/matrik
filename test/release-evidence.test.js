import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { artifactCompatibility, hashTree, releaseEvidenceDirectory, verifyReleaseEvidence } from "../scripts/release-evidence.js";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function repository() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-evidence-test-"));
  git(root, "init", "-q");
  git(root, "config", "user.name", "Matrik test");
  git(root, "config", "user.email", "matrik-test@example.invalid");
  await fs.writeFile(path.join(root, ".gitignore"), ".local/\n");
  await fs.writeFile(path.join(root, "source.txt"), "release\n");
  git(root, "add", ".gitignore", "source.txt");
  git(root, "commit", "-qm", "release");
  const revision = git(root, "rev-parse", "HEAD");
  git(root, "update-ref", "refs/remotes/origin/main", revision);
  return { root, revision };
}

async function makeEvidence(root, revision, verifiedAt = new Date().toISOString()) {
  const directory = releaseEvidenceDirectory(root, revision);
  const artifactDirectory = path.join(directory, "artifact");
  await fs.mkdir(path.join(artifactDirectory, "dist"), { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(artifactDirectory, "dist", "index.html"), "<h1>Matrik</h1>");
  execFileSync("git", ["archive", "--format=tar", `--output=${path.join(artifactDirectory, "source.tar")}`, revision], { cwd: root });
  const sourceCheck = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-evidence-source-"));
  execFileSync("tar", ["-xf", path.join(artifactDirectory, "source.tar"), "-C", sourceCheck]);
  const sourceTreeSha256 = (await hashTree(sourceCheck)).sha256;
  await fs.rm(sourceCheck, { recursive: true, force: true });
  await fs.writeFile(path.join(artifactDirectory, "runtime-modules.tar.gz"), "runtime archive");
  const artifact = await hashTree(artifactDirectory);
  await fs.writeFile(path.join(directory, "verification.json"), JSON.stringify({
    schema: 2,
    revision,
    verifiedAt,
    sourceTreeSha256,
    environment: { platform: "linux", architecture: "x64", nodeMajor: 22, nodeVersion: "v22.1.0", npmVersion: "10.0.0", packageLockSha256: "lock", viteVersion: "6.0.0", environment: "development" },
    tests: { command: "npm run test:full", result: "passed", elapsedMs: 2000 },
    backupTests: { command: "npm run test:backup", result: "passed", elapsedMs: 300 },
    build: { command: "npm run build", result: "passed", elapsedMs: 1000 },
    runtimeDependencies: { command: "npm ci --omit=dev", result: "passed", elapsedMs: 4000 },
    artifact,
  }), { mode: 0o600 });
  return { directory, artifactDirectory, artifact };
}

test("release evidence binds full test, production build and artifact checksums to exact clean HEAD", async () => {
  const repo = await repository();
  try {
    await makeEvidence(repo.root, repo.revision);
    const result = await verifyReleaseEvidence(repo.root, repo.revision, { requirePushed: true });
    assert.equal(result.valid, true, result.reason);
    assert.equal(result.revision, repo.revision);
    assert.equal(result.tests.command, "npm run test:full");
    assert.equal(result.backupTests.command, "npm run test:backup");
    assert.equal(result.build.command, "npm run build");
    assert.equal(result.runtimeDependencies.command, "npm ci --omit=dev");
    assert.equal(result.artifactDirectory.endsWith("/artifact"), true);
  } finally { await fs.rm(repo.root, { recursive: true, force: true }); }
});

test("expired, changed, dirty, or unpushed evidence is rejected", async () => {
  const repo = await repository();
  try {
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    await makeEvidence(repo.root, repo.revision, old);
    assert.match((await verifyReleaseEvidence(repo.root, repo.revision)).reason, /gått ut/);
    await fs.rm(releaseEvidenceDirectory(repo.root, repo.revision), { recursive: true, force: true });
    const evidence = await makeEvidence(repo.root, repo.revision);
    await fs.appendFile(path.join(evidence.artifactDirectory, "index.html"), "changed");
    assert.match((await verifyReleaseEvidence(repo.root, repo.revision)).reason, /kontrollsumma/);
    await fs.rm(releaseEvidenceDirectory(repo.root, repo.revision), { recursive: true, force: true });
    await makeEvidence(repo.root, repo.revision);
    await fs.writeFile(path.join(repo.root, "source.txt"), "dirty\n");
    assert.match((await verifyReleaseEvidence(repo.root, repo.revision)).reason, /ocommittade/);
    git(repo.root, "checkout", "--", "source.txt");
    git(repo.root, "update-ref", "-d", "refs/remotes/origin/main");
    assert.match((await verifyReleaseEvidence(repo.root, repo.revision, { requirePushed: true })).reason, /origin/);
  } finally { await fs.rm(repo.root, { recursive: true, force: true }); }
});

test("historical release evidence is accepted only for a clean ancestor revision", async () => {
  const repo = await repository();
  try {
    const historicalRevision = repo.revision;
    await makeEvidence(repo.root, historicalRevision);
    await fs.appendFile(path.join(repo.root, "source.txt"), "later commit\n");
    git(repo.root, "add", "source.txt");
    git(repo.root, "commit", "-qm", "later release");
    assert.match((await verifyReleaseEvidence(repo.root, historicalRevision, { requirePushed: true })).reason, /HEAD/);
    const accepted = await verifyReleaseEvidence(repo.root, historicalRevision,
      { requirePushed: true, allowHistorical: true });
    assert.equal(accepted.valid, true, accepted.reason);

    git(repo.root, "checkout", "--orphan", "unrelated");
    git(repo.root, "rm", "-rf", ".");
    await fs.writeFile(path.join(repo.root, "other.txt"), "unrelated\n");
    git(repo.root, "add", "other.txt");
    git(repo.root, "commit", "-qm", "unrelated history");
    assert.match((await verifyReleaseEvidence(repo.root, historicalRevision,
      { requirePushed: true, allowHistorical: true })).reason, /HEAD/);
  } finally { await fs.rm(repo.root, { recursive: true, force: true }); }
});

test("artifact hashing rejects symbolic links and target compatibility checks platform, architecture and Node", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-hash-test-"));
  try {
    await fs.writeFile(path.join(root, "outside"), "x");
    await fs.symlink(path.join(root, "outside"), path.join(root, "link"));
    await assert.rejects(hashTree(root), /symbolisk länk/);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
  assert.equal(artifactCompatibility({ environment: { platform: "linux", architecture: "x64", nodeMajor: 22 } },
    { platform: "linux", architecture: "x64", nodeMajor: 22 }).compatible, true);
  assert.equal(artifactCompatibility({ environment: { platform: "linux", architecture: "x64", nodeMajor: 22 } },
    { platform: "linux", architecture: "arm64", nodeMajor: 20 }).compatible, false);
});
