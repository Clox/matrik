import { calculateQuantity, defaultQuantityConfig, profileFor, unitMeasure, formatKitchenQuantity } from "./quantity-engine.js";
import { validateQuantityConfig } from "./quantity-validation.js";
import { validateInstructionSets, structuredStepsFor } from "./instruction-quantities.js";
import { ingredientCost } from "./pricing.js";
import { quantityRoles, roleFor, proportionGroups } from "./practical-quantity.js";
import { applyException, qualityFingerprint, validException } from "./quality-exceptions.js";
import ingredientEs from "../data/i18n/ingredients-es.json" with { type: "json" };
import textEs from "../data/i18n/catalog-es.json" with { type: "json" };
import titlesEs from "../data/i18n/recipe-titles-es.json" with { type: "json" };

export const qualityPortions = [1,2,3,4,5,6,7,8,9,10,11,12,24,50,100];
// Only editorial warnings may be waived. Structural errors always need a correction.
const numeric = value => value !== "" && value != null && Number.isFinite(Number(value));
const packageFamilies = new Set(["can", "bag", "packet", "bottle", "carton", "kit"]);
const packSize = value => {
  const m = /^(?:ca\s+)?(\d+(?:[,.]\d+)?)\s*(g|kg|ml|cl|dl|l)$/i.exec(String(value || "").trim());
  return m && Number(m[1].replace(",", ".")) > 0;
};

export function checkIngredient(item, config = defaultQuantityConfig) {
  const issues = [];
  const add = (code, severity, message) => issues.push({ code, severity, message, ingredientId: String(item?.id || "") });
  if (!item || !String(item.name || "").trim()) add("name", "error", "Ingrediensnamn saknas.");
  if (!String(item?.defaultUnit || "").trim()) add("default-unit", "warning", "Standardenhet saknas; kontrollera receptenhet och registrera en naturlig enhet.");
  else if (!unitMeasure(item.defaultUnit)) add("unit", "error", "Okänd standardenhet.");
  if (!config.culinary?.ingredients?.[item?.id]) add("profile-implicit", "warning", "Granska naturlig enhet och mängdprofil; endast automatisk profil finns.");
  if (!String(ingredientEs[item?.id] || item?.nameEs || "").trim()) add("translation", "warning", "Spanskt ingrediensnamn saknas.");
  if (item?.packageSize && !packSize(item.packageSize)) add("package-unknown", "warning", "Förpackningsstorleken behöver en positiv vikt eller volym.");
  const entries = Array.isArray(item?.qualityExceptions) ? item.qualityExceptions : [];
  if (entries.some(e => !validException(e))) add("exception-format", "error", "Ogiltigt kvalitetsundantag.");
  if (!entries.length) return issues;
  const fingerprint = qualityFingerprint("ingredient", item, config);
  return issues.map(i => applyException(i, entries, fingerprint));
}

