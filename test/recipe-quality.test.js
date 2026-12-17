import test from "node:test";
import assert from "node:assert/strict";
import { checkRecipe, checkIngredient, checkCatalog } from "../shared/recipe-quality.js";

const recipe = () => ({ id: "M999", name: "Soppa", servings: 4, recipe: "Koka.", cardRecipe: "Koka.",
  translations: { es: { recipe: "Cuece.", cardRecipe: "Cuece." } },
  ingredients: [{ ingredientId: "3", name: "Lök", quantity: 2, unit: "st", scaling: "Proportionell" }] });
test("fel i enhet och mängd skiljs från redaktionella varningar", () => {
  const r = recipe();
  assert.deepEqual(checkRecipe(r), []);
  r.ingredients[0].unit = "skvätt";
  r.ingredients[0].quantity = -1;
  assert.ok(checkRecipe(r).some(i => i.code === "unit" && i.severity === "error"));
  assert.ok(checkRecipe(r).some(i => i.code === "amount"));
});
test("dokumenterat undantag gäller bara rätt varning och ingrediens", () => {
  const r = recipe();
  r.ingredients[0].unit = "påse";
  r.qualityExceptions = [{ code: "package-unknown", ingredientId: "3", reason: "Förpackningens storlek varierar." }];
  assert.ok(checkRecipe(r).some(i => i.code === "package-unknown" && i.severity === "exception"));
  r.ingredients[0].unit = "okänd";
  assert.ok(checkRecipe(r).some(i => i.code === "unit" && i.severity === "error"));
});
test("översättning, precision och förpackning granskas", () => {
  const r = recipe();
  delete r.translations;
  Object.assign(r.ingredients[0], { unit: "burk", quantity: 1.23456, packageSize: "stor" });
  const codes = checkRecipe(r).map(i => i.code);
  for (const code of ["translation", "precision", "package-unknown"]) assert.ok(codes.includes(code));
  assert.ok(checkIngredient({ id: "999", name: "Ny", defaultUnit: "g" }).some(i => i.code === "profile-implicit"));
  assert.deepEqual(checkCatalog({ recipes: [], ingredientOptions: [] }).configErrors, []);
});
