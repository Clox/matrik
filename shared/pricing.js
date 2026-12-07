import {
  canToggleIngredient,
  lineKey,
  scaledAmount,
  selectedIngredient,
  shoppingIngredientId,
} from "./shopping-list.js";
import seedMeasures from "../data/price-measures.json" with { type: "json" };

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
export const ingredientMeasures = seedMeasures;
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
export function ingredientCost(
  reference,
  amount,
  unit,
  ingredientId = "",
  measures = ingredientMeasures,
) {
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
    const rates = measures[ingredientId]?.rates;
    const usedRate = Number(rates?.[usedUnit.family]);
    const pricedRate = Number(rates?.[pricedUnit.family]);
    if (!(usedRate > 0) || !(pricedRate > 0))
      return { status: "conversion-needed" };
    baseAmount *= usedRate / pricedRate;
  }
  return { status: "priced", amount: baseAmount * perBase };
}
export function recipeCost(
  recipe,
  servings,
  prices = {},
  choices = null,
  measures = ingredientMeasures,
) {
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
            measures,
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
export function planCost(
  entries,
  recipes,
  prices = {},
  measures = ingredientMeasures,
) {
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
      measures,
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
