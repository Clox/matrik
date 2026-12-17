import test from "node:test";
import assert from "node:assert/strict";
import { applyEditorialReview } from "../shared/editorial-review.js";
import plan from "../data/editorial-v5-review.json" with { type: "json" };
import translations from "../data/i18n/catalog-es.json" with { type: "json" };
import annotations from "../data/quantity-annotations.json" with { type: "json" };
import { calculateQuantity, purchaseQuantity } from "../shared/quantity-engine.js";
import { annotationSteps } from "../shared/instruction-quantities.js";

function fixture() {
  const recipes = new Map();
  for (const edit of plan.recipes) {
    if (!recipes.has(edit.recipe)) recipes.set(edit.recipe, { id: edit.recipe, ingredients: [] });
    const lines = recipes.get(edit.recipe).ingredients;
    const existing = lines.find(line => line.ingredientId === edit.ingredient);
    if (existing) Object.assign(existing, edit.before);
    else lines.push({ ingredientId: edit.ingredient, ...edit.before });
  }
  for (const edit of plan.textChanges) {
    if (!recipes.has(edit.recipe)) recipes.set(edit.recipe, { id: edit.recipe, ingredients: [] });
    for (const field of edit.fields) recipes.get(edit.recipe)[field] = edit.from;
  }
  return { recipes: [...recipes.values()], ingredientOptions: Object.keys(plan.defaultUnits).map(id => ({ id, defaultUnit: "" })) };
}
test("granskningen är källskyddad och kan upprepas utan fler ändringar", () => {
  const original = fixture(), snapshot = structuredClone(original);
  const first = applyEditorialReview(original, plan);
  assert.deepEqual(original, snapshot);
  assert.equal(first.changes.length, 28);
  assert.equal(applyEditorialReview(first.catalog, plan).changes.length, 0);
  const changed = fixture();
  changed.recipes[0].ingredients[0].quantity = 999;
  assert.throws(() => applyEditorialReview(changed, plan), /har ändrats/);
});
test("ändrade instruktioner har giltig svensk och spansk referens", () => {
  for (const id of ["M007","M014"]) for (const version of ["full","short"]) {
    const a = annotations[id][version];
    const sv = Object.keys(translations).find(key => annotationSteps(
      { recipe:key, cardRecipe:key }, version, a));
    assert.ok(sv, id + "/" + version);
  }
});

test("delbart förpackningsinnehåll skiljs från hela inköpsförpackningar", () => {
  const line = { ingredientId:"92", name:"Kidneybönor", quantity:2, unit:"burkar", scaling:"Proportionell" };
  assert.equal(calculateQuantity(line, 1, 4, { id:"M031" }).practical, 0.5);
  assert.equal(purchaseQuantity(0.5, "burkar"), 1);
});

test("buljongens delbara tärningar behåller förhållandet till vattnet", () => {
  const recipe = { id:"M049", ingredients:[
    { ingredientId:"163", name:"Grönsaksbuljongtärningar", quantity:2, unit:"st" },
    { ingredientId:"119", name:"Kallt vatten", quantity:8, unit:"dl" }
  ] };
  const stock = calculateQuantity(recipe.ingredients[0], 9, 4, recipe);
  const water = calculateQuantity(recipe.ingredients[1], 9, 4, recipe);
  assert.equal(stock.practical, 4.5);
  assert.equal(water.practical, 18);
  assert.equal(stock.roleSource, "override");
});

test("tacokryddans receptroll skyddar relationen till färsen", () => {
  const recipe = { id:"M007", ingredients:[
    { ingredientId:"14", name:"Tacokrydda", quantity:28, unit:"g" },
    { ingredientId:"21", name:"Köttfärs", quantity:500, unit:"g" }
  ] };
  const spice = calculateQuantity(recipe.ingredients[0], 9, 4, recipe);
  const meat = calculateQuantity(recipe.ingredients[1], 9, 4, recipe);
  assert.equal(spice.roleSource, "override");
  assert.ok(Math.abs((spice.practical / spice.exact) / (meat.practical / meat.exact) - 1) <= 0.12);
});

test("instruktionernas styckemått böjs efter mängden på båda språken", async () => {
  const { formatKitchenQuantity } = await import("../shared/quantity-engine.js");
  assert.equal(formatKitchenQuantity(1, "klyftor"), "1 klyfta");
  assert.equal(formatKitchenQuantity(1.5, "skivor"), "1½ skivor");
  assert.equal(formatKitchenQuantity(2, "burk"), "2 burkar");
  assert.equal(formatKitchenQuantity(1, "klyftor", null, "es"), "1 diente");
  assert.equal(formatKitchenQuantity(2, "klyfta", null, "es"), "2 dientes");
});
