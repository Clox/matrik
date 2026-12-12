import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function validDeploymentJobId(value) {
  return typeof value === "string" && idPattern.test(value);
}

export function deploymentJobsDirectory() {
  return path.join(os.homedir(), ".local", "share", "matrik-production", "jobs");
}

export async function readDeploymentJob(id) {
  if (!validDeploymentJobId(id)) throw new Error("Ogiltigt driftsättnings-ID.");
  const file = path.join(deploymentJobsDirectory(), `${id}.json`);
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.mode & 0o077)
    throw new Error("Driftsättningsstatusen har osäkra filrättigheter.");
  const job = JSON.parse(await fs.readFile(file, "utf8"));
  if (job.id !== id) throw new Error("Driftsättningsstatusens ID stämmer inte.");
  return job;
}

export async function writeDeploymentJob(job) {
  if (!job || !validDeploymentJobId(job.id)) throw new Error("Ogiltigt driftsättnings-ID.");
  const directory = deploymentJobsDirectory();
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const directoryStat = await fs.lstat(directory);
  if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.mode & 0o077)
    throw new Error("Driftsättningskatalogen måste vara privat och vanlig.");
  const destination = path.join(directory, `${job.id}.json`);
  const temporary = path.join(directory, `.${job.id}.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(temporary, `${JSON.stringify(job, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  await fs.rename(temporary, destination);
}

export async function listDeploymentJobs(limit = 10) {
  const directory = deploymentJobsDirectory();
  const names = await fs.readdir(directory).catch((error) => error.code === "ENOENT" ? [] : Promise.reject(error));
  const jobs = [];
  for (const name of names.filter((item) => idPattern.test(item.replace(/\.json$/, "")) && item.endsWith(".json"))) {
    try { jobs.push(await readDeploymentJob(name.slice(0, -5))); } catch { /* Invalid records are not shown. */ }
  }
  return jobs.sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt))).slice(0, limit);
}
