import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.resolve(
  process.env.MATRIK_BACKUP_DATA_DIR || path.join(root, ".local"),
);
const backupRoot = path.resolve(
  process.env.MATRIK_BACKUP_DEST_DIR || path.join(dataDir, "backups"),
);
const stamp = new Date().toISOString().replaceAll(":", "-");
for (const [file, folder, pattern] of [
  ["meal-plan.json", "meal-plan", /^meal-plan-.*\.json$/],
  ["prices.json", "prices", /^prices-.*\.json$/],
  ["price-measures.json", "price-measures", /^price-measures-.*\.json$/],
]) {
  let contents;
  try {
    contents = await fs.readFile(path.join(dataDir, file));
  } catch (error) {
    if (error.code === "ENOENT") {
      console.log(`Ingen ${file} finns ännu.`);
      continue;
    }
    throw error;
  }
  const parsed = JSON.parse(contents.toString("utf8"));
  if (
    file === "meal-plan.json"
      ? !Number.isInteger(parsed.revision) || !Array.isArray(parsed.entries)
      : !parsed || typeof parsed !== "object" || Array.isArray(parsed)
  )
    throw new Error(`Ogiltig ${file}.`);
  const destination = path.join(backupRoot, folder);
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  const name = `${folder}-${stamp}.json`;
  await fs.writeFile(path.join(destination, name), contents, {
    flag: "wx",
    mode: 0o600,
  });
  const files = (await fs.readdir(destination))
    .filter((entry) => pattern.test(entry))
    .sort()
    .reverse();
  for (const old of files.slice(30)) await fs.rm(path.join(destination, old));
  console.log(`Säkerhetskopia: ${path.join(destination, name)}`);
}
