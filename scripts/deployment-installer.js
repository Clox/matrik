import crypto from "node:crypto";
import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { hashTree } from "./release-evidence.js";
import { verifyAuthorityApproval } from "./deployment-authority.js";
import { assertImmutableTree, verifyReleaseAttestation } from "./deployment-security.js";

const execFileAsync = promisify(execFile);
const gitSha = /^[a-f0-9]{40}$/;
const uuid = /^[a-f0-9-]{36}$/;
const approvalLimit = 64 * 1024;

function safeError(error) {
  const message = String(error?.message || "Den fasta installationskomponenten misslyckades.");
  return message.length > 300 ? `${message.slice(0, 297)}…` : message;
}

async function uidForUser(username, passwdFile = "/etc/passwd") {
  const lines = (await fs.readFile(passwdFile, "utf8")).split("\n");
  const entries = lines.map((line) => line.split(":" )).filter((entry) => entry[0] === username);
  if (entries.length !== 1 || !/^[1-9]\d*$/.test(entries[0][2] || ""))
    throw new Error(`Separat Linux-identitet saknas: ${username}.`);
  return Number(entries[0][2]);
}

async function noLinkDirectory(directory, { uid, modeMask = 0o022 } = {}) {
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || uid !== undefined && stat.uid !== uid || stat.mode & modeMask)
    throw new Error(`Skyddad katalog har osäker ägare eller rättigheter: ${directory}`);
  return stat;
}

async function readRegularFile(file, { uid, exactMode, immutable = false, maxBytes = 2 * 1024 * 1024 } = {}) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || uid !== undefined && stat.uid !== uid ||
      exactMode !== undefined && (stat.mode & 0o777) !== exactMode || stat.mode & 0o022 ||
      immutable && stat.mode & 0o222 || stat.size > maxBytes)
    throw new Error(`Säkerhetsfil har osäker ägare, rättigheter eller storlek: ${file}`);
  const handle = await fs.open(file, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW || 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.uid !== stat.uid || opened.size > maxBytes)
      throw new Error(`Säkerhetsfilen ändrades vid läsning: ${file}`);
    return await handle.readFile("utf8");
  } finally { await handle.close(); }
}

async function copyRegularTree(source, destination) {
  const copy = async (from, to) => {
    const stat = await fs.lstat(from);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()))
      throw new Error("Verifierad release innehåller länk eller specialfil.");
    if (stat.isDirectory()) {
      await fs.mkdir(to, { mode: 0o700 });
      for (const name of await fs.readdir(from)) await copy(path.join(from, name), path.join(to, name));
      return;
    }
    const input = await fs.open(from, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW || 0));
    try {
      const opened = await input.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev)
        throw new Error("Verifierad release ändrades under kopiering.");
      const output = await fs.open(to, "wx", 0o600);
      try {
        const buffer = Buffer.allocUnsafe(1024 * 1024);
        let position = 0;
        while (true) {
          const { bytesRead } = await input.read(buffer, 0, buffer.length, position);
          if (!bytesRead) break;
          await output.write(buffer, 0, bytesRead, position);
          position += bytesRead;
        }
        await output.sync();
      } finally { await output.close(); }
    } finally { await input.close(); }
  };
  await copy(source, destination);
}

function safeReleaseContents(directory) {
  const blockedNames = new Set([".local", "credentials"]);
  return fs.readdir(directory, { withFileTypes: true }).then(async (entries) => {
    for (const entry of entries) {
      if (blockedNames.has(entry.name) || entry.name === ".env" || /^\.env\.(?!example$)/.test(entry.name) ||
          /(?:token|secret|credential).*\.json$/i.test(entry.name) || /^client_secret/i.test(entry.name))
        throw new Error(`Releasepaketet innehåller en förbjuden privat fil: ${entry.name}`);
      if (entry.isDirectory()) await safeReleaseContents(path.join(directory, entry.name));
      else if (!entry.isFile()) throw new Error("Releasepaketet innehåller en osäker filtyp.");
    }
  });
}

function extractArchive(pythonPath, extractorPath, archivePath, destination, run) {
  return run(pythonPath, [extractorPath, archivePath, destination]);
}

