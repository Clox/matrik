import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { deploymentJobsDirectory, listDeploymentJobs, readDeploymentJob, validDeploymentJobId, writeDeploymentJob } from "./deployment-jobs.js";

const execFileAsync = promisify(execFile);
const shaPattern = /^[a-f0-9]{40}$/;
const activeStatuses = new Set(["queued", "running"]);

function isDeploymentProcess(pid, id) {
  try {
    process.kill(pid, 0);
    const command = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
    const scriptIndex = command.findIndex((part) => part.endsWith("/scripts/production-action.js"));
    return scriptIndex >= 0 && command[scriptIndex + 1] === "deploy" &&
      command.some((part, index) => part === "--job-id" && command[index + 1] === id);
  } catch { return false; }
}

function safeJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    status: job.status,
    target: job.target,
    productionRevisionAtRequest: job.productionRevisionAtRequest,
    requestedAt: job.requestedAt,
    startedAt: job.startedAt || null,
    updatedAt: job.updatedAt || null,
    completedAt: job.completedAt || null,
    currentStep: job.currentStep || null,
    elapsedMs: Number.isFinite(job.elapsedMs) ? job.elapsedMs : null,
    steps: Array.isArray(job.steps) ? job.steps.slice(-40) : [],
    result: job.result || null,
    error: job.error || null,
  };
}

function runnerEnvironment(extra = {}) {
  const env = {};
  for (const key of ["PATH", "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "DBUS_SESSION_BUS_ADDRESS",
    "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "TMPDIR"])
    if (process.env[key]) env[key] = process.env[key];
  return { ...env, ...extra };
}

function statusCode(error, fallback = 500) {
  return Number.isInteger(error?.status) ? error.status : fallback;
}

export async function readDeploymentAuthorization(devHome) {
  if (!devHome) return { enabled: false, operators: new Set() };
  const file = path.join(path.resolve(devHome), "deployment-authorization.json");
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.mode & 0o077 ||
        (typeof process.getuid === "function" && stat.uid !== process.getuid()))
      return { enabled: false, operators: new Set(), reason: "Filen för driftbehörighet måste vara privat och ägas av driftanvändaren." };
    const value = JSON.parse(await fs.readFile(file, "utf8"));
    if (value.enabled !== true || !Array.isArray(value.operatorAccountIds))
      return { enabled: false, operators: new Set() };
    const operators = value.operatorAccountIds.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 128);
    return { enabled: operators.length > 0, operators: new Set(operators) };
  } catch (error) {
    if (error.code === "ENOENT") return { enabled: false, operators: new Set() };
    return { enabled: false, operators: new Set(), reason: "Filen för driftbehörighet kunde inte läsas." };
  }
}

export function deploymentAccess(accountId, authorization) {
  if (!authorization?.enabled) return { allowed: false, reason: authorization?.reason || "Separat driftbehörighet är inte konfigurerad." };
  if (!authorization.operators.has(String(accountId))) return { allowed: false, reason: "Kontot saknar separat driftbehörighet." };
  return { allowed: true, reason: null };
}

