import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createDeploymentControl } from "../server/deployment-control.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const socketPath = "/run/matrik-deployer/request.sock";

async function main() {
  if (process.argv.length !== 2)
    throw new Error("Använd npm run prod:deploy utan argument; kommandot väljer aktuell Git-HEAD.");
  const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"] }).trim();
  const revision = git(["rev-parse", "HEAD"]);
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Aktuell fullständig Git-revision kunde inte läsas.");
  if (git(["status", "--porcelain=v1", "--untracked-files=normal"]))
    throw new Error("Driftsättningsbegäran kräver en ren, committad arbetskopia.");
  const control = createDeploymentControl({ socketPath });
  const request = await control.propose(revision);
  if (request.revision !== revision || !request.approvalUrl)
    throw new Error("Driftauktoriteten returnerade inte en begäran för aktuell exakt revision.");
  console.log(`Begäran skapad för ${revision}.`);
  console.log(`Godkänn samma revision med Oscars engångskod: ${request.approvalUrl}`);
  console.log(`Begäran går ut ${request.expiresAt}.`);
}

main().catch((error) => {
  const message = String(error?.message || "Driftsättningsbegäran misslyckades.");
  console.error(message.length > 300 ? `${message.slice(0, 297)}…` : message);
  process.exitCode = 1;
});
