import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const RELEASE_EVIDENCE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

export function releaseEvidenceDirectory(root, revision) {
  return path.join(root, ".local", "verified-releases", revision);
}

export async function hashTree(root) {
  const files = [];
  async function visit(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const file = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Byggartefakten innehåller en symbolisk länk.");
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile()) {
        const digest = crypto.createHash("sha256");
        const content = await fs.readFile(file);
        digest.update(content);
        files.push({ path: path.relative(root, file).split(path.sep).join("/"),
          bytes: content.length, sha256: digest.digest("hex") });
      } else throw new Error("Byggartefakten innehåller en filtyp som inte stöds.");
    }
  }
  await visit(root);
  const canonical = JSON.stringify(files);
  return { files, sha256: crypto.createHash("sha256").update(canonical).digest("hex") };
}

export function currentEnvironment(root) {
  const lock = fs.readFile(path.join(root, "package-lock.json"));
  return lock.then((contents) => {
    const packageLock = JSON.parse(contents.toString("utf8"));
    const viteVersion = packageLock.packages?.["node_modules/vite"]?.version || null;
    return {
      platform: process.platform,
      architecture: process.arch,
      nodeVersion: process.version,
      nodeMajor: Number(process.versions.node.split(".")[0]),
      npmVersion: run("npm", ["--version"], root),
      packageLockSha256: crypto.createHash("sha256").update(contents).digest("hex"),
      viteVersion,
      environment: process.env.MATRIK_ENVIRONMENT || "local",
    };
  });
}

export function artifactCompatibility(evidence, target) {
  const built = evidence?.environment;
  const reasons = [];
  if (!built || !target) reasons.push("Byggmiljön eller målmiljön saknas.");
  else {
    if (built.platform !== target.platform) reasons.push("Operativsystemet skiljer sig från byggmiljön.");
    if (built.architecture !== target.architecture) reasons.push("Processorarkitekturen skiljer sig från byggmiljön.");
    if (built.nodeMajor !== target.nodeMajor) reasons.push("Node.js huvudversion skiljer sig från målmiljön.");
  }
  return { compatible: reasons.length === 0, reasons };
}

export async function verifyReleaseEvidence(root, revision, options = {}) {
  const now = options.now ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? RELEASE_EVIDENCE_MAX_AGE_MS;
  const invalid = (reason) => ({ valid: false, reason, revision });
  if (!/^[a-f0-9]{40}$/.test(revision || "")) return invalid("Revisionen måste vara en fullständig Git-SHA.");
  try {
    const head = run("git", ["rev-parse", "HEAD"], root);
    if (head !== revision) {
      let isAncestor = false;
      if (options.allowHistorical) {
        try { isAncestor = run("git", ["merge-base", revision, head], root) === revision; }
        catch { /* An unrelated history cannot supply historical release evidence. */ }
      }
      if (!isAncestor)
        return invalid("Arbetskopians HEAD har ändrats efter verifieringen.");
    }
    if (run("git", ["status", "--porcelain=v1", "--untracked-files=normal"], root))
      return invalid("Arbetskopian har ocommittade ändringar.");
    if (options.requirePushed) {
      const refs = run("git", ["for-each-ref", "--contains", revision, "--format=%(refname)", "refs/remotes/origin"], root);
      if (!refs) return invalid("Revisionen finns inte på origin.");
    }

    const directory = releaseEvidenceDirectory(root, revision);
    const directoryStat = await fs.lstat(directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.mode & 0o077)
      return invalid("Verifieringskatalogen är inte privat eller har fel filtyp.");
    const evidencePath = path.join(directory, "verification.json");
    const evidenceStat = await fs.lstat(evidencePath);
    if (!evidenceStat.isFile() || evidenceStat.isSymbolicLink() || evidenceStat.mode & 0o077)
      return invalid("Verifieringsunderlaget är inte en privat vanlig fil.");
    const evidence = JSON.parse(await fs.readFile(evidencePath, "utf8"));
    if (evidence.schema !== 2 || evidence.revision !== revision)
      return invalid("Verifieringsunderlaget gäller inte denna exakta revision.");
    if (evidence.tests?.command !== "npm run test:full" || evidence.tests?.result !== "passed" ||
        evidence.backupTests?.command !== "npm run test:backup" || evidence.backupTests?.result !== "passed" ||
        evidence.build?.command !== "npm run build" || evidence.build?.result !== "passed" ||
        evidence.runtimeDependencies?.command !== "npm ci --omit=dev" || evidence.runtimeDependencies?.result !== "passed")
      return invalid("Fullständig testsvit, backupverktygstester, produktionsbygge eller runtimeberoenden saknas i verifieringsunderlaget.");
    if (!/^[a-f0-9]{64}$/.test(evidence.sourceTreeSha256 || ""))
      return invalid("Källträdets fullständiga SHA-256 saknas i verifieringsunderlaget.");
    const verifiedAt = Date.parse(evidence.verifiedAt);
    if (!Number.isFinite(verifiedAt) || verifiedAt > now || now - verifiedAt > maxAgeMs)
      return invalid("Verifieringsunderlaget har gått ut.");
    const artifact = path.join(directory, "artifact");
    const artifactStat = await fs.lstat(artifact);
    if (!artifactStat.isDirectory() || artifactStat.isSymbolicLink())
      return invalid("Byggartefakten är inte en vanlig katalog.");
    const digest = await hashTree(artifact);
    if (JSON.stringify(digest.files) !== JSON.stringify(evidence.artifact?.files) ||
        digest.sha256 !== evidence.artifact?.sha256)
      return invalid("Byggartefaktens kontrollsumma stämmer inte.");
    const requiredFiles = new Set(digest.files.map((file) => file.path));
    if (!requiredFiles.has("source.tar") || !requiredFiles.has("runtime-modules.tar.gz") ||
        !digest.files.some((file) => file.path.startsWith("dist/")))
      return invalid("Releasepaketet saknar källsnapshot, runtimeberoenden eller webbbygge.");
    const sourceArchive = path.join(artifact, "source.tar");
    const expectedSource = execFileSync("git", ["archive", "--format=tar", revision], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 128 * 1024 * 1024,
    });
    const packagedSource = await fs.readFile(sourceArchive);
    if (!packagedSource.equals(expectedSource))
      return invalid("Källsnapshotens innehåll matchar inte den exakta Git-revisionen.");
    const sourceCheck = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-verified-source-"));
    try {
      execFileSync("tar", ["-xf", sourceArchive, "-C", sourceCheck], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
      const sourceTree = await hashTree(sourceCheck);
      if (sourceTree.sha256 !== evidence.sourceTreeSha256)
        return invalid("Källträdets hash stämmer inte med verifieringsunderlaget.");
    } finally {
      await fs.rm(sourceCheck, { recursive: true, force: true });
    }
    return { valid: true, reason: null, revision, verifiedAt: evidence.verifiedAt,
      sourceTreeSha256: evidence.sourceTreeSha256,
      tests: evidence.tests, backupTests: evidence.backupTests, build: evidence.build,
      runtimeDependencies: evidence.runtimeDependencies, environment: evidence.environment,
      artifact: evidence.artifact, artifactDirectory: artifact, evidence };
  } catch (error) {
    if (error.code === "ENOENT") return invalid("Automatiskt verifieringsunderlag saknas.");
    return invalid("Verifieringsunderlaget eller byggartefakten kunde inte verifieras.");
  }
}
