import assert from "node:assert/strict";
import test from "node:test";
import { filterRecipes, recipeType } from "../shared/recipe-type.js";
import { currentRecipes } from "../shared/recipe-status.js";

test("recepttyp och arkivering fungerar i receptregistret", () => {
  const recipes = [
    { id: "M001" },
    { id: "D001" },
    { id: "M002", status: "Arkiverad" },
  ];
  assert.equal(recipeType(recipes[0]), "Maträtt");
  assert.equal(recipeType(recipes[1]), "Dessert");
  assert.deepEqual(filterRecipes(currentRecipes(recipes), "Dessert"), [
    recipes[1],
  ]);
});
