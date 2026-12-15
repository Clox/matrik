import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { processWorkingDirectory } from "./process-cwd.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const canonicalBranch = "codex/matrik-development";
const remoteRef = `refs/remotes/origin/${canonicalBranch}`;

function run(command, args, cwd = root) {
  return execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function git(args, cwd = root) { return run("git", args, cwd); }

function runVisible(command, args, cwd = root) {
  const result = execFileSync(command, args, { cwd, stdio: "inherit" });
  return result;
}

function ancestor(older, newer, cwd = root) {
  try { git(["merge-base", "--is-ancestor", older, newer], cwd); return true; }
  catch { return false; }
}

function properties(service) {
  const raw = run("systemctl", ["--user", "show", service, "-p", "ActiveState", "-p", "MainPID", "-p", "WorkingDirectory", "--no-pager"]);
  return Object.fromEntries(raw.split("\n").map(line => line.split(/=(.*)/s).slice(0, 2)));
}

function serviceRoot(service, name) {
  const state = properties(service);
  const pid = Number(state.MainPID);
  if (state.ActiveState !== "active" || !Number.isSafeInteger(pid) || pid <= 0 || !state.WorkingDirectory)
    throw new Error(`${name}-tjänsten är inte aktiv eller saknar verifierbar arbetskatalog.`);
  let directory;
  try { directory = processWorkingDirectory(pid); }
  catch { throw new Error(`${name}-tjänstens processkatalog kunde inte verifieras.`); }
  if (!directory) throw new Error(`${name}-tjänstens processkatalog kunde inte verifieras.`);
  directory = fs.realpathSync(directory);
  const configured = fs.realpathSync(state.WorkingDirectory);
  if (directory !== configured) throw new Error(`${name}-tjänstens processkatalog avviker från systemd-konfigurationen.`);
  const gitRoot = fs.realpathSync(git(["rev-parse", "--show-toplevel"], configured));
  if (gitRoot !== configured) throw new Error(`${name}-tjänstens katalog är inte sin Git-arbetskopia.`);
  return { root: configured, revision: git(["rev-parse", "HEAD"], configured), state };
}

function deployedProduction() {
  const production = serviceRoot("matrik.service", "PROD");
  const journal = path.join(production.root, ".local", "production-actions.jsonl");
  let records;
  try {
    records = fs.readFileSync(journal, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
  } catch {
    throw new Error("Produktionsjournalen saknas eller kan inte verifieras.");
  }
  const latest = records.at(-1);
  if (!latest || !["deploy", "rollback"].includes(latest.kind) || latest.to !== production.revision)
    throw new Error("Senaste produktionsrevisionen stämmer inte med den verifierade journalposten.");
  return production;
}

function assertCanonicalBranch() {
  if (git(["branch", "--show-current"]) !== canonicalBranch)
    throw new Error(`Åtgärden kräver den kanoniska branchen ${canonicalBranch}.`);
  return fs.realpathSync(root);
}

function fetchCanonical() {
  run("git", ["fetch", "origin", `refs/heads/${canonicalBranch}:${remoteRef}`, "--no-tags"]);
}

function assertDevelopmentService(rootPath) {
  const service = serviceRoot("matrik-dev.service", "Standard-DEV");
  if (service.root !== rootPath)
    throw new Error("Standard-DEV kör inte den kanoniska utvecklingsarbetskatalogen.");
  return service;
}

async function checkParity() {
  const rootPath = assertCanonicalBranch();
  fetchCanonical();
  const production = deployedProduction();
  const dev = assertDevelopmentService(rootPath);
  const localContainsProduction = ancestor(production.revision, git(["rev-parse", "HEAD"]));
  const remoteContainsProduction = ancestor(production.revision, remoteRef);
  if (!localContainsProduction || !remoteContainsProduction)
    throw new Error("Kanonisk DEV saknar den senast driftsatta PROD-revisionen. Kör npm run dev:integrate-production efter att konflikten granskats.");
  console.log(`Kanonisk DEV: ${rootPath} @ ${git(["rev-parse", "--short", "HEAD"])}`);
  console.log(`PROD: ${production.revision}; senaste journalpost verifierad.`);
  console.log(`Standard-DEV: ${dev.root} @ ${dev.revision}; aktiv och använder den kanoniska arbetskopian.`);
  console.log("Grenparitet: godkänd lokalt och på origin.");
}

async function integrateProduction(push) {
  const rootPath = assertCanonicalBranch();
  if (git(["status", "--porcelain=v1", "--untracked-files=normal"]))
    throw new Error("Integrering kräver en ren kanonisk arbetskopia; ocommittade ändringar måste bevaras och hanteras först.");
  fetchCanonical();
  const localHead = git(["rev-parse", "HEAD"]);
  if (!ancestor(remoteRef, localHead))
    throw new Error("Den lokala kanoniska branchen saknar ändringar från origin; synka dem före PROD-integrering.");
  const production = deployedProduction();
  if (!ancestor(production.revision, localHead)) {
    try {
      run("git", ["merge", "--no-ff", "--no-edit", production.revision]);
    } catch (error) {
      try { run("git", ["merge", "--abort"]); } catch {}
      throw new Error("PROD-integreringen fick en konflikt och avbröts utan att ändra innehållet. Granska grenarna och försök igen.");
    }
    for (const command of ["test:full", "test:backup", "build"])
      runVisible("npm", ["run", command]);
  }
  if (!ancestor(production.revision, git(["rev-parse", "HEAD"])))
    throw new Error("PROD-revisionen blev inte en förfader till den kanoniska branchen.");
  if (push) runVisible("git", ["push", "origin", canonicalBranch]);
  console.log(`PROD-revisionen ${production.revision} finns i kanonisk DEV.`);
  console.log(push ? "Kanonisk DEV pushet till origin." : "Ändringen är lokal; pusha branchen efter granskning.");
  console.log(`Arbetskopia: ${rootPath} @ ${git(["rev-parse", "--short", "HEAD"])}.`);
}

const mode = process.argv[2];
const args = process.argv.slice(3);
try {
  if (mode === "check" && args.length === 0) await checkParity();
  else if (mode === "integrate" && args.every(arg => arg === "--push")) await integrateProduction(args.includes("--push"));
  else throw new Error("Använd: development-workflow.js check | integrate [--push]");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
