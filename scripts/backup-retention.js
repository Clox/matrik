import fs from "node:fs/promises";
import path from "node:path";

const backupName = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

export async function pruneVerifiedBackups(root, limits = { daily: 30, weekly: 8 }) {
  const groups = { daily: [], weekly: [] };
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !backupName.test(entry.name)) continue;
    const directory = path.join(root, entry.name);
    try {
      try { await fs.access(path.join(directory,".matrik-deployment-hold")); continue; }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      const manifest = JSON.parse(await fs.readFile(path.join(directory, "manifest.json"), "utf8"));
      if (!manifest.files?.["database.dump"] || !manifest.files?.["files.tar.gz"] ||
          typeof manifest.includesEditorial !== "boolean") continue;
      groups[manifest.includesEditorial ? "weekly" : "daily"].push(directory);
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }
  for (const [type, directories] of Object.entries(groups)) {
    directories.sort().reverse();
    for (const directory of directories.slice(limits[type])) await fs.rm(directory, { recursive: true });
  }
}