export function checkRecipe(recipe, options = {}) {
  const config = options.config || defaultQuantityConfig;
  const issues = [];
  const exceptions = Array.isArray(recipe?.qualityExceptions) ? recipe.qualityExceptions : [];
  const fingerprint = exceptions.length ? qualityFingerprint("recipe", recipe, config) : null;
  const add = (code, severity, message, details = {}) => {
    const issue = { code, severity, message, recipeId: recipe?.id || "", ...details };
    issues.push(applyException(issue, exceptions, fingerprint));
  };
  if (exceptions.some(e => !validException(e))) add("exception-format", "error", "Ogiltigt kvalitetsundantag.");
  if (!recipe || !String(recipe.name || "").trim()) add("name", "error", "Receptnamn saknas.");
  if (!titlesEs[recipe?.id]?.[0] && !recipe?.translations?.es?.name)
    add("translation", "warning", "Spanskt receptnamn saknas.");
  if (!Number.isInteger(Number(recipe?.servings)) || Number(recipe.servings) < 1 || Number(recipe.servings) > 100)
    add("servings", "error", "Grundportioner måste vara ett heltal mellan 1 och 100.");
  if (!Array.isArray(recipe?.ingredients) || !recipe.ingredients.length)
    add("ingredients", "error", "Ingredienslista saknas.");
  for (const [field, version] of [["recipe", "full"], ["cardRecipe", "short"]]) {
    const text = recipe?.[field];
    const label = version === "full" ? "utförlig instruktion" : "kort instruktion";
    if (!String(text || "").trim()) add("instruction-text", "warning", "Saknas: " + label);
    else {
      if (!textEs[text] && !recipe?.translations?.es?.[field])
        add("translation", "warning", "Spansk översättning saknas för " + label);
      const steps = structuredStepsFor(recipe, version, config);
      if (!steps && /\b\d+(?:[,.]\d+)?\s*(?:kg|g|ml|dl|msk|tsk|krm)\b/i.test(text))
        add("instruction-text", "warning", "Kontrollera numeriska mängder i " + label + "; använd strukturerade referenser.");
      if (steps) {
        try { validateInstructionSets(recipe, { [version]: steps }); }
        catch (error) { add("instruction-reference", "error", error.message); }
      }
    }
  }
  for (const line of Array.isArray(recipe?.ingredients) ? recipe.ingredients : []) {
    if (!line || typeof line !== "object") {
      add("ingredient", "error", "Ogiltig ingrediensrad.");
      continue;
    }
    const alternatives = Array.isArray(line.alternatives) ? line.alternatives : [];
    if (alternatives.some(a => !a || typeof a !== "object"))
      add("alternative-unstructured", "warning", "Alternativ i fri text behöver granskas och registreras med egen mängd.", { ingredientId: String(line.ingredientId || "") });
    for (const l of [line, ...alternatives.filter(a => a && typeof a === "object")]) {
      const ingredientId = String(l.ingredientId || "");
      const d = { ingredientId };
      if (l.quantityRole && !quantityRoles.includes(l.quantityRole))
        add("quantity-role", "error", "Okänd kulinarisk mängdroll.", d);
      const unit = unitMeasure(l.unit);
      const qualitative = ["Ingen", "Ungefärlig"].includes(l.quantityMode) &&
        l.purchaseMode === "Kontrollera hemma" && String(l.note || l.purchaseNote || "").trim();
      if ((!ingredientId && !options.allowNewIngredients) || !String(l.name || "").trim()) add("ingredient", "error", "Ingrediens-ID eller namn saknas.", d);
      if (!unit && !qualitative) add("unit", "error", "Okänd eller saknad receptenhet.", d);
      if (!numeric(l.quantity) || Number(l.quantity) <= 0) {
        if (!qualitative) add("amount", "error", "Mängden måste vara positiv eller uttryckligen kvalitativ.", d);
        continue;
      }
      if (!unit) continue;
      if (!config.culinary?.ingredients?.[ingredientId])
        add("profile-implicit", "warning", "Ingrediensens mängdprofil behöver granskas.", d);
      if (packageFamilies.has(unit.family) && !packSize(l.packageSize) &&
          !config.culinary?.packages?.some(p => p.ingredientId === ingredientId && p.market === config.culinary.market) &&
          !l.quantityReference?.source)
        add("package-unknown", "warning", "Förpackningens innehåll saknar definierad storlek.", d);
      if (l.packageSize && !packSize(l.packageSize))
        add("package-unknown", "warning", "Förpackningsstorleken kan inte tolkas.", d);
      if (l.quantityReference && (!l.quantityReference.source || l.quantityReference.approved === false))
        add("conversion-unapproved", "warning", "Omräkningsreferensen behöver källa och granskning.", d);
      if ((config.conversions || []).some(c => String(c.ingredientId) === ingredientId &&
          (!c.approved || !String(c.source || "").trim())))
        add("conversion-unapproved", "warning", "Ingrediensens omräkning saknar godkännande eller källa.", d);
      const decimals = (String(l.quantity).replace(",", ".").split(".")[1] || "").length;
      if (decimals > 3) add("precision", "warning", "Granska den höga precisionen i grundmängden.", d);
      const profile = profileFor(l, recipe, config);
      const role = roleFor(l, recipe, profile.culinary?.policy, config.practicalModel);
      // Independent checks of source quantities do not silently rewrite the base recipe.
      const base = Number(l.quantity) * unit.factor;
      const family = unit.family;
      // Whole grams and natural spoon fractions are easy to measure. A
      // multiple of five grams alone is not evidence of an awkward amount.
      const fractionalMainWeight = family === "mass" && base >= 100 && base < 2000 &&
        Math.abs(base - Math.round(base)) > 1e-8 && ["main","produce","side"].includes(role.role);
      const awkwardVolume = family === "volume" && base >= 25 && base < 1000 &&
        Math.abs(base / 2.5 - Math.round(base / 2.5)) < 1e-8 &&
        Math.abs(base / 5 - Math.round(base / 5)) > 1e-8 &&
        !["msk","tsk","krm"].includes(String(l.unit).toLowerCase());
      if (fractionalMainWeight || awkwardVolume)
        add("base-measure", "warning", "Granska om grundmängden kan anges med ett enklare köksmått.", d);
      if (role.source === "conservative" && l.quantityRole)
        add("role-context", "warning", "Granska ingrediensens kulinariska roll.", d);
      let previous = 0;
      for (const servings of qualityPortions) {
        if (!(Number(recipe.servings) > 0)) break;
        const q = calculateQuantity(l, servings, recipe.servings, recipe, config);
        if (q.practical + 1e-8 < previous)
          add("scale-step", "warning", "Mängden minskar vid " + servings + " portioner.", { ...d, servings });
        previous = q.practical;
        if (q.exact > 0 && !(q.practical > 0)) {
          add("scaled-zero", "error", "Positiv mängd försvinner vid skalning.", { ...d, servings }); break;
        }
        const shown = formatKitchenQuantity(q.practical, l.unit, profile);
        if ((/\d[,.]\d{3,}/.test(shown) || (unit.family === "count" && q.practical % 1 && /hela/i.test(l.scaling || ""))) &&
            servings === Number(recipe.servings))
          add("awkward", "warning", "Grundmängden är svår att mäta praktiskt: " + shown, d);
        if (/\d[,.]\d{3,}/.test(shown) && servings !== Number(recipe.servings)) {
          add("scaled-awkward", "warning", "Svårmätt mängd vid " + servings + " portioner: " + shown, d); break;
        }
      }
      if (options.prices && l.purchaseMode !== "Utelämna" && !qualitative) {
        const cost = ingredientCost(options.prices[ingredientId], Number(l.quantity), l.unit, ingredientId, undefined, { basis: l.quantityBasis });
        if (cost.status !== "priced") add("price-missing", "warning", "Kostnad kan inte beräknas: " + cost.status, d);
      }
    }
  }
  if (Array.isArray(recipe?.ingredients) && Number(recipe.servings) > 0) {
    for (const group of proportionGroups(recipe, config.practicalModel)) {
      const pair = group.ids.map(id => recipe.ingredients.find(l => String(l.ingredientId) === String(id)));
      if (pair.some(l => !l)) continue;
      for (const servings of [1,3,6,12,24,50,100]) {
        const quantities = pair.map(l => calculateQuantity(l, servings, recipe.servings, recipe, config));
        if (quantities.some(q => !(q.exact > 0 && q.practical > 0))) continue;
        const ratio = (quantities[0].practical / quantities[0].exact) /
          (quantities[1].practical / quantities[1].exact);
        if (Math.abs(ratio - 1) > group.tolerance + 1e-8) {
          add("proportion", "warning", "Proportionen behöver granskas: " + group.label,
            { ingredientId: String(group.ids[0]), servings }); break;
        }
      }
    }
  }
  return issues;
}

