import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mealPlanStore } from "../server/meal-plan.js";
import {
  applyMealPlanAction,
  amountToBuy,
  cardRecipeId,
  emptyMealPlan,
  isCovered,
  mealNeeds,
  shiftDate,
} from "../shared/meal-plan.js";

const recipes = [
  {
    id: "M001",
    name: "Risrätt",
    servings: 4,
    ingredients: [
      {
        ingredientId: "1",
        name: "Ris",
        required: true,
        quantity: 400,
        unit: "g",
        scaling: "Proportionell",
      },
    ],
  },
  {
    id: "M002",
    name: "Mer ris",
    servings: 4,
    ingredients: [
      {
        ingredientId: "1",
        name: "Ris",
        required: true,
        quantity: 400,
        unit: "g",
        scaling: "Proportionell",
      },
    ],
  },
];
function fixture() {
  let plan = emptyMealPlan(),
    sequence = 0;
  return {
    get plan() {
      return plan;
    },
    apply(action) {
      plan = applyMealPlanAction(
        plan,
        action,
        recipes,
        () => String(++sequence),
        "2027-01-02T12:00:00Z",
      );
      return plan;
    },
    covered(id) {
      return isCovered(
        plan,
        mealNeeds(recipes, plan.entries),
        plan.entries.find((entry) => entry.id === id),
      );
    },
  };
}
test("snabb registrering, standardportioner, flytt, byte och kopia", () => {
  const f = fixture();
  f.apply({ type: "settings", servings: 6 });
  f.apply({ type: "add", recipeId: "m001", date: "2027-01-01" });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  assert.equal(f.plan.entries[0].servings, 6);
  f.apply({
    type: "edit",
    id: "1",
    change: { comment: "Extra", date: "2027-01-03" },
  });
  f.apply({ type: "swap", id: "1", otherId: "2" });
  assert.equal(f.plan.entries[1].date, "2027-01-03");
  f.apply({ type: "copy", id: "1", date: "2027-01-04" });
  assert.equal(f.plan.entries[2].comment, "Extra");
  assert.notEqual(f.plan.entries[2].id, f.plan.entries[0].id);
  assert.equal(shiftDate("2027-01-01", 1), "2027-01-02");
  assert.equal(cardRecipeId("m051"), "M051");
  assert.throws(
    () => f.apply({ type: "add", recipeId: "ZZ01", date: "2027-01-05" }),
    /Kortet/,
  );
});

test("delinköp av delad ingrediens fördelas i datumordning utan dubbelräkning", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-02" });
  const item = f.plan.draft.items[0],
    id = f.plan.draft.id;
  assert.equal(item.amount, 800);
  f.apply({ type: "check", id, key: item.key, field: "home", value: true });
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "homeQuantity",
    value: 100,
  });
  assert.equal(amountToBuy(item, f.plan.draft.checks[item.key]), 700);
  f.apply({ type: "check", id, key: item.key, field: "bought", value: true });
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "boughtQuantity",
    value: 400,
  });
  f.apply({ type: "finish", id });
  assert.equal(f.covered("2"), true);
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.draft.items[0].amount, 300);
  assert.equal(f.plan.history[0].purchased[0].amount, 400);
  assert.equal(f.plan.history[0].purchased[0].exact, true);
  assert.equal(f.plan.history[0].inventory[0].amount, 100);
  assert.equal(f.plan.history[0].inventory[0].exact, true);
  f.apply({ type: "check", id, key: item.key, field: "bought", value: true });
  f.apply({ type: "finish", id });
  assert.equal(f.covered("1"), true);
  assert.equal(f.plan.draft, null);
});

test("inventering återanvänds när listan utökas och bekräftad minimimängd kontrolleras igen", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const item = f.plan.draft.items[0],
    id = f.plan.draft.id;
  f.apply({ type: "check", id, key: item.key, field: "home", value: true });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  const secondId = f.plan.entries.at(-1).id;
  f.apply({ type: "generate", from: "2027-01-02", to: "2027-01-02" });
  assert.equal(f.plan.draft.items[0].amount, 800);
  assert.equal(f.plan.draft.checks[item.key].home, false);
  assert.equal(f.plan.draft.checks[item.key].needsReview, true);
  f.apply({ type: "check", id, key: item.key, field: "home", value: true });
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "homeQuantity",
    value: 500,
  });
  f.apply({ type: "edit", id: secondId, change: { servings: 6 } });
  assert.equal(f.plan.draft.items[0].amount, 1000);
  assert.equal(f.plan.draft.checks[item.key].homeQuantity, 500);
});

