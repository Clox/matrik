import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mealPlanStore } from "../server/meal-plan.js";
import {
  amountToBuy,
  applyMealPlanAction,
  draftMatches,
  emptyMealPlan,
  isCovered,
  mealNeeds,
  itemReady,
  weekStart,
} from "../shared/meal-plan.js";

const recipes = [
  {
    id: "M039",
    name: "Kåldolmar",
    servings: 4,
    ingredients: [
      {
        ingredientId: "1",
        name: "Ris",
        required: true,
        quantity: 300,
        unit: "g",
        scaling: "Proportionell",
        packageSize: "200 g",
      },
      {
        ingredientId: "2",
        name: "Salt",
        required: true,
        quantityMode: "Ingen",
      },
    ],
  },
];

test("inventering gäller en sparad period och kalendern blir klar först när inköpet avslutas", () => {
  let seq = 0;
  let plan = emptyMealPlan();
  function apply(action) {
    plan = applyMealPlanAction(
      plan,
      action,
      recipes,
      () => String(++seq),
      "2027-01-02T12:00:00Z",
    );
  }
  const add = (date) => apply({ type: "add", date, recipeId: " m039 " });
  add("2027-01-01");
  add("2027-01-02");
  add("2027-01-04");
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
  assert.throws(() => add("2027-02-29"), /giltigt datum/);
  const generate = { type: "generate", from: "2027-01-01", to: "2027-01-03" };
  apply(generate);
  const id = plan.draft.id;
  const [rice, salt] = plan.draft.items;
  assert.equal(rice.amount, 600);
  assert.deepEqual(Object.keys(plan.bought), []);
  const finish = { type: "finish", id };
  assert.throws(() => apply(finish), /Bocka av/);
  apply({ type: "check", id, key: rice.key, field: "quantity", value: 250 });
  assert.equal(amountToBuy(rice, plan.draft.checks[rice.key]), 350);
  assert.equal(itemReady(salt, {}), false);
  apply({ type: "check", id, key: rice.key, field: "bought", value: true });
  apply({ type: "check", id, key: salt.key, field: "home", value: true });
  apply({ type: "edit", id: "1", change: { comment: "Gör extra sås" } });
  assert.equal(draftMatches(plan, mealNeeds(recipes, plan.entries)), true);
  const changedRecipes = structuredClone(recipes);
  changedRecipes[0].ingredients[0].quantity = 600;
  assert.throws(
    () => applyMealPlanAction(plan, finish, changedRecipes),
    /ändrats/,
  );
  const alternate = applyMealPlanAction(
    plan,
    { type: "edit", id: "2", change: { date: "2027-01-04" } },
    recipes,
  );
  assert.equal(
    draftMatches(alternate, mealNeeds(recipes, alternate.entries)),
    false,
  );
  apply(finish);
  assert.deepEqual(Object.keys(plan.bought), ["1", "2"]);
  assert.equal(plan.history[0].count, 2);
  assert.throws(() => apply(generate), /inga rätter kvar/);
  apply({ type: "edit", id: "1", change: { servings: 2 } });
  const needs = mealNeeds(recipes, plan.entries);
  assert.equal(isCovered(plan, needs, plan.entries[0]), false);
  assert.equal(isCovered(plan, needs, plan.entries[1]), true);
  apply(generate);
  assert.equal(plan.draft.items[0].amount, 150);
  assert.deepEqual(plan.draft.checks, {});
});

test("en samtidig skrivning avvisas och nästa serverinstans läser samma sparade plan", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-plan-"));
  try {
    const file = path.join(directory, "plan.json");
    const store = mealPlanStore(file);
    const add = { type: "add", date: "2027-01-01", recipeId: "M039" };
    const [first, second] = await Promise.allSettled([
      store.update(0, add, async () => recipes),
      store.update(0, add, async () => recipes),
    ]);
    assert.equal(first.status, "fulfilled");
    assert.equal(second.reason.status, 409);
    assert.deepEqual(second.reason.plan, first.value);
    const reopened = mealPlanStore(file);
    assert.deepEqual(await reopened.read(), first.value);
    const next = await reopened.update(1, add, async () => recipes);
    assert.equal(next.entries.length, 2);
    assert.notEqual(next.entries[0].id, next.entries[1].id);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
