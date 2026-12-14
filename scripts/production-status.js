import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { retryStatusInUserSystemd } from "./prod-status-systemd.js";

const action = process.argv[2] || "status";
if (!["status", "check"].includes(action)) throw new Error("Använd status eller check.");
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const props = run("systemctl", ["--user", "show", "matrik.service", "-p", "ActiveState", "-p", "MainPID", "-p", "WorkingDirectory", "--no-pager"]);
const values = Object.fromEntries(props.split("\n").map(line => line.split(/=(.*)/s).slice(0, 2)));
const serviceDir = values.WorkingDirectory && path.resolve(values.WorkingDirectory);
if (!serviceDir || !fs.existsSync(path.join(serviceDir, ".git"))) throw new Error("Produktionskatalogen kunde inte verifieras från matrik.service.");
const pid = Number(values.MainPID);
let processDir = null;
if (pid > 0 && process.platform === "linux") {
  try {
    processDir = fs.realpathSync(`/proc/${pid}/cwd`);
  } catch (error) {
    const status = retryStatusInUserSystemd({
      error,
      action,
      cwd: process.cwd(),
      scriptPath: fileURLToPath(import.meta.url),
      alreadyRetried: process.env.MATRIK_PROD_STATUS_SYSTEMD === "1",
    });
    if (status !== null) {
      process.exitCode = status;
      process.exit();
    }
    throw error;
  }
}
const production = run("git", ["rev-parse", "HEAD"], serviceDir);
const dirty = run("git", ["status", "--porcelain=v1"], serviceDir);
const target = run("git", ["rev-parse", "HEAD"], process.cwd());
console.log(`Tjänst: ${values.ActiveState}; katalog: ${serviceDir}; processkatalog: ${processDir || "ej tillgänglig"}`);
console.log(`Produktion: ${production}; arbetskopia: ${target}; ändrade filer i produktionskatalog: ${dirty ? dirty.split("\n").length : 0}`);
if (action === "check") {
  if (values.ActiveState !== "active" || !pid || processDir !== serviceDir) throw new Error("Tjänst eller processkatalog kunde inte verifieras.");
  if (dirty) throw new Error("Produktionskatalogen har ocommittade ändringar.");
  const ancestor = run("git", ["merge-base", production, target], process.cwd());
  if (ancestor !== production) throw new Error("Målrevisionen innehåller inte aktuell produktionsrevision.");
  const migrations = run("git", ["diff", "--name-only", production, target, "--", "migrations"], process.cwd());
  console.log(`Nya eller ändrade migreringsfiler: ${migrations ? migrations.split("\n").length : 0}`);
  console.log("Kodhistorik och produktionstjänst kontrollerade. Tester, bygge, backup och migreringsbedömning krävs fortfarande före en eventuell driftsättning.");
}
