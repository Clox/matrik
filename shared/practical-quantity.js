// Culinary decisions use base units. Formatting and purchasing remain separate.
const epsilon = 1e-8;
export const quantityRoles = [
  "main", "produce", "side", "garnish", "seasoning", "salt", "liquid", "binder",
  "structure", "fryingFat", "fat", "leavening", "whole", "wholeFlexible", "fixed", "precise",
];
export const roleLabels = {
  main:"Huvudingrediens", produce:"Grönsak eller frukt", side:"Tillbehör", garnish:"Garnering",
  seasoning:"Smaksättning", salt:"Salt", liquid:"Vätska för konsistens", binder:"Bindemedel",
  structure:"Strukturbildande", fryingFat:"Stekfett", fat:"Fett i receptet", leavening:"Jäsmedel",
  whole:"Hela portioner", wholeFlexible:"Delbart stycke", fixed:"Fast mängd", precise:"Precisionskänslig",
};
const policyRoles = {
  weightLoose: "main", weightNormal: "main", weightPrecise: "precise",
  dry: "binder", dryPrecise: "structure", liquid: "liquid", fryingFat: "fryingFat",
  fatPrecise: "fat", spice: "seasoning", spicePrecise: "precise",
  egg: "wholeFlexible", eggPrecise: "structure", package: "main",
  riceVolume: "side", countHalf: "wholeFlexible", countProduce: "wholeFlexible",
  countWhole: "whole", leaf: "whole",
};
export function roleFor(line, recipe, policy, model) {
  const key = `${recipe?.id || ""}:${line.ingredientId || ""}`;
  const override = model?.roleOverrides?.[key];
  if (quantityRoles.includes(override?.role)) return { role: override.role, source: "override", reason: override.reason };
  const declared = line.quantityRole || recipe?.quantityRole;
  if (quantityRoles.includes(declared)) return { role: declared, source: "declared" };
  const ingredientRole = model?.ingredientRoles?.[String(line.ingredientId)];
  if (quantityRoles.includes(ingredientRole)) return { role: ingredientRole, source: "ingredient" };
  const name = String(line.name || "").toLowerCase();
  const dish = String(recipe?.name || "").toLowerCase();
  if (/^salt$|^(?:fint|grovt|havssalt|flingsalt|bordssalt|koksalt)(?:\s|$)/.test(name)) {
    const context = String(recipe?.recipe || "").toLowerCase();
    const sensitive = /konserver|inlägg|ferment|mjölksyr|rimma|rimmad|saltlag|saltning|surdeg|jäsa|jäsning|brödbak/.test(dish + " " + context) ||
      /\b(?:bröd|brödet|deg|degen|jäst)\b/.test(dish) ||
      recipe?.quantityUsage === "preservation" || recipe?.quantityUsage === "fermentation";
    return { role: sensitive ? "precise" : "salt", source: sensitive ? "context" : "ingredient" };
  }
  if (/bakpulver|bikarbonat|jäst|jässt|gelatin/.test(name)) return { role: "leavening", source: "ingredient" };
  if (policy === "egg" && /köttbull|biff|färslimpa|bind/.test(dish)) return { role: "binder", source: "context" };
  if (policy === "egg" && !/kokt|stekt ägg|ägg till frukost/.test(dish)) return { role: "precise", source: "conservative" };
  const baking = /kaka|muffins|bakverk|bröd|deg|smet|pannkak|våffl|paj|pizza/.test(dish) ||
    recipe?.quantityUsage === "baking";
  if (baking && /vetemjöl|rågmjöl|mjölk|strösocker|socker|ströbröd|ägg/.test(name))
    return { role: "structure", source: "context" };
  if (baking && /smör|rapsolja|matolja/.test(name)) return { role: "fat", source: "context" };
  if (/tacokrydda/.test(name)) return { role: "seasoning", source: "ingredient" };
  if (policy === "liquid" && /soja|senap|vinäger/.test(name)) return { role: "seasoning", source: "ingredient" };
  if (policy === "liquid" && /mjölk|grädde|gräddfil|yoghurt|majonnäs|kokosmjölk/.test(name) &&
      /kaka|bakverk|muffins|bröd|smet/.test(dish)) return { role: "structure", source: "context" };
  return { role: policyRoles[policy] || "precise", source: policy ? "profile" : "conservative" };
}
const tidy = x => Number(x.toPrecision(12));
export function rankQuantity(exact, family, role, model) {
  const grid = model?.grids?.[["slice", "clove"].includes(family) ? "count" : family];
  const budget = model?.roles?.[role];
  if (!(exact > 0) || !grid || !budget) return { amount: exact, candidates: [], rule: "exact" };
  const f = ["slice", "clove"].includes(family) ? "count" : family;
  const maximumRelative = Math.max(budget.relative, budget.overRelative || 0, budget.underRelative || 0,
    exact <= (budget.tinyBelow || 0) ? budget.tinyRelative || 0 : 0);
  const cap = Math.min(budget.absolute[f] ?? 0, exact * maximumRelative);
  const values = new Map();
  function add(value, cost, step) {
    value = tidy(value);
    const candidateStep = budget.candidateStep?.[f];
    const stepAbove = budget.candidateStepAbove?.[f] ?? budget.overAbsolute?.[f];
    if (step !== null && candidateStep && stepAbove != null && value < exact && exact - value > stepAbove + epsilon &&
        Math.abs(value / candidateStep - Math.round(value / candidateStep)) > epsilon) return;
    const normalRelative = value > exact ? budget.overRelative ?? budget.relative : budget.underRelative ?? budget.relative;
    const relative = exact <= (budget.tinyBelow || 0) ? budget.tinyRelative ?? normalRelative : normalRelative;
    const absolute = (value > exact ? budget.overAbsolute : budget.underAbsolute)?.[f] ?? budget.absolute[f] ?? 0;
    const allowed = Math.min(absolute, exact * relative);
    if (!(value > 0) || Math.abs(value - exact) > allowed + epsilon * Math.max(1, exact)) return;
    if (role === "whole" && Math.abs(value - Math.round(value)) > epsilon && step !== null) return;
    const previous = values.get(value);
    if (!previous || cost < previous.cost) values.set(value, { value, cost, step });
  }
  add(exact, model.exactCost, null);
  for (const [step, cost, maximum = Infinity] of grid) {
    if (role === "whole" && f === "count" && step !== 1) continue;
    const n = exact / step;
    const lower = Math.floor(n + epsilon) * step, upper = Math.ceil(n - epsilon) * step;
    if (lower <= maximum) add(lower, cost, step);
    if (upper <= maximum) add(upper, cost, step);
  }
  const weight = f === "count" ? model.countErrorWeight : model.errorWeight;
  const candidates = [...values.values()].map(c => ({ ...c,
    absolute: Math.abs(c.value - exact), relative: Math.abs(c.value - exact) / exact,
    score: c.cost + weight * Math.abs(c.value - exact) / exact,
  })).sort((a,b) => a.score - b.score || a.absolute - b.absolute || (role === "whole" ? b.value - a.value : a.value - b.value));
  const best = candidates[0];
  return { amount: best.value, rule: Math.abs(best.value - exact) < epsilon ? "exact" : "rounded",
    absolute: best.absolute, relative: best.relative, step: best.step, score: best.score,
    cap, candidates: [...candidates.slice(0, 8), ...(!candidates.slice(0, 8).some(c => Math.abs(c.value - exact) < epsilon)
      ? candidates.filter(c => Math.abs(c.value - exact) < epsilon) : [])] };
}

