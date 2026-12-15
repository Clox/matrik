import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { processWorkingDirectory } from "./process-cwd.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const unitPath = path.join(os.homedir(), ".config/systemd/user/matrik-dev.service");

function output(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.error || result.status !== 0) throw new Error(`${command} kunde inte verifieras.`);
  return result.stdout.trim();
}
function systemdProperties(service) {
  const raw = output("systemctl", ["--user", "show", service, "-p", "ActiveState", "-p", "MainPID", "-p", "WorkingDirectory", "--no-pager"]);
  return Object.fromEntries(raw.split("\n").map(line => line.split(/=(.*)/s).slice(0, 2)));
}
const branch = output("git", ["branch", "--show-current"]);
if (branch !== "codex/matrik-development")
  throw new Error("Standard-DEV får bara installeras från codex/matrik-development.");
if (output("git", ["status", "--porcelain=v1", "--untracked-files=normal"]))
  throw new Error("Standard-DEV-tjänsten kräver en ren, committad kanonisk arbetskopia.");

const productionService = systemdProperties("matrik.service");
const configuredProductionRoot = productionService.WorkingDirectory;
if (!configuredProductionRoot)
  throw new Error("PROD-tjänstens arbetskatalog saknas; ange den verifierade MATRIK_PRODUCTION_ROOT vid behov.");
let productionRoot = path.resolve(process.env.MATRIK_PRODUCTION_ROOT || configuredProductionRoot);
try { productionRoot = fs.realpathSync(productionRoot); }
catch { throw new Error("PROD-arbetskatalogen kan inte verifieras."); }
if (productionService.ActiveState === "active") {
  const pid = Number(productionService.MainPID);
  let processRoot;
  try { processRoot = processWorkingDirectory(pid); }
  catch { throw new Error("PROD-processens arbetskatalog kan inte verifieras."); }
  if (!processRoot || processRoot !== productionRoot || fs.realpathSync(configuredProductionRoot) !== productionRoot)
    throw new Error("PROD-processen och tjänstens konfigurerade arbetskatalog skiljer sig åt.");
}
const productionGitRoot = fs.realpathSync(output("git", ["rev-parse", "--show-toplevel"], productionRoot));
if (productionGitRoot !== productionRoot)
  throw new Error("PROD-tjänstens arbetskatalog är inte en Git-arbetskopia.");

const tailscale = spawnSync("tailscale", ["status", "--json"], { encoding: "utf8" });
if (tailscale.error || tailscale.status !== 0)
  throw new Error("Tailscale måste vara anslutet innan DEV-tjänsten installeras.");

let state;
try { state = JSON.parse(tailscale.stdout); }
catch { throw new Error("Tailscale lämnade en ogiltig status."); }
const host = String(state.Self?.DNSName || "").toLowerCase().replace(/\.$/, "");
if (state.BackendState !== "Running" || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.ts\.net$/.test(host))
  throw new Error("Hittade inget aktivt Tailscale HTTPS-värdnamn.");

function quoteSystemd(value) {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}
const node = process.execPath;
const entrypoint = path.join(root, "scripts/bootstrap-development.js");
const unit = `[Unit]
Description=Matrik development (isolated PostgreSQL)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
Type=simple
WorkingDirectory=${root}
Environment=MATRIK_DEV_PUBLIC_HOST=${host}
Environment=MATRIK_DEV_ALLOWED_HOST=${host}
Environment=MATRIK_DEV_PUBLIC_PORT=8444
ExecStart=${quoteSystemd(node)} ${quoteSystemd(entrypoint)} run
InaccessiblePaths=${productionRoot}
Restart=on-failure
RestartSec=10
TimeoutStartSec=180
TimeoutStopSec=45
KillMode=control-group

[Install]
WantedBy=default.target
`;

await fsp.mkdir(path.dirname(unitPath), { recursive: true, mode: 0o700 });
const temporary = `${unitPath}.${process.pid}.tmp`;
await fsp.writeFile(temporary, unit, { mode: 0o644 });
await fsp.rename(temporary, unitPath);
const reload = spawnSync("systemctl", ["--user", "daemon-reload"], { stdio: "inherit" });
if (reload.error || reload.status !== 0) throw reload.error || new Error("systemctl daemon-reload misslyckades.");
const enable = spawnSync("systemctl", ["--user", "enable", "matrik-dev.service"], { stdio: "inherit" });
if (enable.error || enable.status !== 0) throw enable.error || new Error("Kunde inte aktivera matrik-dev.service.");
console.log(`DEV-tjänsten installerad och aktiverad: ${unitPath}`);
console.log(`Privat DEV-adress: https://${host}:8444/`);
console.log("Starta tjänsten med: systemctl --user start matrik-dev.service");
