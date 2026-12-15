import { execFileSync, spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

const readInUserSystemd = `const fs=require("node:fs");process.stdout.write(fs.realpathSync("/proc/"+process.env.MATRIK_PROCESS_CWD_PID+"/cwd"));`;
const readNodeVersionInUserSystemd = `const fs=require("node:fs");const cp=require("node:child_process");const exe=fs.realpathSync("/proc/"+process.env.MATRIK_PROCESS_CWD_PID+"/exe");process.stdout.write(cp.execFileSync(exe,["--version"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim());`;

export function processWorkingDirectory(pid, {
  platform = process.platform,
  nodePath = process.execPath,
  readlink = realpathSync,
  spawn = spawnSync,
} = {}) {
  if (platform !== "linux" || !Number.isSafeInteger(Number(pid)) || Number(pid) <= 0) return null;
  const procPath = `/proc/${Number(pid)}/cwd`;
  try {
    return readlink(procPath);
  } catch (error) {
    if (error?.code !== "EACCES") throw error;
  }

  const result = spawn("systemd-run", [
    "--user", "--pipe", "--wait", "--collect", "--quiet",
    "--property=WorkingDirectory=/",
    `--setenv=MATRIK_PROCESS_CWD_PID=${Number(pid)}`,
    nodePath, "-e", readInUserSystemd,
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 });
  const directory = result.status === 0 ? result.stdout?.trim() : "";
  if (!directory.startsWith("/") || directory.includes("\n") || directory.includes("\r"))
    throw new Error("Produktionsprocessens katalog kunde inte verifieras.");
  return directory;
}

export function processNodeVersion(pid, {
  platform = process.platform,
  nodePath = process.execPath,
  readlink = realpathSync,
  readVersion = (executable) => execFileSync(executable, ["--version"], {
    encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
  }).trim(),
  spawn = spawnSync,
} = {}) {
  if (platform !== "linux" || !Number.isSafeInteger(Number(pid)) || Number(pid) <= 0) return null;
  let version;
  try {
    version = readVersion(readlink(`/proc/${Number(pid)}/exe`));
  } catch (error) {
    if (error?.code !== "EACCES") throw error;
    const result = spawn("systemd-run", [
      "--user", "--pipe", "--wait", "--collect", "--quiet",
      "--property=WorkingDirectory=/",
      `--setenv=MATRIK_PROCESS_CWD_PID=${Number(pid)}`,
      nodePath, "-e", readNodeVersionInUserSystemd,
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 });
    version = result.status === 0 ? result.stdout?.trim() : "";
  }
  return /^v\d+\.\d+\.\d+$/.test(version || "") ? version : null;
}
