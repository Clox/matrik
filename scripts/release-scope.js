import { execFileSync } from "node:child_process";
import { classifyDeploymentRisk } from "./deployment-risk.js";

const root = process.cwd();
const args = process.argv.slice(2);
const fromIndex = args.indexOf("--from");
const from = fromIndex >= 0 ? args[fromIndex + 1] : null;
if (!from || !/^[a-f0-9]{40}$/.test(from))
  throw new Error("Använd npm run release:scope -- --from PRODUKTIONS_SHA.");

const git = (gitArgs) => execFileSync("git", gitArgs, {
  cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
}).trim();
const head = git(["rev-parse", "HEAD"]);
if (git(["status", "--porcelain=v1", "--untracked-files=normal"]))
  throw new Error("Omfångskontrollen kräver en ren, committad arbetskopia.");
if (git(["merge-base", from, head]) !== from)
  throw new Error("Produktionsrevisionen är inte en anfader till målrevisionen.");

const changes = git(["diff", "--name-status", "--find-renames", from, head])
  .split("\n").filter(Boolean).map((line) => {
    const [status, ...names] = line.split("\t");
    return { status, paths: names };
  });
const changedText = git(["diff", "--unified=0", from, head]);
const numstat = git(["diff", "--numstat", "--find-renames", from, head])
  .split("\n").filter(Boolean).map((line) => line.split("\t"));
const totals = numstat.reduce((sum, [added, deleted]) => ({
  insertions: sum.insertions + (Number(added) || 0),
  deletions: sum.deletions + (Number(deleted) || 0),
}), { insertions: 0, deletions: 0 });
const commits = Number(git(["rev-list", "--count", `${from}..${head}`]));
console.log(JSON.stringify({
  from, target: head, commits, changedFiles: changes.length,
  ...totals, changes,
  risk: classifyDeploymentRisk(changes.flatMap((change) => change.paths), changedText),
  review: "Granska filerna och committerna före release:verify. Skapa en avgränsad releasegren om diffen innehåller orelaterade arbete.",
}, null, 2));