export function createDeploymentInstaller({ paths = {}, fsApi = fs, now = () => Date.now(), run = null,
  healthFetch = globalThis.fetch, healthAttempts = 30, testOnlyOwnershipOverride = false } = {}) {
  const config = {
    passwdFile: "/etc/passwd",
    configDirectory: "/etc/matrik-deployer",
    approvalFile: "/run/matrik-deployer/approval/approval.json",
    releaseRoot: "/var/lib/matrik-deployer/releases",
    consumedRoot: "/var/lib/matrik-deployer/consumed",
    stagingRoot: "/var/lib/matrik-deployer/installer-staging",
    releasePublicKey: "/etc/matrik-deployer/release-public.pem",
    approvalPublicKey: "/etc/matrik-deployer/approval-public.pem",
    applicationRoot: "/srv/matrik",
    releasesDirectory: "/srv/matrik/releases",
    currentLink: "/srv/matrik/current",
    productionData: "/var/lib/matrik/.local",
    python: "/usr/bin/python3",
    safeExtractor: "/opt/matrik-deployer/safe_extract.py",
    systemctl: "/usr/bin/systemctl",
    serviceName: "matrik.service",
    healthUrl: "http://127.0.0.1:4173",
    ...paths,
  };
  const execute = run || (async (command, args, options = {}) => {
    try {
      const result = await execFileAsync(command, args, { encoding: "utf8", timeout: 120_000,
        env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" }, ...options });
      return result.stdout.trim();
    } catch (error) {
      const details = String(error.stderr || error.message || "").trim();
      throw new Error(details.slice(-500) || "Fast installationsåtgärd misslyckades.");
    }
  });

  async function secureKey(file) {
    const stat = await fsApi.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || !testOnlyOwnershipOverride && stat.uid !== 0 ||
        stat.mode & 0o022 || stat.size > 64 * 1024)
      throw new Error("Verifieringsnyckeln måste vara en rootägd, skrivskyddad vanlig fil.");
    return await fsApi.readFile(file, "utf8");
  }

  async function claimApproval(deployerUid) {
    const parent = path.dirname(config.approvalFile);
    await noLinkDirectory(parent, { uid: testOnlyOwnershipOverride ? undefined : deployerUid, modeMask: 0o077 });
    const stat = await fsApi.lstat(config.approvalFile);
    if (!stat.isFile() || stat.isSymbolicLink() || !testOnlyOwnershipOverride && stat.uid !== deployerUid ||
        (stat.mode & 0o777) !== 0o600 || stat.size > approvalLimit)
      throw new Error("Operatörsgodkännandet saknas eller har osäkra rättigheter.");
    const claimed = `${config.approvalFile}.claimed-${process.pid}-${crypto.randomUUID()}`;
    await fsApi.rename(config.approvalFile, claimed);
    try {
      const contents = await readRegularFile(claimed, {
        uid: testOnlyOwnershipOverride ? undefined : deployerUid, exactMode: 0o600, maxBytes: approvalLimit });
      return { file: claimed, record: JSON.parse(contents) };
    } catch (error) {
      await fsApi.unlink(claimed).catch(() => {});
      throw error;
    }
  }

  async function currentRelease() {
    const linkStat = await fsApi.lstat(config.currentLink);
    if (!linkStat.isSymbolicLink() || !testOnlyOwnershipOverride && linkStat.uid !== 0)
      throw new Error("Aktiv produktionsversion måste vara en rootägd versionspekare.");
    const target = await fsApi.readlink(config.currentLink);
    if (target !== path.join(config.releasesDirectory, path.basename(target)) || !gitSha.test(path.basename(target)))
      throw new Error("Aktiv produktionspekare ligger utanför den fasta versionskatalogen.");
    const real = await fsApi.realpath(config.currentLink);
    if (real !== path.join(config.releasesDirectory, path.basename(target)))
      throw new Error("Aktiv produktionspekare kan inte lösas till en fast release.");
    const markerFile = path.join(real, ".matrik-release.json");
    const marker = JSON.parse(await readRegularFile(markerFile, { uid: testOnlyOwnershipOverride ? undefined : 0, maxBytes: 16 * 1024 }));
    if (marker.revision !== path.basename(target) || !/^[a-f0-9]{64}$/.test(marker.artifactSha256 || ""))
      throw new Error("Aktiv releasemarkör är ogiltig.");
    return { directory: real, revision: marker.revision, marker };
  }

  async function atomicCurrent(revision) {
    const temporary = `${config.currentLink}.next-${crypto.randomUUID()}`;
    await fsApi.symlink(path.join(config.releasesDirectory, revision), temporary);
    await fsApi.rename(temporary, config.currentLink);
  }

  async function waitForHealth(revision) {
    let lastError = null;
    for (let attempt = 0; attempt < healthAttempts; attempt += 1) {
      try {
        const current = await fsApi.realpath(config.currentLink);
        if (current !== path.join(config.releasesDirectory, revision))
          throw new Error("Aktiv release ändrades under hälsokontrollen.");
        const [web, api] = await Promise.all([
          healthFetch(`${config.healthUrl}/`, { signal: AbortSignal.timeout(1500) }),
          healthFetch(`${config.healthUrl}/api/status`, { signal: AbortSignal.timeout(1500) }),
        ]);
        if (!web.ok || !api.ok) throw new Error(`Hälsokontroll svarade HTTP ${web.status}/${api.status}.`);
        const status = await api.json();
        if (!status?.configured) throw new Error("API eller databas är inte konfigurerad.");
        return;
      } catch (error) {
        lastError = error;
        if (attempt + 1 < healthAttempts) await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    throw lastError || new Error("Hälsokontrollen misslyckades.");
  }

  async function restartService() {
    await execute(config.systemctl, ["restart", config.serviceName]);
  }

  async function install() {
    if (!testOnlyOwnershipOverride && (typeof process.getuid !== "function" || process.getuid() !== 0))
      throw new Error("Installationskomponenten måste köras som root via den fasta systemvägen.");
    await noLinkDirectory(config.configDirectory, { uid: testOnlyOwnershipOverride ? undefined : 0 });
    await noLinkDirectory(config.applicationRoot, { uid: testOnlyOwnershipOverride ? undefined : 0 });
    await noLinkDirectory(config.releasesDirectory, { uid: testOnlyOwnershipOverride ? undefined : 0 });
    await noLinkDirectory(config.releaseRoot, {
      uid: testOnlyOwnershipOverride ? undefined : 0,
      modeMask: 0o022,
    });
    await noLinkDirectory(config.consumedRoot, { uid: testOnlyOwnershipOverride ? undefined : 0, modeMask: 0o077 });
    await noLinkDirectory(config.stagingRoot, { uid: testOnlyOwnershipOverride ? undefined : 0, modeMask: 0o077 });
    const deployerUid = await uidForUser("matrik-deploy", config.passwdFile);
    const verifierUid = await uidForUser("matrik-verify", config.passwdFile);
    if (!testOnlyOwnershipOverride && (deployerUid === verifierUid || deployerUid === 0 || verifierUid === 0))
      throw new Error("Verifierare och deployer måste vara separata, icke-root Linux-identiteter.");
    const lockDirectory = path.join(config.stagingRoot, ".lock");
    await fsApi.mkdir(lockDirectory, { mode: 0o700 }).catch((error) => {
      if (error.code === "EEXIST") throw new Error("En driftsättning pågår redan.");
      throw error;
    });
    let claimed = null;
    let scratch = null;
    let switched = false;
    let previous = null;
    let stagedRelease = null;
    let publishedRelease = null;
    const timings = [];
    const measure = async (name, work) => {
      const start = performance.now();
      const result = await work();
      timings.push({ name, elapsedMs: Math.round(performance.now() - start) });
      return result;
    };
    try {
      const claimedResult = await measure("approval", () => claimApproval(deployerUid));
      claimed = claimedResult.file;
      const approvalRecord = claimedResult.record;
      const preliminary = approvalRecord?.payload;
      const revision = preliminary?.revision;
      if (!gitSha.test(revision || "") || !uuid.test(preliminary?.requestId || ""))
        throw new Error("Engångsgodkännandet saknar ett giltigt release-id.");

      const releaseDirectory = path.join(config.releaseRoot, revision);
      const releaseStat = await fsApi.lstat(releaseDirectory);
      if (!releaseStat.isDirectory() || releaseStat.isSymbolicLink() ||
          !testOnlyOwnershipOverride && releaseStat.uid !== verifierUid || releaseStat.mode & 0o222)
        throw new Error("Verifierad release har osäker katalogtyp, ägare eller skrivbehörighet.");
      const attestationPath = path.join(releaseDirectory, "attestation.json");
      const attestationText = await readRegularFile(attestationPath, {
        uid: testOnlyOwnershipOverride ? undefined : verifierUid, immutable: true, maxBytes: 1024 * 1024 });
      const attestation = JSON.parse(attestationText);
      const releaseKey = crypto.createPublicKey(await secureKey(config.releasePublicKey));
      const approvalKey = crypto.createPublicKey(await secureKey(config.approvalPublicKey));
      const attestationHash = crypto.createHash("sha256").update(JSON.stringify(attestation)).digest("hex");
      const approval = verifyAuthorityApproval(approvalRecord, approvalKey,
        { action: "deploy", revision }, { now: now() });
      if (!approval.valid || approval.payload.expiresAt <= new Date(now()).toISOString())
        throw new Error(approval.reason || "Oscar-godkännandet har gått ut.");
      const signed = verifyReleaseAttestation(attestation, releaseKey, { revision, now: now() });
      if (!signed.valid) throw new Error(`Signerad verifieringsrelease avvisades: ${signed.reason}`);
      const payload = signed.payload;
      const currentNodeMajor = Number(process.versions.node.split(".")[0]);
      if (payload.environment.platform !== process.platform || payload.environment.architecture !== process.arch ||
          payload.environment.nodeMajor !== currentNodeMajor)
        throw new Error("Verifierat bygge eller runtimeberoenden är inkompatibla med produktionsmiljön.");
      if (approval.payload.artifactSha256 !== payload.artifact.sha256 ||
          approval.payload.sourceTreeSha256 !== payload.sourceTreeSha256 ||
          approval.payload.attestationSha256 !== attestationHash)
        throw new Error("Operatörsgodkännandet gäller en annan verifiering eller byggartefakt.");

      const current = await currentRelease();
      if (current.revision !== approval.payload.productionRevision)
        throw new Error("Aktiv produktionsrevision ändrades efter Oscars godkännande.");
      if (current.revision === revision) throw new Error("Den godkända revisionen körs redan.");
      await execute(config.systemctl, ["is-active", "--quiet", config.serviceName]);
      const serviceProperties = await execute(config.systemctl, ["show", config.serviceName,
        "-p", "User", "-p", "WorkingDirectory", "--no-pager"]);
      const service = Object.fromEntries(serviceProperties.split("\n").map((line) => line.split(/=(.*)/s).slice(0, 2)));
      if (service.User !== "matrik-prod" || service.WorkingDirectory !== config.currentLink)
        throw new Error("Produktionsenheten kör inte med fast tjänsteidentitet och versionspekare.");

      const artifactDirectory = path.join(releaseDirectory, "artifact");
      await assertImmutableTree(artifactDirectory, { uid: testOnlyOwnershipOverride ? -1 : 0,
        expectedOwnerUid: testOnlyOwnershipOverride ? null : verifierUid,
        allowCurrentOwner: testOnlyOwnershipOverride, ancestorLevels: testOnlyOwnershipOverride ? 0 : 1 });
      scratch = path.join(config.stagingRoot, `copy-${revision}-${approval.payload.requestId}`);
      await fsApi.mkdir(scratch, { mode: 0o700 });
      const copiedArtifact = path.join(scratch, "artifact");
      await copyRegularTree(artifactDirectory, copiedArtifact);
      const artifact = await measure("artifact-hash", () => hashTree(copiedArtifact));
      if (artifact.sha256 !== payload.artifact.sha256 || JSON.stringify(artifact.files) !== JSON.stringify(payload.artifact.files))
        throw new Error("Kopierad byggartefakt matchar inte verifierarens signatur.");
      const copiedAttestation = path.join(scratch, "attestation.json");
      await fsApi.writeFile(copiedAttestation, `${JSON.stringify(attestation)}\n`, { flag: "wx", mode: 0o600 });
      const consumedMarker = path.join(config.consumedRoot, `${approval.payload.requestId}.json`);
      await fsApi.writeFile(consumedMarker, JSON.stringify({ requestId: approval.payload.requestId,
        revision, consumedAt: new Date(now()).toISOString() }), { flag: "wx", mode: 0o600 });

      const releasePath = path.join(config.releasesDirectory, revision);
      const exists = await fsApi.lstat(releasePath).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
      if (exists) throw new Error("Målrevisionens installationskatalog finns redan.");
      const stage = path.join(config.releasesDirectory, `.${revision}.${approval.payload.requestId}.stage`);
      stagedRelease = stage;
      await fsApi.mkdir(stage, { mode: 0o700 });
      await measure("source-extract", () => extractArchive(config.python, config.safeExtractor,
        path.join(copiedArtifact, "source.tar"), stage, execute));
      const sourceTree = await measure("source-hash", () => hashTree(stage));
      if (sourceTree.sha256 !== payload.sourceTreeSha256)
        throw new Error("Källsnapshotens hash matchar inte verifierarens signatur.");
      await safeReleaseContents(stage);

      const runtimeStage = path.join(scratch, "runtime");
      await fsApi.mkdir(runtimeStage, { mode: 0o700 });
      await measure("runtime-dependencies-extract", () => extractArchive(config.python, config.safeExtractor,
        path.join(copiedArtifact, "runtime-modules.tar.gz"), runtimeStage, execute));
      const runtimeModules = path.join(runtimeStage, "node_modules");
      const runtimeStat = await fsApi.lstat(runtimeModules).catch(() => null);
      if (!runtimeStat?.isDirectory() || runtimeStat.isSymbolicLink())
        throw new Error("Verifierade runtimeberoenden saknas i releasepaketet.");
      await fsApi.rename(runtimeModules, path.join(stage, "node_modules"));

      const dist = path.join(copiedArtifact, "dist");
      const distStat = await fsApi.lstat(dist);
      if (!distStat.isDirectory() || distStat.isSymbolicLink()) throw new Error("Verifierat webbbygge saknas.");
      await fsApi.cp(dist, path.join(stage, "dist"), { recursive: true, errorOnExist: true, force: false });
      const dataStat = await fsApi.lstat(config.productionData);
      const productionUid = await uidForUser("matrik-prod", config.passwdFile);
      if (!dataStat.isDirectory() || dataStat.isSymbolicLink() ||
          !testOnlyOwnershipOverride && dataStat.uid !== productionUid || dataStat.mode & 0o077)
        throw new Error("Privat produktionsdatakatalog saknas eller har osäkra ägare/rättigheter.");
      await fsApi.symlink(config.productionData, path.join(stage, ".local"));
      await fsApi.writeFile(path.join(stage, ".matrik-release.json"), `${JSON.stringify({ revision,
        productionRevision: current.revision, artifactSha256: payload.artifact.sha256,
        sourceTreeSha256: payload.sourceTreeSha256, installedAt: new Date(now()).toISOString() }, null, 2)}\n`,
      { flag: "wx", mode: 0o444 });
      const makeReadOnly = async (directory) => {
        for (const entry of await fsApi.readdir(directory, { withFileTypes: true })) {
          const file = path.join(directory, entry.name);
          if (entry.isDirectory()) await makeReadOnly(file);
          else if (entry.isFile()) await fsApi.chmod(file, 0o444);
          else if (!entry.isSymbolicLink()) throw new Error("Installerad release innehåller en specialfil.");
        }
        await fsApi.chmod(directory, 0o555);
      };
      await makeReadOnly(stage);
      await fsApi.rename(stage, releasePath);
      stagedRelease = null;
      publishedRelease = releasePath;
      previous = current;
      await atomicCurrent(revision);
      switched = true;
      await measure("service-restart", restartService);
      await measure("health-check", () => waitForHealth(revision));
      const result = { ok: true, revision, previousRevision: current.revision,
        artifactSha256: payload.artifact.sha256, sourceTreeSha256: payload.sourceTreeSha256,
        timings, totalElapsedMs: timings.reduce((sum, item) => sum + item.elapsedMs, 0) };
      await fsApi.writeFile(path.join(config.consumedRoot, `${approval.payload.requestId}.result.json`),
        `${JSON.stringify(result, null, 2)}\n`, { flag: "wx", mode: 0o600 });
      return result;
    } catch (error) {
      let recovered = false;
      if (switched && previous) {
        try {
          await atomicCurrent(previous.revision);
          await restartService();
          await waitForHealth(previous.revision);
          recovered = true;
        } catch { recovered = false; }
      }
      const message = safeError(error);
      throw new Error(recovered ? `${message} Tidigare version återställd och hälsokontrollerad.` : message);
    } finally {
      if (claimed) await fsApi.unlink(claimed).catch(() => {});
      if (scratch) await fsApi.rm(scratch, { recursive: true, force: true }).catch(() => {});
      if (stagedRelease) await fsApi.rm(stagedRelease, { recursive: true, force: true }).catch(() => {});
      if (publishedRelease && !switched) await fsApi.rm(publishedRelease, { recursive: true, force: true }).catch(() => {});
      await fsApi.rmdir(lockDirectory).catch(() => {});
    }
  }

  return { install };
}

async function main() {
  if (process.argv.length !== 2) throw new Error("Den fasta installationskomponenten tar inga argument.");
  const result = await createDeploymentInstaller().install();
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => { console.error(safeError(error)); process.exitCode = 1; });