test("färdighandlad måltid behåller status vid flytt och mindre portion, men kopia och ökning kräver nya inköp", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const id = f.plan.draft.id,
    key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "finish", id });
  assert.equal(f.covered("1"), true);
  assert.equal(f.plan.history[0].inventory[0].confirmedSufficient, true);
  f.apply({
    type: "edit",
    id: "1",
    change: { date: "2027-01-03", servings: 2 },
  });
  assert.equal(f.covered("1"), true);
  f.apply({ type: "copy", id: "1", date: "2027-01-04" });
  assert.equal(f.covered(f.plan.entries.at(-1).id), false);
  f.apply({ type: "edit", id: "1", change: { servings: 8 } });
  assert.equal(f.covered("1"), false);
  f.apply({ type: "generate", from: "2027-01-03", to: "2027-01-03" });
  assert.equal(f.plan.draft.items[0].amount, 400);
});

test("manuella varor och inköpshistorik påverkar inte måltidernas status", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const id = f.plan.draft.id;
  f.apply({ type: "manual", id, name: "Tandkräm", amount: "2 st" });
  f.apply({ type: "bulk", id, mode: "all" });
  f.apply({ type: "finish", id });
  assert.equal(f.covered("1"), true);
  assert.equal(f.plan.history[0].purchased.length, 2);
  assert.equal(f.plan.draft, null);
});

test("en färdighandlad måltid öppnar bara det ökade behovet när portioner ändras", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const id = f.plan.draft.id;
  const key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "bought", value: true });
  f.apply({ type: "finish", id });
  f.apply({ type: "edit", id: "1", change: { servings: 6 } });
  assert.equal(f.plan.draft.items[0].amount, 200);
  assert.equal(f.covered("1"), false);
  f.apply({
    type: "check",
    id: f.plan.draft.id,
    key,
    field: "home",
    value: true,
  });
  f.apply({ type: "finish", id: f.plan.draft.id });
  assert.equal(f.covered("1"), true);
});

test("borttagning av en måltid räknar om aktiv lista och behåller relevanta svar", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-02" });
  const id = f.plan.draft.id,
    key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({ type: "remove", id: "2" });
  assert.equal(f.plan.draft.items[0].amount, 400);
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
});

test("platsbyte uppdaterar aktiv lists datum och ordning utan att tappa inventering", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-02" });
  const id = f.plan.draft.id, key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({ type: "swap", id: "1", otherId: "2" });
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  assert.equal(f.plan.draft.items[0].sources[0].day, "2027-01-02");
  assert.equal(f.plan.draft.items[0].sources[1].day, "2027-01-01");
});

test("äldre avslutade inköp migreras till mängdkredit vid nästa åtgärd", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  const entry = f.plan.entries[0];
  const old = {
    ...f.plan,
    bought: {
      [entry.id]: JSON.stringify([
        entry.date,
        entry.recipeId,
        [["1|mass", 400, false, false]],
      ]),
    },
    coverage: {},
  };
  const next = applyMealPlanAction(
    old,
    { type: "edit", id: entry.id, change: { servings: 6 } },
    recipes,
    () => "new",
  );
  assert.equal(next.coverage[entry.id]["1|mass"].amount, 400);
  assert.equal(next.draft.items[0].amount, 200);
});

test("samtidiga skrivningar avvisas och lagrade data öppnas på nytt", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-plan-"));
  try {
    const file = path.join(directory, "plan.json");
    const store = mealPlanStore(file);
    const add = { type: "add", date: "2027-01-01", recipeId: "M001" };
    const [first, second] = await Promise.allSettled([
      store.update(0, add, async () => recipes),
      store.update(0, add, async () => recipes),
    ]);
    assert.equal(first.status, "fulfilled");
    assert.equal(second.reason.status, 409);
    assert.deepEqual(
      (await mealPlanStore(file).read()).entries,
      first.value.entries,
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
