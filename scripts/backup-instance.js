import "dotenv/config";
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { Writable } from "node:stream";

const root = path.resolve(import.meta.dirname, "..");
const backupRoot = path.resolve(process.env.MATRIK_BACKUP_DEST_DIR || path.join(root, ".local/backups/complete"));
const stamp = process.env.MATRIK_BACKUP_STAMP || new Date().toISOString().replaceAll(/[:.]/g, "-");
if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(stamp))
  throw new Error("Ogiltig backupstämpel.");
const destination = path.join(backupRoot, `.incomplete-${stamp}`);
const finalDestination = path.join(backupRoot, stamp);
if (await fs.stat(finalDestination).then(()=>true).catch(error=>{if(error.code==="ENOENT")return false;throw error;}))
  throw new Error("Backupdestinationen finns redan.");
await fs.mkdir(destination, { recursive: true, mode: 0o700 });

async function run(command, args, target = null) {
  const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (part) => { stderr = (stderr + part).slice(-2000); });
  const output = target
    ? pipeline(child.stdout, createWriteStream(target, { flags:"wx", mode:0o600 }))
    : pipeline(child.stdout, new Writable({ write(_part,_enc,done) { done(); } }));
  const [code] = await once(child, "close");
  await output;
  if (code !== 0) throw new Error(`${command} avslutades med kod ${code}: ${stderr}`);
}

const container = process.env.MATRIK_PG_CONTAINER;
const dbName = process.env.MATRIK_PG_DB || "matrik";
const ownerRole = process.env.MATRIK_PG_OWNER_ROLE || "matrik_owner";
for (const value of [container || "", dbName, ownerRole])
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error("Ange säkra databas- och containernamn för backup.");
await run("docker", ["exec", container, "pg_dump", "-U", ownerRole, "-d", dbName, "-Fc"], path.join(destination, "database.dump"));

const candidates = [".env", ".local/editorial-token.json", ".local/sessions.json",
  ".local/prices.json", ".local/price-measures.json", ".local/image-display.json", ".local/public-card-selection.json",
  ".local/published", ".local/meal-plan.json", ".local/token.json",
  ".local/family-access.txt", "data/i18n", "shared/ingredient-icons.json",
  "public/ingredient-icons", "docs/ingredient-icons.md", "docs/twemoji-license-graphics.txt"];
const requiredConfigured = [];
for (const configured of (process.env.MATRIK_BACKUP_EXTRA_FILES || "").split(",").map((item) => item.trim()).filter(Boolean)) {
  const absolute = path.resolve(root, configured);
  const relative = path.relative(root, absolute);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error(`Backupfilen måste ligga i Matrik-katalogen: ${configured}`);
  candidates.push(relative);
  requiredConfigured.push(relative);
}
let publishedPath = ".local/published";
const externalFiles = [];
// A custom catalog location uses the adjacent selection file by default.
if (process.env.MATRIK_PUBLISHED_DIR && !process.env.MATRIK_PUBLIC_CARD_SELECTION_FILE) {
  const adjacent = path.join(path.dirname(path.resolve(root, process.env.MATRIK_PUBLISHED_DIR)), "public-card-selection.json");
  try {
    await fs.access(adjacent);
    process.env.MATRIK_PUBLIC_CARD_SELECTION_FILE = adjacent;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
for (const variable of ["GOOGLE_CREDENTIALS_FILE", "MATRIK_EDITORIAL_TOKEN_FILE",
  "MATRIK_SESSION_FILE", "MATRIK_IMAGE_DISPLAY_FILE", "MATRIK_PUBLIC_CARD_SELECTION_FILE", "MATRIK_PUBLISHED_DIR"]) {
  const configured = process.env[variable];
  if (!configured) continue;
  const absolute = path.resolve(root, configured);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative) || !relative) {
    const target = `external/${variable}`;
    await fs.mkdir(path.join(destination,"external"), { recursive:true, mode:0o700 });
    await fs.cp(absolute, path.join(destination,target), { recursive:true, force:false, errorOnExist:true });
    externalFiles.push(target);
    if (variable === "MATRIK_PUBLISHED_DIR") publishedPath = target;
    continue;
  }
  candidates.push(relative);
  requiredConfigured.push(relative);
  if (variable === "MATRIK_PUBLISHED_DIR") publishedPath = relative;
}
const local = [];
for (const file of new Set(candidates)) {
  try { await fs.stat(path.join(root, file)); local.push(file); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (file === ".env" || requiredConfigured.includes(file))
      throw new Error(`Konfigurerad backupfil saknas: ${file}`);
  }
}
if (!local.includes(publishedPath) && !externalFiles.includes(publishedPath))
  throw new Error("Publicerad katalog saknas; backupen är inte komplett.");
if (process.env.MATRIK_FAMILY_ACCESS_MODE !== "open" && !local.includes(".local/family-access.txt"))
  throw new Error("Familjens åtkomstlista saknas; backupen är inte komplett.");
await run("tar", ["-C", root, "-czf", path.join(destination, "files.tar.gz"), ...local]);
await fs.chmod(path.join(destination, "files.tar.gz"), 0o600);

if (process.argv.includes("--include-editorial")) {
  const { exportEditorial } = await import("./export-editorial.js");
  await exportEditorial(path.join(destination, "editorial"));
}

const hash = async (file) => {
  const digest = crypto.createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
};
const manifest = { createdAt:new Date().toISOString(), database:dbName,
  files: { "database.dump": await hash(path.join(destination,"database.dump")),
    "files.tar.gz": await hash(path.join(destination,"files.tar.gz")) },
  requiredLocalFiles: [...new Set([".env", publishedPath, "data/i18n", "shared/ingredient-icons.json", "public/ingredient-icons",
    "docs/ingredient-icons.md", "docs/twemoji-license-graphics.txt", ...requiredConfigured])],
  includesEditorial: process.argv.includes("--include-editorial") };
if (manifest.includesEditorial) {
  manifest.files["editorial/recipes.xlsx"] = await hash(path.join(destination,"editorial/recipes.xlsx"));
  manifest.files["editorial/manifest.json"] = await hash(path.join(destination,"editorial/manifest.json"));
  const imageNames = (await fs.readdir(path.join(destination,"editorial/images"))).sort();
  for (const name of imageNames)
    manifest.files[`editorial/images/${name}`] = await hash(path.join(destination,"editorial/images",name));
}
async function hashExternal(relative) {
  const absolute = path.join(destination,relative);
  const entry = await fs.stat(absolute);
  if (entry.isDirectory()) {
    for (const child of await fs.readdir(absolute)) await hashExternal(`${relative}/${child}`);
  } else manifest.files[relative] = await hash(absolute);
}
for (const relative of externalFiles) await hashExternal(relative);
await fs.writeFile(path.join(destination,"manifest.json"),JSON.stringify(manifest,null,2),{mode:0o600});
await run(process.execPath, ["scripts/verify-backup.js", "--backup-dir", destination, "--record-snapshot"]);
await run(process.execPath, ["scripts/verify-backup.js", "--backup-dir", destination]);
await fs.rename(destination,finalDestination);
console.log(`Verifierad lokal backup: ${finalDestination}`);
