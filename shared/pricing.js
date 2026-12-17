import {
  canToggleIngredient,
  lineKey,
  scaledAmount,
  selectedIngredient,
  shoppingIngredientId,
  remainingPurchase,
} from "./shopping-list.js";
import seedMeasures from "../data/price-measures.json" with { type: "json" };

export { unitMeasure } from "./quantity-engine.js";
import { unitMeasure, quantityConfig, convertQuantity, purchaseQuantity } from "./quantity-engine.js";
import { packageGrams } from "./culinary-quantity.js";
// Existing ingredient-specific price estimates remain available.
export const ingredientMeasures = seedMeasures;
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
  options = {},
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
  let estimatedConversion = false;
  const pkg = (quantityConfig().culinary?.packages || []).find(p =>
    p.ingredientId === String(ingredientId) && p.kind === "product" &&
    p.source === reference.url && p.market === quantityConfig().culinary.market);
  const basis = options.basis || "net";
  if (pkg && usedUnit.family === "mass") {
    const usedG = packageGrams(pkg, basis);
    const pricedG = packageGrams(pkg, pkg.pricedBasis || "net");
    const isPack = ["bag", "can", "packet", "kit", "bottle", "carton"].includes(pricedUnit.family);
    const isWeight = pricedUnit.family === "mass" &&
      Math.abs(Number(reference.amount) * pricedUnit.factor - pricedG) < 1e-8;
    if (usedG && pricedG && (isPack || isWeight)) {
      const pricePerPackage = isPack ? Number(reference.price) / Number(reference.amount) :
        Number(reference.price);
      return { status: "priced", amount: baseAmount / usedG * pricePerPackage };
    }
  }
  if (usedUnit.family !== pricedUnit.family) {
    // A package weight belongs to the priced product, never to the ingredient
    // in general. The seed remains available when a published price file is used.
    const pack = measures[ingredientId]?.pricePackage || seedMeasures[ingredientId]?.pricePackage;
    if (pack && reference.url === pack.url && reference.unit === pack.unit &&
        usedUnit.family === "mass" && Number(pack.grams) > 0)
      return { status: "priced", amount: baseAmount / pack.grams * Number(reference.price) / Number(reference.amount) };
    const explicit = quantityConfig().conversions.find(c=>c.ingredientId===ingredientId && c.approved && c.source &&
      ((unitMeasure(c.from)?.family===usedUnit.family && unitMeasure(c.to)?.family===pricedUnit.family) ||
       (unitMeasure(c.to)?.family===usedUnit.family && unitMeasure(c.from)?.family===pricedUnit.family)));
    if (explicit) {
      const converted=convertQuantity(amount,unit,reference.unit,explicit);
      if (converted!=null) return {status:"priced",amount:converted*pricedUnit.factor*perBase,estimated:explicit.kind==="estimated"};
    }
    if (ingredientId === "14" && pricedUnit.family === "bag")
      return { status: "conversion-needed" };
    const rates = measures[ingredientId]?.rates;
    const usedRate = Number(rates?.[usedUnit.family]);
    const pricedRate = Number(rates?.[pricedUnit.family]);
    if (!(usedRate > 0) || !(pricedRate > 0))
      return { status: "conversion-needed" };
    baseAmount *= usedRate / pricedRate;
    estimatedConversion = true;
  }
  return { status: "priced", amount: baseAmount * perBase, ...(estimatedConversion ? {estimated:true} : {}) };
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
    const amount = scaledAmount(selected, count, recipe.servings, recipe);
    const result =
      selected.packageSizeUnknown || selected.quantity === "" || selected.quantity == null
        ? { status: "quantity-needed" }
        : ingredientCost(
            prices[ingredientId],
            amount,
            selected.unit,
            ingredientId,
            measures,
            { basis: selected.quantityBasis },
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

// Each entry carries the remaining need after inventory and prior purchases.
export function purchaseCost(entries, prices={}, measures=ingredientMeasures) {
  let known=0;
  const gaps=[];
  for (const {item,remaining} of entries) {
    if (remaining===0) continue;
    if (remaining==null || item.checkOnly) { gaps.push({name:item.name,status:"quantity-needed"}); continue; }
    let amount=remainingPurchase(item,remaining);
    const pack=item.packages && /^(?:ca\s+)?(\d+(?:[,.]\d+)?)\s*([a-zåäö]+)$/i.exec(item.packages.size);
    if (pack) {
      const size=convertQuantity(Number(pack[1].replace(",",".")),pack[2],item.unit);
      if (size>0) amount=Math.ceil(amount/size-1e-10)*size;
    }
    const result=ingredientCost(prices[item.ingredientId],amount,item.unit,item.ingredientId,measures,
      { basis: item.commercialPackage?.basis || item.sources?.[0]?.basis });
    if (result.status==="priced") known+=result.amount;
    else gaps.push({name:item.name,status:result.status});
  }
  return {known,complete:gaps.length===0,gaps};
}
