import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { applyEditorialReview } from "../shared/editorial-review.js";
import { checkCatalog } from "../shared/recipe-quality.js";
import { publicCatalog } from "../shared/catalog-privacy.js";
import { validateAnnotations, annotationSteps } from "../shared/instruction-quantities.js";
import { defaultQuantityConfig } from "../shared/quantity-engine.js";
import plan from "../data/editorial-v5-review.json" with { type: "json" };

const args = process.argv.slice(2);
const apply = args.includes("--apply-dev");
const inputIndex = args.indexOf("--input"), outputIndex = args.indexOf("--output");
const home = path.join(os.homedir(), ".matrik-development");
if (apply && (inputIndex >= 0 || outputIndex >= 0)) throw new Error("--apply-dev använder endast kanonisk DEV.");
const input = apply ? path.join(home, "published/catalog.json") : inputIndex >= 0 && args[inputIndex+1];
if (!input || !path.isAbsolute(input)) throw new Error("Ange --input ABSOLUT_SÖKVÄG eller --apply-dev.");
if (apply) {
  const running = JSON.parse(await fs.readFile(path.join(home, "processes.json"), "utf8"));
  if (running.root !== process.cwd() || running.revision !== (await import("node:child_process"))
      .execFileSync("git", ["rev-parse","HEAD"], { encoding:"utf8" }).trim())
    throw new Error("Kör från aktiv kanonisk DEV med matchande revision.");
  if ((await import("node:child_process")).execFileSync("git", ["status","--porcelain"], {encoding:"utf8"}).trim())
    throw new Error("Kanonisk DEV måste vara ren.");
}
const original = JSON.parse(await fs.readFile(input, "utf8"));
const result = applyEditorialReview(original.catalog, plan);
// Historical snapshots may already differ from annotated source text. Reject
// newly broken references and fully validate every changed instruction.
const invalid = catalog => Object.entries(defaultQuantityConfig.annotations || {}).flatMap(([id, versions]) => {
  const recipe = catalog.recipes.find(r => r.id === id);
  return Object.entries(versions).filter(([version, annotation]) =>
    !recipe || !annotationSteps(recipe, version, annotation)).map(([version]) => id + "/" + version);
});
const priorInvalid = new Set(invalid(publicCatalog(original.catalog)));
if (invalid(publicCatalog(result.catalog)).some(key => !priorInvalid.has(key))) throw new Error("Nya ogiltiga instruktionsreferenser.");
validateAnnotations(publicCatalog(result.catalog), defaultQuantityConfig.annotations);
const quality = checkCatalog(publicCatalog(result.catalog));
const errors = [...quality.ingredients, ...quality.recipes].filter(i => i.severity === "error");
if (quality.configErrors.length || errors.length) throw new Error("Katalogen har strukturella fel.");
const sha = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
for (const id of result.changedRecipes) {
  const recipe = result.catalog.recipes.find(r => r.id === id);
  recipe.revision = sha(recipe).slice(0,20);
}
const output = { ...original, catalog: result.catalog };
if (apply && result.changes.length) {
  const manifestPath = path.join(path.dirname(input), "manifest.json");
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  if (manifest.catalogSha256 !== sha(original.catalog)) throw new Error("Katalogmanifestet stämmer inte.");
  manifest.catalogSha256 = sha(result.catalog);
  const nonce = crypto.randomUUID(), catalogTmp = input + "." + nonce, manifestTmp = manifestPath + "." + nonce;
  await fs.writeFile(catalogTmp, JSON.stringify(output), { mode: 0o600, flag:"wx" });
  await fs.writeFile(manifestTmp, JSON.stringify(manifest,null,2), { mode: 0o600, flag:"wx" });
  // Keep the previous snapshot outside the published directory for recovery.
  const backup = path.join(home, "editorial-review-before-" + nonce);
  await fs.mkdir(backup, {mode:0o700});
  await fs.copyFile(input, path.join(backup,"catalog.json"));
  await fs.copyFile(manifestPath, path.join(backup,"manifest.json"));
  try {
    await fs.rename(catalogTmp,input);
    await fs.rename(manifestTmp,manifestPath);
  } catch (error) {
    await fs.copyFile(path.join(backup,"catalog.json"),input);
    await fs.copyFile(path.join(backup,"manifest.json"),manifestPath);
    throw error;
  }
} else if (outputIndex >= 0) {
  const out = args[outputIndex+1];
  if (!out || !path.isAbsolute(out) || path.resolve(out) === path.resolve(input)) throw new Error("Ogiltig utdatafil.");
  await fs.writeFile(out, JSON.stringify(output), {mode:0o600, flag:"wx"});
}
console.log(JSON.stringify({ applied:apply, changes:result.changes.length, recipes:result.changedRecipes.length,
  ingredientWarnings:quality.ingredients.length, recipeWarnings:quality.recipes.length, errors:errors.length }));
