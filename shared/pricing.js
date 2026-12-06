import {
  canToggleIngredient,
  lineKey,
  scaledAmount,
  selectedIngredient,
  shoppingIngredientId,
} from "./shopping-list.js";

const units = {
  g: ["mass", 1],
  kg: ["mass", 1000],
  ml: ["volume", 1],
  cl: ["volume", 10],
  dl: ["volume", 100],
  l: ["volume", 1000],
  tsk: ["volume", 5],
  msk: ["volume", 15],
  krm: ["volume", 1],
  st: ["count", 1],
  styck: ["count", 1],
  skivor: ["slice", 1],
  skiva: ["slice", 1],
  klyftor: ["clove", 1],
  klyfta: ["clove", 1],
  burkar: ["can", 1],
  burk: ["can", 1],
  påse: ["bag", 1],
  påsar: ["bag", 1],
  kit: ["kit", 1],
};
// Ingredient-specific approximations from https://www.ica.se/artikel/omvandlingstabell/
// Keys are stable Matrik ingredient IDs. No generic mass/volume conversion exists.
export const ingredientMeasures = {
  3: { gramsPerPiece: 55 },
  13: { gramsPerPiece: 170 },
  9: { gramsPerMl: 0.44 },
  22: { gramsPerPiece: 65 },
  25: { gramsPerMl: 0.6 },
  23: { gramsPerClove: 4 },
  24: { gramsPerMl: 1 },
  34: { gramsPerPiece: 125 },
  37: { gramsPerMl: 0.4 },
  38: { gramsPerMl: 0.5 },
  44: { gramsPerMl: 0.1 },
  47: { gramsPerMl: 0.95 },
  65: { gramsPerMl: 0.2 },
  78: { gramsPerMl: 0.68 },
  112: { gramsPerMl: 0.85 },
  113: { gramsPerMl: 0.4 },
  114: { gramsPerMl: 0.6 },
  118: { gramsPerMl: 1 },
  123: { gramsPerMl: 0.35 },
  124: { gramsPerMl: 0.37 },
  131: { gramsPerMl: 0.52 },
  135: { gramsPerMl: 0.8 },
  170: { gramsPerMl: 1.4 },
  185: { gramsPerMl: 0.6 },
  186: { gramsPerMl: 1 },
  8: { gramsPerMl: 1.25 },
  101: { gramsPerMl: 0.5 },
};
export function unitMeasure(unit) {
  const key = String(unit || "")
    .trim()
    .toLowerCase();
  const known = units[key];
  return known ? { family: known[0], factor: known[1] } : null;
}
export function pricePerBase(reference) {
  const price = Number(reference?.price);
  const amount = Number(reference?.amount);
  const unit = unitMeasure(reference?.unit);
  return Number.isFinite(price) &&
    price >= 0 &&
    Number.isFinite(amount) &&
    amount > 0 &&
    unit
    ? price / (amount * unit.factor)
    : null;
}
export function ingredientCost(reference, amount, unit, ingredientId = "") {
  if (!reference) return { status: "missing-price" };
  const perBase = pricePerBase(reference);
  const pricedUnit = unitMeasure(reference.unit);
  const usedUnit = unitMeasure(unit);
  if (perBase === null || !pricedUnit) return { status: "invalid-price" };
  if (!Number.isFinite(Number(amount)) || Number(amount) < 0)
    return { status: "quantity-needed" };
  if (!usedUnit) return { status: "conversion-needed" };
  let baseAmount = Number(amount) * usedUnit.factor;
  if (usedUnit.family !== pricedUnit.family) {
    const specific = ingredientMeasures[ingredientId];
    if (pricedUnit.family !== "mass" || !specific)
      return { status: "conversion-needed" };
    if (usedUnit.family === "volume" && specific.gramsPerMl)
      baseAmount *= specific.gramsPerMl;
    else if (usedUnit.family === "count" && specific.gramsPerPiece)
      baseAmount *= specific.gramsPerPiece;
    else if (usedUnit.family === "clove" && specific.gramsPerClove)
      baseAmount *= specific.gramsPerClove;
    else return { status: "conversion-needed" };
  }
  return { status: "priced", amount: baseAmount * perBase };
}
export function recipeCost(recipe, servings, prices = {}, choices = null) {
  const count = Number(servings);
  if (!Number.isInteger(count) || count < 1 || count > 100) return null;
  let known = 0;
  const gaps = [];
  for (const [index, line] of (recipe.ingredients || []).entries()) {
    const choice = choices?.[lineKey(line, index)] || {};
    const included = choices
      ? !canToggleIngredient(recipe, line) || (choice.included ?? line.required)
      : line.required || !canToggleIngredient(recipe, line);
    if (!included) continue;
    const selected = selectedIngredient(line, choice);
    const ingredientId = shoppingIngredientId(recipe, line, selected);
    const amount = scaledAmount(selected, count, recipe.servings);
    const result =
      selected.quantity === "" || selected.quantity == null
        ? { status: "quantity-needed" }
        : ingredientCost(
            prices[ingredientId],
            amount,
            selected.unit,
            ingredientId,
          );
    if (result.status === "priced") known += result.amount;
    else
      gaps.push({ ingredientId, name: selected.name, status: result.status });
  }
  return {
    known,
    perPortion: known / count,
    servings: count,
    complete: gaps.length === 0,
    gaps,
  };
}
export function planCost(entries, recipes, prices = {}) {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  let known = 0,
    portions = 0;
  const gaps = [];
  for (const entry of entries) {
    const recipe = byId.get(entry.recipeId);
    if (!recipe) {
      gaps.push({ recipeId: entry.recipeId, status: "missing-recipe" });
      continue;
    }
    const cost = recipeCost(
      recipe,
      entry.servings,
      prices,
      entry.choices || {},
    );
    if (!cost) {
      gaps.push({ recipeId: entry.recipeId, status: "invalid-servings" });
      continue;
    }
    known += cost.known;
    portions += cost.servings;
    gaps.push(...cost.gaps.map((gap) => ({ ...gap, recipeId: recipe.id })));
  }
  return {
    known,
    portions,
    meals: entries.length,
    complete: gaps.length === 0,
    gaps,
    perPortion: portions ? known / portions : null,
  };
}
export const roundedKronor = (value) =>
  new Intl.NumberFormat("sv-SE", {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
