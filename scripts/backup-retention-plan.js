import fs from "node:fs/promises";
import path from "node:path";

const namePattern = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

export function chooseLocalBackups(backups, journalPaths = []) {
  const protectedPaths = new Set(journalPaths.map(item => path.resolve(item)));
  const sorted = [...backups].sort((a,b) => b.name.localeCompare(a.name));
  const retained = new Set();
  for (const kind of [false,true]) {
    const newest = sorted.find(item => item.editorial === kind && item.verified);
    if (newest) retained.add(newest.directory);
  }
  return sorted.map(item => ({...item, keep: !item.verified || item.hold ||
    protectedPaths.has(path.resolve(item.directory)) || retained.has(item.directory)}));
}

export async function planLocalRetention(root, journalFile) {
  const journal = await fs.readFile(journalFile,"utf8").catch(error => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const journalPaths = journal.split("\n").filter(Boolean).map(line => JSON.parse(line).backup).filter(Boolean);
  const pendingFile = path.join(root,".matrik-multi-pending.json");
  const pending = await fs.readFile(pendingFile,"utf8").then(JSON.parse).catch(error => {
    if (error.code === "ENOENT") return {};
    throw error;
  });
  if (!pending || typeof pending !== "object" || Array.isArray(pending) ||
      Object.values(pending).some(value => typeof value !== "string")) {
    throw new Error("Ogiltig väntande extern backup; lokal gallring får inte planeras.");
  }
  journalPaths.push(...Object.values(pending));
  const backups = [];
  for (const entry of await fs.readdir(root,{withFileTypes:true})) {
    if (!entry.isDirectory() || !namePattern.test(entry.name)) continue;
    const directory = path.join(root,entry.name);
    const manifest = await fs.readFile(path.join(directory,"manifest.json"),"utf8")
      .then(JSON.parse).catch(error => {
        if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
        throw error;
      });
    const verified = Boolean(manifest?.stateFingerprints && manifest?.counts &&
      manifest?.files?.["database.dump"] && manifest?.files?.["files.tar.gz"]);
    const hold = await fs.access(path.join(directory,".matrik-deployment-hold"))
      .then(() => true).catch(error => {if(error.code === "ENOENT") return false; throw error;});
    backups.push({name:entry.name,directory,editorial:Boolean(manifest?.includesEditorial),verified,hold});
  }
  return chooseLocalBackups(backups,journalPaths);
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  const root = process.argv[2];
  const journal = process.argv[3];
  if (!root || !journal) throw new Error("Ange backupkatalog och produktionsjournal.");
  const plan = await planLocalRetention(root,journal);
  console.log(JSON.stringify({retained:plan.filter(x=>x.keep).map(x=>x.directory),
    candidates:plan.filter(x=>!x.keep).map(x=>x.directory)},null,2));
}
