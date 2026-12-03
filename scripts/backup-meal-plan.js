import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const source = path.join(root, ".local", "meal-plan.json");
const destination = path.join(root, ".local", "backups", "meal-plan");
try {
  const contents = await fs.readFile(source);
  const plan = JSON.parse(contents.toString("utf8"));
  if (!Number.isInteger(plan.revision) || !Array.isArray(plan.entries))
    throw new Error("Ogiltig planfil.");
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  const name = `meal-plan-${new Date().toISOString().replaceAll(":", "-")}.json`;
  await fs.writeFile(path.join(destination, name), contents, {
    flag: "wx",
    mode: 0o600,
  });
  const files = (await fs.readdir(destination))
    .filter((file) => /^meal-plan-.*\.json$/.test(file))
    .sort()
    .reverse();
  for (const file of files.slice(30)) await fs.rm(path.join(destination, file));
  console.log(`Säkerhetskopia: ${path.join(destination, name)}`);
} catch (error) {
  if (error.code === "ENOENT") console.log("Ingen måltidsplan finns ännu.");
  else throw error;
}