// Groups use ingredient identities for explicit rules and narrowly recognized pairs
// for common preparations. No inferred group is created without both members.
export function proportionGroups(recipe, model) {
  const lines = recipe?.ingredients || [];
  const explicit = model?.ratioGroups?.[recipe?.id];
  if (Array.isArray(explicit)) return explicit;
  const named = re => lines.filter(l => re.test(String(l.name || "").toLowerCase()));
  const one = re => { const matches = named(re); return matches.length === 1 ? String(matches[0].ingredientId) : null; };
  const pairs = [];
  const add = (a,b,tolerance,label) => { if (a && b && a !== b) pairs.push({ ids: [a,b], tolerance, label }); };
  add(one(/ströbröd/), one(/^mjölk$/), 0.12, "ströbröd och mjölk");
  add(one(/köttfärs/), one(/tacokrydda/), 0.12, "färs och tacokrydda");
  if (/risotto|risrätt|kokt ris|sushiris/.test(String(recipe?.name || "").toLowerCase()))
    add(one(/^(basmati|jasmin|långkornigt|fullkorns)?\s*ris$/), one(/^vatten$/), 0.05, "ris och kokvätska");
  if (/kaka|muffins|bakverk|bröd|smet/.test(String(recipe?.name || "").toLowerCase())) {
    const flour = one(/^(vetemjöl|mjöl|mjölmix)$/);
    add(flour, one(/^(mjölk|vatten|grädde)$/), 0.04, "mjöl och vätska");
    add(flour, one(/^ägg$/), 0.04, "mjöl och ägg");
    add(flour, one(/^(smör|rapsolja|olja)$/), 0.04, "mjöl och fett");
  }
  add(one(/koncentrat/), one(/^vatten$/), 0.05, "koncentrat och vatten");
  return pairs;
}
// A bounded search evaluates all connected relationships in a stable order.
// Each row has an exact fallback, and a relation never licenses an unsafe row.
export function coordinateQuantities(rows, groups, model) {
  let beam = [{ choices: {}, score: 0, errors: [] }];
  for (const id of Object.keys(rows).sort()) {
    const row = rows[id];
    const candidates = row.candidates?.length ? row.candidates :
      [{ value: row.practical, score: 0 }];
    const next = [];
    for (const state of beam) for (const candidate of candidates) {
      const choices = { ...state.choices, [id]: candidate };
      let score = state.score + candidate.score;
      const errors = [...state.errors];
      let valid = true;
      for (const group of groups) {
        const [a,b] = group.ids || [];
        if (a !== id && b !== id || !choices[a] || !choices[b]) continue;
        const x = rows[a]?.exact, y = rows[b]?.exact;
        if (!(x > 0 && y > 0 && choices[b].value > 0)) continue;
        const error = Math.abs((choices[a].value / x) / (choices[b].value / y) - 1);
        if (error > group.tolerance + epsilon) { valid = false; break; }
        score += model.ratioWeight * error;
        errors.push({ label: group.label || "", error, tolerance: group.tolerance });
      }
      if (valid) next.push({ choices, score, errors });
    }
    beam = next.sort((a,b) => a.score - b.score).slice(0, 40);
    if (!beam.length) return null;
  }
  return beam[0] || null;
}