export function checkCatalog(catalog, options = {}) {
  const config = options.config || defaultQuantityConfig;
  return {
    configErrors: validateQuantityConfig(config),
    ingredients: (catalog.ingredientOptions || []).flatMap(i => checkIngredient(i, config)),
    recipes: (catalog.recipes || []).flatMap(r => checkRecipe(r, { ...options, prices: options.prices ?? catalog.prices })),
  };
}

// Publication checks changed records. A full catalogue audit remains available
// separately for historical records.
export function checkChangedCatalog(catalog, previous, config = defaultQuantityConfig) {
  const recipes = new Map((previous?.recipes || []).map(r => [r.id, r.revision]));
  const ingredients = new Map((previous?.ingredientOptions || []).map(i => [i.id, JSON.stringify(i)]));
  const recipeChanged = r => !r.revision || recipes.get(r.id) !== r.revision;
  const ingredientChanged = i => ingredients.get(i.id) !== JSON.stringify(i);
  return [
    ...(catalog.recipes || []).flatMap(r => recipeChanged(r)
      ? checkRecipe(r, { config, prices: catalog.prices })
      : r.qualityExceptions?.length ? checkRecipe(r, { config }).filter(i => i.staleException) : []),
    ...(catalog.ingredientOptions || []).flatMap(i => ingredientChanged(i)
      ? checkIngredient(i, config)
      : i.qualityExceptions?.length ? checkIngredient(i, config).filter(x => x.staleException) : []),
  ];
}