export function createDeploymentRunnerCore({ root, devHome = process.env.MATRIK_DEV_HOME,
  runStatus = null, spawnProcess = spawn, now = () => new Date(),
  listJobs = listDeploymentJobs, readJob = readDeploymentJob, writeJob = writeDeploymentJob,
  jobsDirectory = deploymentJobsDirectory, isProcessAlive = (pid, id) => isDeploymentProcess(pid, id) }) {
  const script = path.join(root, "scripts", "production-action.js");

  async function gitHead() {
    const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: root, env: runnerEnvironment() });
    const revision = stdout.trim();
    if (!shaPattern.test(revision)) throw new Error("Utvecklingsrevisionen kunde inte verifieras.");
    return revision;
  }

  async function readiness() {
    const target = await gitHead();
    if (runStatus) return runStatus(target);
    const { stdout } = await execFileAsync(process.execPath, [script, "status", "--target", target], {
      cwd: root,
      env: runnerEnvironment({ MATRIK_DEPLOYMENT_STATUS_ONLY: "1", DOTENV_CONFIG_PATH: "/dev/null" }),
      maxBuffer: 2 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  }

  async function currentJob() {
    const jobs = await listJobs(10);
    const running = jobs.find((job) => activeStatuses.has(job.status));
    if (running?.status === "running" && Number.isInteger(running.pid) && running.pid > 0 && !isProcessAlive(running.pid, running.id)) {
      const failed = { ...running, status: "failed", currentStep: "Avbröts", error: "Driftsättningsprocessen avslutades utan slutresultat.",
        updatedAt: now().toISOString(), completedAt: now().toISOString() };
      await writeJob(failed);
      return safeJob(failed);
    }
    if (running?.status === "queued" && Date.now() - Date.parse(running.requestedAt) > 60_000) {
      const failed = { ...running, status: "failed", currentStep: "Avbröts", error: "Driftsättningsprocessen startade inte.",
        updatedAt: now().toISOString(), completedAt: now().toISOString() };
      await writeJob(failed);
      return safeJob(failed);
    }
    return safeJob(running || jobs[0] || null);
  }

  async function productionLocked() {
    const lock = path.join(os.homedir(), ".local", "share", "matrik-production-deploy.lock");
    const value = await fs.lstat(lock).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
    return Boolean(value);
  }

  async function withDispatchLock(work) {
    const directory = jobsDirectory();
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const directoryStat = await fs.lstat(directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.mode & 0o077 ||
        (typeof process.getuid === "function" && directoryStat.uid !== process.getuid()))
      throw new Error("Driftsättningskatalogen måste vara privat och vanlig.");
    const lock = path.join(directory, "dispatch.lock");
    const acquire = async () => fs.mkdir(lock, { mode: 0o700 });
    try { await acquire(); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      const lockStat = await fs.lstat(lock);
      if (!lockStat.isDirectory() || lockStat.isSymbolicLink())
        throw new Error("Driftsättningslåset har en osäker filtyp.");
      const ownerPath = path.join(lock, "owner.json");
      const owner = await fs.readFile(ownerPath, "utf8").then(JSON.parse).catch(() => null);
      let ownerAlive = true;
      if (Number.isInteger(owner?.pid) && owner.pid > 0) {
        try { process.kill(owner.pid, 0); } catch (issue) { ownerAlive = issue.code !== "ESRCH"; }
      } else ownerAlive = Date.now() - lockStat.mtimeMs < 60_000;
      if (ownerAlive) throw Object.assign(new Error("En driftsättningsbegäran behandlas redan."), { status: 409 });
      await fs.rm(lock, { recursive: true, force: true });
      await acquire();
    }
    try {
      await fs.writeFile(path.join(lock, "owner.json"), `${JSON.stringify({ pid: process.pid, startedAt: now().toISOString() })}\n`, { mode: 0o600 });
      return await work();
    }
    finally { await fs.rm(lock, { recursive: true, force: true }); }
  }

  async function status(accountId) {
    const auth = await readDeploymentAuthorization(devHome);
    const access = deploymentAccess(accountId, auth);
    const [release, job, lockHeld] = await Promise.all([readiness(), currentJob(), productionLocked()]);
    const blockers = [...(release.blockers || [])];
    if (!access.allowed) blockers.push(access.reason);
    if (activeStatuses.has(job?.status)) blockers.push("En annan driftsättning pågår.");
    if (lockHeld) blockers.push("Ett terminalbaserat produktionsjobb håller driftsättningslåset.");
    return {
      target: release.target,
      production: release.production,
      verification: release.verification,
      risk: release.risk,
      migrations: release.migrations,
      backup: release.backup,
      compatibility: release.compatibility,
      verificationReady: release.ready,
      authorization: { configured: auth.enabled, authorized: access.allowed, reason: access.reason },
      blockers: [...new Set(blockers)],
      canDeploy: release.ready && access.allowed && !activeStatuses.has(job?.status) && !lockHeld,
      job,
    };
  }

  async function job(accountId, id) {
    const authorization = await readDeploymentAuthorization(devHome);
    const value = await readJob(id).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
    if (!value) return null;
    if (String(value.requestedBy) !== String(accountId) && !authorization.operators.has(String(accountId)))
      throw Object.assign(new Error("Driftsättningsjobbet är inte tillgängligt för kontot."), { status: 404 });
    return safeJob(value);
  }

  async function start(accountId, input) {
    const auth = await readDeploymentAuthorization(devHome);
    const access = deploymentAccess(accountId, auth);
    if (!access.allowed) throw Object.assign(new Error(access.reason), { status: 403 });
    const target = input?.target;
    if (!shaPattern.test(target || "") || input?.confirmedTarget !== target)
      throw Object.assign(new Error("Bekräfta den exakta fullständiga Git-revisionen."), { status: 422 });
    const requestId = input?.requestId;
    if (!validDeploymentJobId(requestId))
      throw Object.assign(new Error("Driftsättningsbegäran saknar ett giltigt engångs-ID."), { status: 422 });

    try {
      const previous = await readJob(requestId);
      if (previous.target === target && String(previous.requestedBy) === String(accountId)) return safeJob(previous);
      throw Object.assign(new Error("Begärans-ID har redan använts."), { status: 409 });
    } catch (error) {
      if (error.status) throw error;
      if (error.code !== "ENOENT") throw error;
    }

    const release = await readiness();
    if (release.target !== target) throw Object.assign(new Error("Utvecklingsrevisionen ändrades. Läs in aktuell status igen."), { status: 409 });
    if (!release.ready) throw Object.assign(new Error(`Driftsättning blockerad: ${(release.blockers || []).join(" ")}`), { status: 409 });

    return withDispatchLock(async () => {
      const duplicate = await readJob(requestId).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
      if (duplicate) {
        if (duplicate.target === target && String(duplicate.requestedBy) === String(accountId)) return safeJob(duplicate);
        throw Object.assign(new Error("Begärans-ID har redan använts."), { status: 409 });
      }
      const existing = await currentJob();
      if (existing && activeStatuses.has(existing.status))
        throw Object.assign(new Error("En driftsättning pågår redan."), { status: 409 });
      if (await productionLocked())
        throw Object.assign(new Error("Ett terminalbaserat produktionsjobb håller driftsättningslåset."), { status: 409 });
      const jobValue = {
        id: requestId,
        status: "queued",
        target,
        productionRevisionAtRequest: release.production.revision,
        requestedBy: String(accountId),
        requestedAt: now().toISOString(),
        updatedAt: now().toISOString(),
        currentStep: "Väntar på lokal driftsättningskomponent",
        elapsedMs: 0,
        steps: [],
      };
      await writeJob(jobValue);
      const child = spawnProcess(process.execPath, [script, "deploy", "--target", target, "--confirm", target, "--job-id", requestId], {
        cwd: root,
        env: runnerEnvironment({ MATRIK_PRODUCTION_ACTION: `deploy:${target}`, MATRIK_DEPLOYMENT_JOB_ID: requestId, DOTENV_CONFIG_PATH: "/dev/null" }),
        detached: true,
        stdio: "ignore",
        shell: false,
      });
      if (!child.pid) {
        const failed = { ...jobValue, status: "failed", error: "Den lokala driftsättningskomponenten kunde inte starta.", completedAt: now().toISOString(), updatedAt: now().toISOString() };
        await writeJob(failed);
        throw Object.assign(new Error(failed.error), { status: 503 });
      }
      const latest = await readJob(requestId).catch(() => jobValue);
      const persisted = { ...latest, pid: child.pid };
      await writeJob(persisted);
      child.once("error", async () => {
        const current = await readJob(requestId).catch(() => jobValue);
        if (!new Set(["completed", "failed"]).has(current.status))
          await writeJob({ ...current, status: "failed", error: "Den lokala driftsättningskomponenten kunde inte starta.",
            completedAt: now().toISOString(), updatedAt: now().toISOString() }).catch(() => {});
      });
      child.unref();
      return safeJob(persisted);
    });
  }

  return { status, job, start };
}

export function runnerError(error) {
  const message = String(error?.message || "Driftsättningskomponenten misslyckades.");
  return { status: statusCode(error), error: message.length > 240 ? `${message.slice(0, 237)}…` : message };
}
