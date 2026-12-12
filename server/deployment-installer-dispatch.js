import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export function createDeploymentInstallerDispatch({ directory = "/run/matrik-deployer/approval",
  approvalFile = path.join(directory, "approval.json"), sudo = "/usr/bin/sudo",
  helper = "/usr/local/sbin/matrik-install", fsApi = fs, run = null } = {}) {
  const execute = run || (async (command, args) => {
    const result = await execFileAsync(command, args, { encoding: "utf8", timeout: 120_000,
      env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" } });
    return result.stdout.trim();
  });
  return async function dispatch({ revision, approval }) {
    if (!/^[a-f0-9]{40}$/.test(revision || "") || approval?.payload?.revision !== revision)
      throw new Error("Installationsbegäran saknar en signerad exakt revision.");
    if (typeof process.getuid !== "function") throw new Error("Driftauktoriteten stöder endast Linux.");
    const directoryStat = await fsApi.lstat(directory);
    if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() ||
        directoryStat.uid !== process.getuid() || (directoryStat.mode & 0o777) !== 0o700)
      throw new Error("Godkännandekatalogen är inte privat för driftidentiteten.");
    const temporary = path.join(directory, `.approval-${crypto.randomUUID()}.tmp`);
    const contents = `${JSON.stringify(approval)}\n`;
    const handle = await fsApi.open(temporary, "wx", 0o600);
    try { await handle.writeFile(contents); await handle.sync(); }
    finally { await handle.close(); }
    try {
      await fsApi.link(temporary, approvalFile);
      await fsApi.unlink(temporary);
      const approvalStat = await fsApi.lstat(approvalFile);
      if (!approvalStat.isFile() || approvalStat.isSymbolicLink() || approvalStat.uid !== process.getuid() ||
          (approvalStat.mode & 0o777) !== 0o600)
        throw new Error("Engångsgodkännandet kunde inte publiceras säkert.");
      const output = await execute(sudo, ["-n", helper]);
      try { return JSON.parse(output); }
      catch { throw new Error("Installationskomponenten returnerade inget giltigt resultat."); }
    } finally {
      await fsApi.unlink(temporary).catch(() => {});
      await fsApi.unlink(approvalFile).catch(() => {});
    }
  };
}
