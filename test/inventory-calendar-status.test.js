import test from "node:test";
import assert from "node:assert/strict";
import { inventoryDateStatus } from "../shared/inventory-calendar-status.js";
import { emptyMealPlan, mealNeeds } from "../shared/meal-plan.js";

const recipes = [
  {
    id: "M001",
    name: "Test",
    servings: 4,
    ingredients: [
      {
        ingredientId: "oil",
        name: "Olja",
        required: true,
        quantityMode: "Ingen",
        purchaseMode: "Kontrollera hemma",
      },
    ],
  },
];
const entries = ["a", "b"].map((id) => ({
  id,
  date: "2027-01-02",
  recipeId: "M001",
  servings: 4,
}));
const needs = mealNeeds(recipes, entries);
const key = "check:oil";
const covered = (ids) =>
  Object.fromEntries(ids.map((id) => [id, { [key]: { checked: true } }]));

test("minikalendern visar klart, behov och oinventerat för blandade måltider", () => {
  const base = { ...emptyMealPlan(), entries };
  assert.equal(
    inventoryDateStatus("2027-01-01", "2027-01-01", entries, base, needs, null),
    null,
  );
  assert.equal(
    inventoryDateStatus("2027-01-02", "2027-01-01", entries, base, needs, null),
    "planned",
  );
  assert.equal(
    inventoryDateStatus(
      "2027-01-02",
      "2027-01-01",
      entries,
      { ...base, coverage: covered(["a"]) },
      needs,
      null,
    ),
    "planned",
  );
  const draft = {
    meals: { b: needs.b },
    stage: "shopping",
    items: [{ key, checkOnly: true, sources: [{ entryId: "b" }] }],
    checks: {},
  };
  assert.equal(
    inventoryDateStatus(
      "2027-01-02",
      "2027-01-01",
      entries,
      { ...base, coverage: covered(["a"]) },
      needs,
      draft,
    ),
    "pending",
  );
  draft.checks[key] = { home: true };
  assert.equal(
    inventoryDateStatus(
      "2027-01-02",
      "2027-01-01",
      entries,
      { ...base, coverage: covered(["a"]) },
      needs,
      draft,
    ),
    "done",
  );
  assert.equal(
    inventoryDateStatus(
      "2027-01-02",
      "2027-01-01",
      entries,
      { ...base, coverage: covered(["a", "b"]) },
      needs,
      null,
    ),
    "done",
  );
});

test("redan lagad måltid idag påverkar inte dagens inköpssymbol", () => {
  const today = "2027-01-02";
  const plan = {
    ...emptyMealPlan(),
    entries,
    cookedToday: { [today]: ["a"] },
    coverage: covered(["b"]),
  };
  assert.equal(
    inventoryDateStatus(today, today, entries, plan, needs, null),
    "done",
  );
  plan.cookedToday[today] = ["a", "b"];
  assert.equal(
    inventoryDateStatus(today, today, entries, plan, needs, null),
    null,
  );
});

test("blandade typer och statusar behåller separata markeringar", async () => {
  const { inventoryMealStatuses, inventoryStatusGroups } = await import("../shared/inventory-calendar-status.js");
  const mixed = [...entries, { id: "c", date: "2027-01-02", recipeId: "D001", servings: 4 }];
  const plan = { ...emptyMealPlan(), entries: mixed, coverage: covered(["a"]) };
  const statuses = inventoryMealStatuses("2027-01-02", "2027-01-01", mixed, plan, { ...needs, c: needs.b }, null,
    [...recipes, { id: "D001", type: "Dessert" }]);
  assert.deepEqual(inventoryStatusGroups(statuses), [
    { type: "Maträtt", status: "done", count: 1 },
    { type: "Maträtt", status: "planned", count: 1 },
    { type: "Dessert", status: "planned", count: 1 },
  ]);
  assert.deepEqual(inventoryStatusGroups([...statuses, statuses[1]])[1],
    { type: "Maträtt", status: "planned", count: 2 });
});
