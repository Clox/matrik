import test from "node:test";
import assert from "node:assert/strict";
import { ingredientMatchesSearch, normalizeSearch, rankRecipeMatches } from "../src/catalog-search.js";

const recipes = [
  { id: "M001", name: "Potatisgryta", shortName: "Gryta", ingredients: [{ ingredientId: "26", name: "Potatis" }] },
  { id: "M002", name: "Patatas bravas", ingredients: [{ ingredientId: "34", name: "Tomat" }] },
  { id: "D001", name: "Jordgubbsdessert", ingredients: [{ ingredientId: "127", name: "Jordgubbar" }] },
];

test("regional ingredient aliases keep the original ingredient identity", () => {
  assert.equal(ingredientMatchesSearch({ id: "26", name: "Potatis" }, "patata"), true);
  assert.equal(ingredientMatchesSearch({ id: "26", name: "Potatis" }, "papa"), true);
  assert.equal(ingredientMatchesSearch({ id: "180", name: "Avokado" }, "palta"), true);
  assert.equal(ingredientMatchesSearch({ id: "127", name: "Jordgubbar" }, "FRUTÍLLA"), true);
  assert.equal(ingredientMatchesSearch({ id: "82", name: "Jordnötter" }, "maní"), true);
  assert.equal(ingredientMatchesSearch({ id: "26", name: "Potatis" }, "avokado"), false);
});

test("ambiguous regional terms may return distinct ingredients without merging IDs", () => {
  const choices = [{ id: "13", name: "Paprika" }, { id: "37", name: "Paprikapulver" }];
  assert.deepEqual(choices.filter((item) => ingredientMatchesSearch(item, "pimentón")).map((item) => item.id), ["13", "37"]);
});

test("direct names and IDs outrank ingredient hits without duplicate recipes", () => {
  const found = rankRecipeMatches(recipes, "patata");
  assert.deepEqual(found.map(({ recipe, reason }) => [recipe.id, reason]), [["M002", "name"], ["M001", "ingredient"]]);
  assert.deepEqual(rankRecipeMatches(recipes, "M001").map(({ recipe }) => recipe.id), ["M001"]);
  assert.deepEqual(rankRecipeMatches(recipes, "frutilla").map(({ recipe }) => recipe.id), ["D001"]);
});

test("accent folding preserves ñ as a distinct letter", () => {
  assert.equal(normalizeSearch("PiñA"), "piña");
  assert.equal(normalizeSearch("PÍNA"), "pina");
  assert.notEqual(normalizeSearch("PiñA"), normalizeSearch("PÍNA"));
});
