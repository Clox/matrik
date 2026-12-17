import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig as config } from "../shared/quantity-engine.js";
import { publicCatalog, isPrivateIngredient } from "../shared/catalog-privacy.js";
import { annotationSteps, renderQuantitySteps, validateAnnotations } from "../shared/instruction-quantities.js";

const [catalogFile, output] = process.argv.slice(2);
if (!catalogFile || !output || !path.isAbsolute(catalogFile) || !path.isAbsolute(output))
  throw new Error("Använd: node scripts/audit-quantity-round3.js ABSOLUT_KATALOGFIL ABSOLUT_RAPPORTMAPP");
const raw = JSON.parse(await fs.readFile(catalogFile, "utf8")).catalog;
const catalog = publicCatalog(raw);
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-r3-baseline-"));
let previous;
try {
  for (const file of ["shared/quantity-engine.js", "data/quantity-ingredients.json", "data/quantity-annotations.json", "data/quantity-instructions.json"]) {
    const dest = path.join(temp, file);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, execFileSync("git", ["show", "e85f91f:" + file], { maxBuffer: 8e6 }));
  }
  previous = await import(pathToFileURL(path.join(temp, "shared/quantity-engine.js")));
} finally { await fs.rm(temp, { recursive: true, force: true }); }

const portions = [...Array.from({ length: 12 }, (_, i) => i + 1), 24, 50, 100];
const csvRow = values => values.map(v => '"' + String(v ?? "").replaceAll('"', '""') + '"').join(",");
const csv = [csvRow(["recipe_id","recipe_name","ingredient_id","ingredient_name","servings","base","unit","previous","previous_unit","exact","practical","display_sv","display_es","profile","policy","usage","precision","step","absolute_vs_exact","relative_vs_exact","absolute_vs_previous","relative_vs_previous","estimated_reference","warning"])];
const issues = [], recipes = [], examples = [], register = [], staticReview = [];
let calculations = 0, renders = 0, privateLines = 0;
validateAnnotations(catalog, config.annotations);
const sampleIds = new Set(["M001","M002","M007","D001","M004","M006","M013","M024","M048","M053","M003","M039"]);
for (const recipe of catalog.recipes) {
  let refs = 0, incomplete = false;
  for (const [field, version] of [["recipe","full"],["cardRecipe","short"]]) {
    const annotation = config.annotations[recipe.id]?.[version];
    const steps = annotationSteps(recipe, version, annotation);
    if (!steps) throw new Error("Instruktion saknas: " + recipe.id + " " + field);
    for (const language of ["sv", "es"]) {
      const text = steps[0].text[language].replace(/\{q\d+\}/g, "");
      const matches = [...text.matchAll(/\b\d+(?:[,.–-]\d+)?\s*(?:kg|g|dl|ml|msk|tsk|krm|cucharadas?|cucharaditas?)\b/gi)].map(m => m[0]);
      if (matches.length) staticReview.push({ recipe: recipe.id, version, language, matches });
    }
    refs += annotation.spans.length;
    incomplete ||= !annotation.complete;
    for (const n of portions) for (const lang of ["sv","es"]) {
      renderQuantitySteps(recipe, steps, n, lang);
      renders++;
    }
  }
  recipes.push({ id: recipe.id, name: recipe.name, references: refs, status: incomplete ? "Kvalitativ fördelning kvar" : "Granskad" });
  for (const line of recipe.ingredients) for (const l of [line, ...(line.alternatives || []).filter(a=>a.ingredientId)]) {
    if (!Number.isFinite(Number(l.quantity)) || Number(l.quantity) < 0 || !l.unit) continue;
    for (const n of portions) {
      const current = calculateQuantity(l, n, recipe.servings, recipe);
      const original = raw.recipes.find(r => r.id === recipe.id)?.ingredients.find(i => i.ingredientId === l.ingredientId) || l;
      const old = previous.calculateQuantity(original, n, recipe.servings, recipe).practical;
      const p = profileFor(l, recipe);
      const sv = formatKitchenQuantity(current.practical, l.unit, p, "sv");
      const es = formatKitchenQuantity(current.practical, l.unit, p, "es");
      const abs = Math.abs(current.practical - current.exact);
      const rel = current.exact ? abs / current.exact : 0;
      const comparable = original.unit === l.unit;
      const delta = comparable ? Math.abs(current.practical - old) : null;
      const warning = [];
      if (current.exact > 0 && current.practical <= 0) warning.push("positive-to-zero");
      if (rel > .3) warning.push("large-deviation");
      if (sv.includes("+")) warning.push("multiple-measures");
      if (/\d[,.]\d{3,}/.test(sv)) warning.push("precise-decimal");
      if (l.ingredientId === "40" && current.practical % 1) warning.push("partial-egg");
      if (warning.length) issues.push({ recipe: recipe.id, ingredient: l.name, servings:n, warning });
      const row = [recipe.id,recipe.name,l.ingredientId,l.name,n,l.quantity,l.unit,old,original.unit,current.exact,current.practical,sv,es,
        current.profile,p.culinary?.policy,current.usage,current.precisionLevel,current.decision?.step,abs,rel,delta,old && comparable ? delta/old : null,Boolean(l.quantityReference?.estimated || current.estimated),warning.join("|")];
      csv.push(csvRow(row));
      if (sampleIds.has(recipe.id) && [1,3,6,9,12].includes(n) &&
          (["25","29","40","111","140","2","3","1","4","21","26","28"].includes(l.ingredientId)))
        examples.push({ recipe:recipe.id, name:recipe.name, ingredient:l.name, servings:n, unit:l.unit,
          exact:current.exact, previous:old, practical:current.practical, display:sv, policy:p.culinary?.policy || current.profile });
      calculations++;
    }
  }
}
for (const recipe of raw.recipes) privateLines += (recipe.ingredients || []).filter(isPrivateIngredient).length;
for (const i of raw.ingredientOptions) {
  const item = config.culinary.ingredients[i.id];
  if (!item) throw new Error("Köksprofil saknas: " + i.id);
  const visible = catalog.ingredientOptions.find(x => x.id === i.id);
  register.push({ id:i.id, name:visible?.name || "Hushållsspecifik post (skyddad)", ...item });
}
await fs.mkdir(output,{recursive:true});
await fs.writeFile(path.join(output,"JAMFORELSE.csv.gz"),gzipSync(csv.join("\n")+"\n"));
await fs.writeFile(path.join(output,"audit.json"),JSON.stringify({calculations,renders,privateLines,issues,recipes,register,examples,staticReview},null,2)+"\n");
console.log(JSON.stringify({recipes:recipes.length,ingredients:register.length,calculations,renders,privateLines,issues:issues.length}));
