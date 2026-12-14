import { spawnSync } from "node:child_process";

export function retryStatusInUserSystemd({
  error,
  action,
  cwd,
  scriptPath,
  nodePath = process.execPath,
  pathEnv = process.env.PATH || "/usr/bin:/bin",
  alreadyRetried = false,
  spawn = spawnSync,
}) {
  if (error?.code !== "EACCES" || alreadyRetried) return null;

  const result = spawn("systemd-run", [
    "--user", "--pipe", "--wait", "--collect", "--quiet",
    `--property=WorkingDirectory=${cwd}`,
    `--setenv=PATH=${pathEnv}`,
    "--setenv=MATRIK_PROD_STATUS_SYSTEMD=1",
    nodePath,
    scriptPath,
    action,
  ], { stdio: "inherit" });

  if (result.error) {
    throw new Error(`prod:status kunde inte återköras via systemd --user (${result.error.code || "fel"}).`);
  }
  return result.status ?? 1;
}
