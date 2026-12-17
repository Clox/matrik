import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { calculateQuantity, profileFor, presentation, formatKitchenQuantity, defaultQuantityConfig as config } from "../shared/quantity-engine.js";
import { annotationSteps, renderQuantitySteps, validateAnnotations } from "../shared/instruction-quantities.js";
import copy from "../data/i18n/catalog-es.json" with { type: "json" };

const [catalogFile, output] = process.argv.slice(2);
if (!catalogFile || !output || !path.isAbsolute(catalogFile) || !path.isAbsolute(output))
  throw new Error("Använd: node scripts/audit-quantity-round2.js ABSOLUT_KATALOGFIL ABSOLUT_RAPPORTMAPP");
const catalog = JSON.parse(await fs.readFile(catalogFile, "utf8")).catalog;
if (!catalog?.recipes || !catalog?.ingredientOptions) throw new Error("Ogiltig katalog.");
const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 8e6 });
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-quantity-baseline-"));
let previous;
try {
  await fs.mkdir(path.join(temp, "shared"));
  await fs.mkdir(path.join(temp, "data"));
  await fs.writeFile(path.join(temp, "shared/quantity-engine.js"), git(["show", "00665e9:shared/quantity-engine.js"]));
  await fs.writeFile(path.join(temp, "data/quantity-instructions.json"), git(["show", "00665e9:data/quantity-instructions.json"]));
  previous = await import(pathToFileURL(path.join(temp, "shared/quantity-engine.js")));
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
const preEngine = (line, portions, base) => {
  const n = Number(String(line.quantity).replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return 0;
  if (/fast|person/i.test(line.scaling || "")) return n;
  const result = n * portions / (Number(base) || 4);
  if (/hela/i.test(line.scaling || "") || /upp/i.test(line.rounding || "")) return Math.ceil(result);
  const step = Number(line.rounding);
  const rounded = Number.isFinite(step) && step > 0 ? Math.round(result / step) * step : result;
  return Math.round((rounded + Number.EPSILON) * 100) / 100;
};
const esc = v => '"' + String(v ?? "").replaceAll('"', '""') + '"';
const row = xs => xs.map(esc).join(",");
const csv = [row(["recipe_id","recipe_name","ingredient_id","ingredient_name","servings","base","unit","pre_engine","previous_engine","exact","practical","display","profile","rule","absolute_vs_previous","relative_vs_previous","absolute_vs_pre_engine","relative_vs_pre_engine","warning","alternative","absolute_vs_exact","relative_vs_exact","motivation"])];
const portions = [...Array.from({ length: 12 }, (_, i) => i + 1), 24, 50, 100];
const issues = [], statuses = [], register = [], differences = [];
let calculations = 0, instructionChecks = 0, significant = 0;
validateAnnotations(catalog, config.annotations);
const quantityPattern = /(?<![\w–-])(?:\d+(?:[,.]\d+)?(?:\s*\/\s*\d+)?|en halv|ett halvt|en fjärdedel|två tredjedelar|en tredjedel|två|tre|fyra|en|ett)\s+(?:kg|g|ml|cl|dl|l|liter|msk|tsk|krm|ägg|gul lök|gula lökar|morötter|vitlöksklyftor|gurka|tomater|tomat|citron|skivor|burkar|påsar|klyftor|bananer|äpple|portions|kronor)\b|(?:hälften av|halva |resten av|resterande |återstående |tredjedel(?:en)? av|fjärdedel(?:en)? av|drygt hälften av|hälften av|sista tredjedelen|all mjölk|all grädde)/giu;
for (const recipe of catalog.recipes) {
  const versions = {};
  for (const [field, version] of [["recipe", "full"], ["cardRecipe", "short"]]) {
    const source = recipe[field] || "", spanish = copy[source];
    const annotation = config.annotations?.[recipe.id]?.[version];
    const steps = annotationSteps(recipe, version, annotation);
    const unmatched = [...source.matchAll(quantityPattern)].filter(m =>
      !(annotation?.spans || []).some(s => m.index >= s.sv[0] && m.index < s.sv[1]));
    versions[version] = { references: annotation?.spans.length || 0, unmatched: unmatched.map(m => {
      const start = Math.max(0, m.index - 35), end = Math.min(source.length, m.index + m[0].length + 55);
      return source.slice(start, end).replaceAll("\n", " ");
    }), spanish: Boolean(spanish), valid: Boolean(steps) };
    if (steps) for (const n of portions) for (const lang of ["sv", "es"]) {
      renderQuantitySteps(recipe, steps, n, lang);
      instructionChecks++;
    }
  }
  statuses.push({ id: recipe.id, name: recipe.name, versions });
  for (const line of recipe.ingredients) for (const selected of [line, ...(line.alternatives || []).filter(x => x.ingredientId)]) {
    if (!Number.isFinite(Number(selected.quantity)) || Number(selected.quantity) < 0) continue;
    for (const n of portions) {
      const result = calculateQuantity(selected, n, recipe.servings, recipe, config);
      const old = previous.calculateQuantity(selected, n, recipe.servings, recipe).practical;
      const older = preEngine(selected, n, recipe.servings);
      const abs = Math.abs(result.practical - old), absOld = Math.abs(result.practical - older);
      const rel = old ? abs / Math.abs(old) : null, relOld = older ? absOld / Math.abs(older) : null;
      const warning = [];
      const exactDeviation = Math.abs(result.practical - result.exact);
      const motivation = {
        fixed: "Fast mängd bevaras",
        original: "Grundreceptets mängd bevaras",
        rounded: "Avrundning enligt vald profil och mängdintervall",
        exact: "Exakt mängd bevaras inom profilens regler",
      }[result.rule];
      if (result.exact > 0 && result.practical <= 0) warning.push("positive-to-zero");
      if (result.exact > 0 && Math.abs(result.practical - result.exact) / result.exact > 0.3) warning.push("large-deviation");
      if (rel != null && rel > 0.25 && abs > 0.01) { significant++; differences.push([recipe.id, selected.name, n, rel]); }
      if (!Number.isFinite(result.practical)) throw new Error("Ogiltig mängd " + recipe.id);
      if (warning.length) issues.push({ recipe: recipe.id, ingredient: selected.name, portions: n, warning });
      csv.push(row([recipe.id, recipe.name, selected.ingredientId, selected.name, n, selected.quantity, selected.unit,
        older, old, result.exact, result.practical, formatKitchenQuantity(result.practical, selected.unit, profileFor(selected, recipe)),
        result.profile, result.rule, abs, rel, absOld, relOld, warning.join("|"), selected !== line,
        exactDeviation, result.exact ? exactDeviation / result.exact : null, motivation]));
      calculations++;
    }
  }
}
for (const item of catalog.ingredientOptions) {
  const reviewed = config.ingredientReviews[item.id];
  if (!reviewed) throw new Error("Registerprofil saknas: " + item.id);
  register.push({ id: item.id, name: item.name, ...reviewed });
}
await fs.mkdir(output, { recursive: true });
await fs.writeFile(path.join(output, "JAMFORELSE.csv.gz"), gzipSync(csv.join("\n") + "\n"));
await fs.writeFile(path.join(output, "granskning-data.json"), JSON.stringify({ calculations, instructionChecks, significant, issues, register, recipes: statuses }, null, 2) + "\n");
console.log(JSON.stringify({ recipes: statuses.length, ingredients: register.length, calculations, instructionChecks, significant, warnings: issues.length }));
