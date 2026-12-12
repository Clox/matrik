import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { currentEnvironment, hashTree, releaseEvidenceDirectory, verifyReleaseEvidence } from "./release-evidence.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const targetIndex = args.indexOf("--target");
const target = targetIndex >= 0 ? args[targetIndex + 1] : null;
if (!target || !/^[a-f0-9]{40}$/.test(target))
  throw new Error("Använd npm run release:verify -- --target FULLSTÄNDIG_GIT_SHA.");

async function run(command, commandArgs) {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { cwd: root, env: process.env, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      const result = { command: [command, ...commandArgs].join(" "),
        result: code === 0 ? "passed" : "failed", startedAt,
        elapsedMs: Math.round(performance.now() - start) };
      if (code === 0) resolve(result);
      else reject(Object.assign(new Error(`${result.command} misslyckades (${signal || code}).`), { result }));
    });
  });
}

const git = (gitArgs) => execFileSync("git", gitArgs, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
if (git(["rev-parse", "HEAD"]) !== target) throw new Error("Målrevisionen måste vara arbetskopians exakta HEAD.");
if (git(["status", "--porcelain=v1", "--untracked-files=normal"])) throw new Error("Verifiering kräver en ren, committad arbetskopia.");

const existing = await verifyReleaseEvidence(root, target);
if (existing.valid) {
  console.log(JSON.stringify({ ok: true, reused: true, revision: target, verifiedAt: existing.verifiedAt,
    artifactSha256: existing.artifact.sha256 }));
  process.exit(0);
}

const times = { tests: null, backupTests: null, build: null };
const temp = path.join(root, ".local", "verified-releases", `.tmp-${target}-${crypto.randomUUID()}`);
const destination = releaseEvidenceDirectory(root, target);
const localPath = path.join(root, ".local");
const existingLocal = await fs.lstat(localPath).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
if (existingLocal && (!existingLocal.isDirectory() || existingLocal.isSymbolicLink())) throw new Error(".local måste vara en vanlig katalog.");
if (!existingLocal) await fs.mkdir(localPath, { mode: 0o700 });
await fs.mkdir(path.dirname(temp), { recursive: true, mode: 0o700 });
const releasesDirectory = await fs.lstat(path.dirname(temp));
if (!releasesDirectory.isDirectory() || releasesDirectory.isSymbolicLink() || releasesDirectory.mode & 0o077)
  throw new Error("Verifieringskatalogen måste vara privat och vanlig.");
await fs.mkdir(temp, { mode: 0o700 });
try {
  times.tests = await run("npm", ["run", "test:full"]);
  times.backupTests = await run("npm", ["run", "test:backup"]);
  times.build = await run("npm", ["run", "build"]);

  const environment = await currentEnvironment(root);
  const artifactDirectory = path.join(temp, "artifact");
  await fs.cp(path.join(root, "dist"), artifactDirectory, { recursive: true, errorOnExist: true, force: false });
  const artifact = await hashTree(artifactDirectory);
  const evidence = {
    schema: 1,
    revision: target,
    generatedBy: "scripts/verify-release.js",
    verifiedAt: new Date().toISOString(),
    environment,
    tests: { command: "npm run test:full", result: "passed", startedAt: times.tests.startedAt,
      elapsedMs: times.tests.elapsedMs },
    backupTests: { command: "npm run test:backup", result: "passed", startedAt: times.backupTests.startedAt,
      elapsedMs: times.backupTests.elapsedMs },
    build: { command: "npm run build", result: "passed", startedAt: times.build.startedAt,
      elapsedMs: times.build.elapsedMs },
    artifact: { directory: "artifact", files: artifact.files, sha256: artifact.sha256 },
    totalElapsedMs: times.tests.elapsedMs + times.backupTests.elapsedMs + times.build.elapsedMs,
  };
  await fs.writeFile(path.join(temp, "verification.json"), `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 });
  const makeReadOnly = async (directory) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await makeReadOnly(file);
      else if (entry.isFile()) await fs.chmod(file, 0o400);
      else throw new Error("Byggartefakten innehåller en filtyp som inte stöds.");
    }
    await fs.chmod(directory, 0o500);
  };
  await makeReadOnly(artifactDirectory);
  const previous = path.join(path.dirname(destination), `.previous-${target}-${crypto.randomUUID()}`);
  const existingDirectory = await fs.lstat(destination).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
  if (existingDirectory) {
    if (!existingDirectory.isDirectory() || existingDirectory.isSymbolicLink()) throw new Error("Befintligt verifieringsunderlag har en osäker katalogtyp.");
    await fs.rename(destination, previous);
  }
  try {
    await fs.rename(temp, destination);
    const checked = await verifyReleaseEvidence(root, target);
    if (!checked.valid) throw new Error(`Nyskapat verifieringsunderlag kunde inte läsas tillbaka: ${checked.reason}`);
    if (existingDirectory) await fs.rm(previous, { recursive: true, force: true });
  } catch (error) {
    await fs.rm(destination, { recursive: true, force: true }).catch(() => {});
    if (existingDirectory) await fs.rename(previous, destination).catch(() => {});
    throw error;
  }
  console.log(JSON.stringify({ ok: true, reused: false, revision: target, verifiedAt: evidence.verifiedAt,
    testsMs: evidence.tests.elapsedMs, backupTestsMs: evidence.backupTests.elapsedMs, buildMs: evidence.build.elapsedMs,
    totalMs: evidence.totalElapsedMs, artifactSha256: evidence.artifact.sha256 }));
} catch (error) {
  await fs.rm(temp, { recursive: true, force: true }).catch(() => {});
  throw error;
}
