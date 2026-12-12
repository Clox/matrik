import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { listDeploymentJobs, readDeploymentJob, writeDeploymentJob } from "./deployment-jobs.js";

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

export function createDeploymentRunnerCore({ root,
  runStatus = null, now = () => new Date(),
  listJobs = listDeploymentJobs, readJob = readDeploymentJob, writeJob = writeDeploymentJob,
  isProcessAlive = (pid, id) => isDeploymentProcess(pid, id) }) {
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

  async function status(accountId) {
    const [release, job, lockHeld] = await Promise.all([readiness(), currentJob(), productionLocked()]);
    const blockers = [...(release.blockers || [])];
    blockers.push("Separat rootinstallerad driftauktoritet saknas; DEV kan inte starta en produktionsåtgärd.");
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
      authorization: { configured: false, authorized: false,
        reason: "Vanlig DEV-inloggning och systemadministratörsroll ger ingen driftbehörighet." },
      blockers: [...new Set(blockers)],
      canDeploy: false,
      job,
    };
  }

  async function job(accountId, id) {
    const value = await readJob(id).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
    if (!value) return null;
    if (String(value.requestedBy) !== String(accountId))
      throw Object.assign(new Error("Driftsättningsjobbet är inte tillgängligt för kontot."), { status: 404 });
    return safeJob(value);
  }

  async function start() {
    throw Object.assign(new Error("Separat driftauktoritet är inte installerad. DEV kan bara begära driftsättning och får inte starta produktion."), { status: 503 });
  }

  return { status, job, start };
}

export function runnerError(error) {
  const message = String(error?.message || "Driftsättningskomponenten misslyckades.");
  return { status: statusCode(error), error: message.length > 240 ? `${message.slice(0, 237)}…` : message };
}
