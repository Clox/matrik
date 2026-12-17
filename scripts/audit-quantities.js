import fs from "node:fs/promises";
import path from "node:path";
import {
  calculateQuantity,
  profileFor,
  measure,
  defaultQuantityConfig,
} from "../shared/quantity-engine.js";
const [input, output] = process.argv.slice(2);
if (!input || !output || !path.isAbsolute(input) || !path.isAbsolute(output))
  throw new Error(
    "Använd: node scripts/audit-quantities.js ABSOLUT_KATALOGFIL ABSOLUT_RAPPORTMAPP",
  );
const data = JSON.parse(await fs.readFile(input, "utf8"));
const catalog = data.catalog || data;
const oldQuantity = (line, servings, base) => {
  const n = Number(String(line.quantity).replace(",", ".")) || 0;
  if (/fast|person/i.test(line.scaling || "")) return n;
  const result = (n * servings) / (Number(base) || 4);
  if (/hela/i.test(line.scaling || "") || /upp/i.test(line.rounding || ""))
    return Math.ceil(result);
  const step = Number(line.rounding);
  return (
    Math.round((step > 0 ? Math.round(result / step) * step : result) * 100) /
    100
  );
};
const usage = new Map(),
  differences = [];
let examined = 0;
for (const recipe of catalog.recipes) {
  let changed = 0,
    significant = 0;
  for (const line of recipe.ingredients) {
    for (const l of [
      line,
      ...(line.alternatives || []).filter((x) => x.ingredientId),
    ]) {
      const row = usage.get(l.ingredientId) || {
        units: new Set(),
        recipes: new Set(),
        profiles: new Set(),
      };
      row.units.add(l.unit || "–");
      row.recipes.add(recipe.id);
      row.profiles.add(profileFor(l, recipe).id);
      usage.set(l.ingredientId, row);
    }
    for (const servings of [3, 6, 9]) {
      examined++;
      const before = oldQuantity(line, servings, recipe.servings);
      const after = calculateQuantity(
        line,
        servings,
        recipe.servings,
        recipe,
      ).practical;
      if (Math.abs(before - after) > 1e-8) changed++;
      if (Math.abs(before - after) > Math.max(0.01, Math.abs(before) * 0.02))
        significant++;
    }
  }
  differences.push(`| ${recipe.id} | ${changed} | ${significant} |`);
}
const rows = [],
  review = [];
for (const item of catalog.ingredientOptions) {
  const u = usage.get(item.id),
    units = [...(u?.units || [])],
    families = new Set(units.map((x) => measure(x).family));
  const assigned = defaultQuantityConfig.ingredients[item.id] || "Automatisk";
  const flags = [];
  if (families.size > 1) flags.push("Flera enhetsfamiljer");
  if (!item.defaultUnit) flags.push("Granska enhet");
  if (units.some((x) => measure(x).family.startsWith("unit:")))
    flags.push("Okänd enhet");
  if (flags.length)
    review.push(
      `| ${item.id} | ${item.name} | ${units.join(", ") || "–"} | ${flags.join("; ")} |`,
    );
  rows.push(
    `| ${item.id} | ${item.name} | ${assigned} | ${units.join(", ") || "–"} | ${u?.recipes.size || 0} |`,
  );
}
await fs.mkdir(output, { recursive: true });
await fs.writeFile(
  path.join(output, "REGISTER.md"),
  `# Mängdprofiler i registret

${catalog.ingredientOptions.length} ingredienser och ${catalog.recipes.length} recept granskades. Automatisk profil väljer vikt, vätska eller exakt mängd efter enhet. Tilldelade profiler används endast för kompatibla enheter. ID:n har bevarats.

| ID | Ingrediens | Tilldelning | Receptenheter | Recept |
| --- | --- | --- | --- | ---: |
${rows.join("\n")}

## Kräver granskning

Ingen generell vikt per styck eller volym per förpackning har antagits.

| ID | Ingrediens | Enheter | Fråga |
| --- | --- | --- | --- |
${review.join("\n")}
`,
);
await fs.writeFile(
  path.join(output, "JAMFORELSE.md"),
  `# Jämförelse med tidigare skalning

${examined} beräkningar för 3, 6 och 9 portioner. Tabellen räknar ändrade radresultat och de där skillnaden överstiger 0,01 enheter och 2 procent av tidigare värde. Resultaten omfattar praktisk mängd, inte inköpsavrundning. Fasta mängder bevaras.

| Recept | Ändrade | Betydande |
| --- | ---: | ---: |
${differences.join("\n")}
`,
);
console.log(
  `${catalog.ingredientOptions.length} ingredienser, ${catalog.recipes.length} recept, ${examined} beräkningar, ${review.length} registerfrågor.`,
);
