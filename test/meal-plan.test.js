import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mealPlanStore } from "../server/meal-plan.js";
import {
  shareShoppingListText,
  shoppingListText,
  shoppingListCsv,
} from "../shared/shopping-export.js";
import {
  applyMealPlanAction,
  allPurchaseChecks,
  amountToBuy,
  bulkSelection,
  bulkItems,
  cardRecipeId,
  checkValueConflict,
  enteredCardRecipeId,
  resolvedCardRecipeId,
  emptyMealPlan,
  isCovered,
  inventoryCandidates,
  mealNeeds,
  purchaseSummary,
  shiftDate,
} from "../shared/meal-plan.js";

test("en registrerings portionsantal gäller bara den nya måltiden", () => {
  const recipes = [{ id: "M001", name: "Testrätt", ingredients: [] }];
  const base = emptyMealPlan();
  const first = applyMealPlanAction(base, { type: "add", recipeId: "M001", date: "2027-01-02", servings: 7 }, recipes, () => "first");
  const second = applyMealPlanAction(first, { type: "add", recipeId: "M001", date: "2027-01-02" }, recipes, () => "second");
  assert.deepEqual(second.entries.map((entry) => entry.servings), [7, base.settings.servings]);
  assert.equal(second.settings.servings, base.settings.servings);
  assert.throws(() => applyMealPlanAction(base, { type: "add", recipeId: "M001", date: "2027-01-02", servings: 1.5 }, recipes, () => "bad"), /giltigt antal portioner/);
});

test("kortnummer identifierar en ensam D-rätt men behåller typval vid överlapp", () => {
  assert.equal(resolvedCardRecipeId("1", "Maträtt", [{ id: "D001" }]), "D001");
  assert.equal(resolvedCardRecipeId("1", "Maträtt", [{ id: "M001" }, { id: "D001" }]), "M001");
  assert.equal(resolvedCardRecipeId("1", "Dessert", [{ id: "M001" }, { id: "D001" }]), "D001");
  assert.equal(resolvedCardRecipeId("D001", "Maträtt", [{ id: "M001" }, { id: "D001" }]), "D001");
});

test("personer och omdömen behåller identitet och historik", () => {
  const recipes = [{ id: "M001", name: "Testrätt", ingredients: [] }];
  let plan = emptyMealPlan();
  let id = 0;
  const apply = (action) => {
    plan = applyMealPlanAction(
      plan,
      action,
      recipes,
      () => `id-${++id}`,
      "2027-01-02T12:00:00Z",
    );
  };
  apply({ type: "person", operation: "add", name: "Celine" });
  const personId = plan.people[0].id;
  apply({
    type: "rating",
    personId,
    recipeId: "M001",
    stars: 4,
    comment: "Bra",
  });
  apply({ type: "person", operation: "rename", id: personId, name: "Cél ine" });
  assert.equal(plan.ratings[0].personId, personId);
  apply({
    type: "rating",
    personId,
    recipeId: "M001",
    stars: 5,
    comment: "Bättre",
  });
  assert.equal(plan.ratingHistory[0].stars, 4);
  apply({ type: "person", operation: "archive", id: personId });
  assert.equal(plan.ratings[0].stars, 5);
  assert.ok(plan.people[0].archivedAt);
  assert.throws(
    () =>
      apply({
        type: "rating",
        personId,
        recipeId: "M001",
        stars: 3,
        comment: "",
      }),
    /aktiv person/,
  );
  apply({ type: "person", operation: "restore", id: personId });
  apply({
    type: "rating",
    personId,
    recipeId: "M001",
    stars: null,
    comment: "",
  });
  assert.equal(plan.ratings.length, 0);
  assert.equal(plan.ratingHistory.length, 2);
});

test("omdömen kan återsändas utan dubbelregistrering", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-ratings-"));
  try {
    const store = mealPlanStore(path.join(dir, "plan.json"));
    const recipes = [{ id: "M001", name: "Testrätt", ingredients: [] }];
    const personId = "b4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c";
    const personAction = { type: "person", operation: "add", name: "Celine" };
    const added = await store.update(
      0,
      personAction,
      async () => recipes,
      "a4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c",
      [personId],
    );
    assert.equal(added.people[0].id, personId);
    const ratingAction = {
      type: "rating",
      personId,
      recipeId: "M001",
      stars: 5,
      comment: "",
    };
    const operationId = "c4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c";
    const first = await store.update(
      1,
      ratingAction,
      async () => recipes,
      operationId,
    );
    const retry = await store.update(
      1,
      ratingAction,
      async () => recipes,
      operationId,
    );
    assert.equal(first.ratings.length, 1);
    assert.equal(retry.revision, first.revision);
    assert.deepEqual(retry.ratings, first.ratings);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("kortnummer använder vald typ, ledande nollor och uttryckligt prefix", () => {
  assert.equal(enteredCardRecipeId("39"), "M039");
  assert.equal(enteredCardRecipeId("0039"), "M039");
  assert.equal(enteredCardRecipeId("1", "Dessert"), "D001");
  assert.equal(enteredCardRecipeId("001", "Dessert"), "D001");
  assert.equal(enteredCardRecipeId("d1", "Maträtt"), "D001");
  assert.equal(enteredCardRecipeId("M039", "Dessert"), "M039");
  assert.equal(enteredCardRecipeId("abc"), "");
  assert.equal(cardRecipeId("D001"), "D001");
  assert.equal(cardRecipeId("39"), "");
});

test("en återsänd offlineåtgärd registreras endast en gång", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-operations-"));
  try {
    const store = mealPlanStore(path.join(dir, "plan.json"));
    const action = { type: "settings", servings: 5 };
    const operationId = "a4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c";
    const first = await store.update(0, action, async () => [], operationId);
    const retry = await store.update(0, action, async () => [], operationId);
    assert.equal(first.revision, 1);
    assert.deepEqual(retry, first);
    await assert.rejects(
      store.update(
        0,
        { type: "settings", servings: 8 },
        async () => [],
        operationId,
      ),
      /annan åtgärd/,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("ett köat måltidstillägg får samma ID vid återförsök", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-add-retry-"));
  try {
    const store = mealPlanStore(path.join(dir, "plan.json"));
    const action = { type: "add", recipeId: "M001", date: "2027-01-01" };
    const operationId = "a4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c";
    const entryId = "b4f6c0dd-1a91-4ed1-8c2e-8e95e872b10c";
    const recipes = [
      { id: "M001", name: "Testrätt", servings: 4, ingredients: [] },
    ];
    const first = await store.update(
      0,
      action,
      async () => recipes,
      operationId,
      [entryId],
    );
    const retry = await store.update(
      0,
      action,
      async () => recipes,
      operationId,
      [entryId],
    );
    assert.equal(first.entries.length, 1);
    assert.equal(first.entries[0].id, entryId);
    assert.deepEqual(retry.entries, first.entries);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("en hämtad serverändring i samma mängdfält kräver ett aktivt konfliktval", () => {
  const action = { field: "boughtQuantity", value: 1.8, baseValue: 1 };
  assert.equal(checkValueConflict(0.3, action), true);
  assert.equal(checkValueConflict(1, action), false);
  assert.equal(checkValueConflict(1.8, action), false);
});

test("massmarkering i inventering bevarar eller återställer alla uttryckliga mängder", () => {
  const amounts = { below: 1, equal: 2, above: 3, zero: 0 };
  const items = [...Object.keys(amounts), "plain"].map((key) => ({
    key,
    amount: 2,
    unit: "tsk",
  }));
  let plan = {
    ...emptyMealPlan(),
    draft: {
      id: "bulk-home",
      stage: "inventory",
      items,
      manual: [],
      checks: Object.fromEntries(
        Object.entries(amounts).map(([key, homeQuantity]) => [
          key,
          { home: true, homeQuantity },
        ]),
      ),
    },
  };
  const apply = (mode, preserveQuantities) => {
    plan = applyMealPlanAction(plan, {
      type: "bulk",
      id: "bulk-home",
      phase: "home",
      mode,
      preserveQuantities,
    });
  };
  assert.equal(bulkSelection(plan.draft, "home").manualCount, 4);
  apply("all", true);
  assert.equal(plan.draft.checks.plain.home, true);
  for (const [key, amount] of Object.entries(amounts))
    assert.deepEqual(plan.draft.checks[key], {
      home: true,
      homeQuantity: amount,
    });
  assert.deepEqual(
    [
      bulkSelection(plan.draft, "home").checked,
      bulkSelection(plan.draft, "home").indeterminate,
      bulkSelection(plan.draft, "home").fullCount,
    ],
    [false, true, 3],
  );
  apply("none", true);
  assert.equal(plan.draft.checks.plain.home, false);
  assert.equal(bulkSelection(plan.draft, "home").fullCount, 2);
  for (const [key, amount] of Object.entries(amounts))
    assert.equal(plan.draft.checks[key].homeQuantity, amount);
  apply("invert", true);
  assert.equal(plan.draft.checks.plain.home, true);
  for (const [key, amount] of Object.entries(amounts))
    assert.equal(plan.draft.checks[key].homeQuantity, amount);
  apply("all", false);
  assert.ok(items.every((item) => plan.draft.checks[item.key].home === true));
  assert.ok(
    items.every((item) => plan.draft.checks[item.key].homeQuantity === null),
  );
  assert.equal(bulkSelection(plan.draft, "home").checked, true);
  apply("none", false);
  assert.ok(items.every((item) => plan.draft.checks[item.key].home === false));
  assert.equal(bulkSelection(plan.draft, "home").manualCount, 0);
  assert.equal(bulkSelection(plan.draft, "home").indeterminate, false);
});

test("inköpsbekräftelsen skiljer mellan inga, delvis och helt inköpta varor", () => {
  const draft = {
    items: [
      { key: "a", amount: 2, unit: "kg" },
      { key: "b", amount: 3, unit: "kg" },
    ],
    manual: [{ id: "manual", name: "Servetter", amount: "1 paket" }],
    checks: {},
  };
  assert.deepEqual(purchaseSummary(draft), {
    total: 3,
    marked: 0,
    complete: 0,
    state: "none",
  });
  draft.checks.a = { bought: true, boughtQuantity: 1 };
  draft.checks.manual = { bought: true };
  assert.deepEqual(purchaseSummary(draft), {
    total: 3,
    marked: 2,
    complete: 1,
    state: "some",
  });
  assert.deepEqual(allPurchaseChecks(draft), {
    a: { bought: true, boughtQuantity: null },
    b: { bought: true, boughtQuantity: null },
    manual: { bought: true, boughtQuantity: null },
  });
  draft.checks.a.boughtQuantity = 2;
  draft.checks.b = { bought: true, boughtQuantity: null };
  assert.deepEqual(purchaseSummary(draft), {
    total: 3,
    marked: 3,
    complete: 3,
    state: "all",
  });
  assert.equal(allPurchaseChecks(draft).a.boughtQuantity, 2);
});

test("en kontrollvara efter behov täcker alla måltider vid köp eller inventering", () => {
  const recipes = [{
    id: "M001", name: "Oljemat", servings: 4,
    ingredients: [{ ingredientId: "140", name: "Rapsolja", required: true,
      quantity: "", quantityMode: "Ingen", purchaseMode: "Kontrollera hemma" }],
  }];
  const makePlan = () => {
    let plan = emptyMealPlan();
    let sequence = 0;
    const apply = (action) => {
      plan = applyMealPlanAction(plan, action, recipes, () => `id-${++sequence}`);
      return plan;
    };
    apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
    apply({ type: "add", recipeId: "M001", date: "2027-01-02" });
    apply({ type: "generate", mealIds: plan.entries.map((entry) => entry.id) });
    return { apply, get plan() { return plan; } };
  };
  for (const phase of ["home", "bought", "all"]) {
    const scenario = makePlan();
    const key = scenario.plan.draft.items[0].key;
    const id = scenario.plan.draft.id;
    if (phase === "home")
      scenario.apply({ type: "check", id, key, field: "home", value: true });
    scenario.apply({ type: "finalizeInventory", id });
    if (phase === "bought")
      scenario.apply({ type: "check", id, key, field: "bought", value: true });
    scenario.apply({ type: "finish", id,
      ...(phase === "all" ? { confirmationChecks: allPurchaseChecks(scenario.plan.draft) } : {}) });
    assert.equal(scenario.plan.draft, null, `${phase} should finish the round`);
    assert.equal(scenario.plan.history.length, 1);
    assert.ok(scenario.plan.entries.every((entry) =>
      isCovered(scenario.plan, mealNeeds(recipes, scenario.plan.entries), entry)));
    if (phase !== "home") assert.equal(scenario.plan.history[0].purchased.length, 1);
  }
});

test("oköpt kontrollvara ligger kvar efter delinköp", () => {
  const recipes = [{ id: "M001", name: "Test", servings: 4, ingredients: [
    { ingredientId: "140", name: "Rapsolja", required: true, quantityMode: "Ingen", purchaseMode: "Kontrollera hemma" },
    { ingredientId: "20", name: "Potatis", required: true, quantity: 500, unit: "g" },
  ] }];
  let plan = emptyMealPlan(); let sequence = 0;
  const apply = (action) => { plan = applyMealPlanAction(plan, action, recipes, () => `id-${++sequence}`); };
  apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  apply({ type: "generate", mealIds: [plan.entries[0].id] });
  const id = plan.draft.id;
  apply({ type: "finalizeInventory", id });
  const potato = plan.draft.items.find((item) => !item.checkOnly);
  apply({ type: "check", id, key: potato.key, field: "bought", value: true });
  apply({ type: "finish", id });
  assert.equal(plan.draft.items.length, 1);
  assert.equal(plan.draft.items[0].checkOnly, true);
  assert.equal(plan.history[0].purchased.length, 1);
  assert.equal(isCovered(plan, mealNeeds(recipes, plan.entries), plan.entries[0]), false);
});

test("massmarkering i inköpslistan skyddar delköp och inkluderar andra varor", () => {
  const amounts = { below: 1, equal: 2, above: 3, zero: 0 };
  const items = [...Object.keys(amounts), "plain", "atHome"].map((key) => ({
    key,
    amount: 2,
    unit: "tsk",
  }));
  let plan = {
    ...emptyMealPlan(),
    draft: {
      id: "bulk-bought",
      stage: "shopping",
      items,
      manual: [{ id: "other", name: "Tandkräm", amount: "2 st" }],
      checks: {
        ...Object.fromEntries(
          Object.entries(amounts).map(([key, boughtQuantity]) => [
            key,
            { bought: true, boughtQuantity },
          ]),
        ),
        atHome: { home: true, homeQuantity: null },
      },
    },
  };
  const apply = (mode, preserveQuantities) => {
    plan = applyMealPlanAction(plan, {
      type: "bulk",
      id: "bulk-bought",
      phase: "bought",
      mode,
      preserveQuantities,
    });
  };
  assert.equal(bulkSelection(plan.draft, "bought").items.length, 6);
  assert.equal(bulkSelection(plan.draft, "bought").manualCount, 4);
  apply("all", true);
  assert.equal(plan.draft.checks.plain.bought, true);
  assert.equal(plan.draft.checks.other.bought, true);
  for (const [key, amount] of Object.entries(amounts))
    assert.equal(plan.draft.checks[key].boughtQuantity, amount);
  assert.equal(bulkSelection(plan.draft, "bought").indeterminate, true);
  apply("none", true);
  assert.equal(plan.draft.checks.plain.bought, false);
  assert.equal(plan.draft.checks.other.bought, false);
  for (const [key, amount] of Object.entries(amounts))
    assert.equal(plan.draft.checks[key].boughtQuantity, amount);
  apply("invert", true);
  assert.equal(plan.draft.checks.plain.bought, true);
  assert.equal(plan.draft.checks.other.bought, true);
  for (const [key, amount] of Object.entries(amounts))
    assert.equal(plan.draft.checks[key].boughtQuantity, amount);
  apply("all", false);
  assert.equal(bulkSelection(plan.draft, "bought").checked, true);
  assert.ok(
    items
      .filter((item) => item.key !== "atHome")
      .every((item) => plan.draft.checks[item.key].boughtQuantity === null),
  );
  apply("none", false);
  assert.equal(bulkSelection(plan.draft, "bought").manualCount, 0);
  assert.equal(plan.draft.checks.atHome.bought, undefined);
});

test("inventeringsval visar bara unika urval av återstående måltider", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-02" });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-03" });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-05" });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-20" });
  let choices = inventoryCandidates(
    f.plan,
    mealNeeds(recipes, f.plan.entries),
    "2027-01-02",
  );
  assert.deepEqual(
    choices.shortcuts.map((option) => [option.label, option.entries.length]),
    [
      ["Endast idag", 1],
      ["Till och med imorgon", 2],
      ["Kommande 7 dagar", 3],
    ],
  );
  f.apply({ type: "generate", mealIds: [f.plan.entries[0].id] });
  choices = inventoryCandidates(
    f.plan,
    mealNeeds(recipes, f.plan.entries),
    "2027-01-02",
  );
  assert.deepEqual(
    choices.pending.map((entry) => entry.date),
    ["2027-01-03", "2027-01-05", "2027-01-20"],
  );
  assert.deepEqual(
    choices.shortcuts.map((option) => option.label),
    ["Till och med imorgon", "Kommande 7 dagar"],
  );
  f.apply({
    type: "generate",
    mealIds: choices.pending.map((entry) => entry.id),
  });
  choices = inventoryCandidates(
    f.plan,
    mealNeeds(recipes, f.plan.entries),
    "2027-01-02",
  );
  assert.equal(choices.pending.length, 0);
  assert.equal(choices.shortcuts.length, 0);
});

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
  assert.equal(f.plan.entries[2].servings, 6);
  assert.equal(f.plan.entries[2].date, "2027-01-04");
  assert.equal(f.plan.bought[f.plan.entries[2].id], undefined);
  assert.notEqual(f.plan.entries[2].id, f.plan.entries[0].id);
  assert.equal(shiftDate("2027-01-01", 1), "2027-01-02");
  assert.equal(cardRecipeId("m051"), "M051");
  assert.throws(
    () => f.apply({ type: "add", recipeId: "ZZ01", date: "2027-01-05" }),
    /Kortet/,
  );
});

test("flera valda ingredienser räknas över återstående rätter och bevarar andra svar", () => {
  const cards = [{ id: "M001", name: "Tre varor", servings: 4, ingredients: [
    ...["Mjölk", "Ris", "Salt"].map((name, index) => ({ ingredientId: `item-${index}`, name, required: true, quantity: index + 1, unit: "g", scaling: "Proportionell" })),
  ] }];
  let plan = emptyMealPlan();
  let sequence = 0;
  const apply = (action) => { plan = applyMealPlanAction(plan, action, cards, () => String(++sequence), "2027-01-02T12:00:00Z"); };
  apply({ type: "add", recipeId: "M001", date: "2027-01-02" });
  apply({ type: "add", recipeId: "M001", date: "2027-01-02" });
  apply({ type: "add", recipeId: "M001", date: "2027-01-03" });
  apply({ type: "generate", mealIds: plan.entries.map((entry) => entry.id) });
  const keys = Object.fromEntries(plan.draft.items.map((item) => [item.name, item.key]));
  apply({ type: "check", id: plan.draft.id, key: keys.Salt, field: "home", value: true });
  apply({ type: "check", id: plan.draft.id, key: keys.Salt, field: "homeQuantity", value: 2 });
  apply({ type: "generate", mealIds: [plan.entries[2].id], reinventoryScope: "ingredient", ingredientKeys: [keys.Mjölk, keys.Ris], today: "2027-01-02", cookedMealIds: [plan.entries[0].id] });
  assert.deepEqual(bulkItems(plan.draft, "home").map((item) => item.key).sort(), [keys.Mjölk, keys.Ris].sort());
  assert.equal(plan.draft.items.find((item) => item.key === keys.Mjölk).amount, 2);
  assert.equal(plan.draft.items.find((item) => item.key === keys.Ris).amount, 4);
  assert.equal(plan.draft.checks[keys.Salt].home, true);
  assert.equal(plan.draft.checks[keys.Salt].homeQuantity, 2);
  assert.deepEqual(plan.cookedToday["2027-01-02"], [plan.entries[0].id]);
  assert.throws(() => apply({ type: "generate", mealIds: [plan.entries[2].id], reinventoryScope: "ingredient", ingredientKeys: ["missing"], today: "2027-01-02" }), /Välj ingredienser/);
});

test("periodavgränsad ominventering bevarar listan utanför perioden och delar gemensamt behov", () => {
  const cards = [{ id: "M001", name: "Periodrätt", servings: 4, ingredients: [
    { ingredientId: "milk", name: "Mjölk", required: true, quantity: 1, unit: "g", scaling: "Proportionell" },
    { ingredientId: "salt", name: "Salt", required: true, quantity: 2, unit: "g", scaling: "Proportionell" },
  ] }];
  let plan = emptyMealPlan();
  let sequence = 0;
  const apply = (action) => { plan = applyMealPlanAction(plan, action, cards, () => String(++sequence), "2027-01-02T12:00:00Z"); return plan; };
  for (const date of ["2027-01-02", "2027-01-09", "2028-01-02"]) apply({ type: "add", recipeId: "M001", date });
  const [inside, outside, distant] = plan.entries.map((entry) => entry.id);
  apply({ type: "generate", mealIds: [outside, distant] });
  const keys = Object.fromEntries(plan.draft.items.map((item) => [item.name, item.key]));
  apply({ type: "check", id: plan.draft.id, key: keys.Mjölk, field: "home", value: true });
  apply({ type: "check", id: plan.draft.id, key: keys.Salt, field: "home", value: true });
  const originalDraft = structuredClone(plan.draft);
  apply({ type: "generate", mealIds: [inside], reinventoryScope: "ingredient", ingredientKeys: [keys.Mjölk], from: "2027-01-02", to: "2027-01-02", today: "2027-01-02" });
  assert.deepEqual(bulkItems(plan.draft, "home").map((item) => [item.name, item.amount]), [["Mjölk", 1]]);
  assert.equal(plan.draft.items.find((item) => item.key === keys.Mjölk).amount, 3);
  assert.equal(plan.draft.checks[keys.Mjölk].carriedHomeQuantity, 2);
  assert.equal(plan.draft.checks[keys.Mjölk].home, undefined);
  assert.equal(plan.draft.checks[keys.Salt].home, true);
  apply({ type: "check", id: plan.draft.id, key: keys.Mjölk, field: "home", value: true });
  assert.equal(plan.draft.checks[keys.Mjölk].homeQuantity, 1);
  assert.equal(amountToBuy(plan.draft.items.find((item) => item.key === keys.Mjölk), plan.draft.checks[keys.Mjölk]), 0);
  const finalized = applyMealPlanAction(plan, { type: "finalizeInventory", id: plan.draft.id }, cards);
  const completed = applyMealPlanAction(finalized, { type: "finish", id: plan.draft.id }, cards, () => "finish-id", "2027-01-02T13:00:00Z");
  assert.ok(completed.coverage[outside]?.[keys.Mjölk]?.amount > 0);
  assert.ok(completed.coverage[inside]?.[keys.Mjölk]?.amount > 0);
  apply({ type: "cancelInventory", id: plan.draft.id });
  assert.deepEqual(plan.draft.meals, originalDraft.meals);
  assert.equal(plan.draft.checks[keys.Salt].home, true);
  apply({ type: "generate", mealIds: [inside], reinventoryScope: "all", from: "2027-01-02", to: "2027-01-02", today: "2027-01-02" });
  assert.deepEqual(bulkItems(plan.draft, "home").map((item) => item.amount), [1, 2]);
  assert.ok(plan.draft.meals[outside] && plan.draft.meals[distant]);
  assert.throws(() => apply({ type: "generate", mealIds: [distant], reinventoryScope: "ingredient", ingredientKeys: [keys.Mjölk], from: "2027-01-02", to: "2027-01-02", today: "2027-01-02" }), /perioden/);
});

test("nytt standardantal ändrar bara nya måltider", () => {
  const f = fixture();
  f.apply({ type: "settings", servings: 6 });
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "settings", servings: 3 });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  assert.equal(f.plan.entries[0].servings, 6);
  assert.equal(f.plan.entries[1].servings, 3);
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
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "finish", id });
  assert.equal(f.covered("2"), true);
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.draft.items[0].amount, 300);
  assert.equal(f.plan.history[0].purchased[0].amount, 400);
  assert.equal(f.plan.history[0].purchased[0].exact, true);
  assert.equal(f.plan.history[0].inventory[0].amount, 100);
  assert.equal(f.plan.history[0].inventory[0].exact, true);
  assert.equal(f.plan.draft.stage, "shopping");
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

test("ändrat måltidsurval och portioner behåller relevanta inventeringsmängder", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "generate", mealIds: ["1", "2"] });
  const id = f.plan.draft.id;
  const key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({ type: "edit", id: "1", change: { servings: 6 } });
  f.apply({ type: "generate", mealIds: ["1"], replace: true });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["1"]);
  assert.equal(f.plan.draft.items[0].amount, 600);
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  assert.equal(
    amountToBuy(f.plan.draft.items[0], f.plan.draft.checks[key]),
    500,
  );
  assert.equal(f.plan.entries.length, 2);
});

test("urval kan ta bort och åter lägga till rätter utan att tappa exakta inventerings- och inköpsmängder", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "generate", mealIds: ["1", "2"] });
  const { id, items } = f.plan.draft;
  const key = items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "check", id, key, field: "bought", value: true });
  f.apply({ type: "check", id, key, field: "boughtQuantity", value: 100 });
  f.apply({ type: "generate", mealIds: ["1"], replace: true });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["1"]);
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  assert.equal(f.plan.draft.checks[key].boughtQuantity, 100);
  assert.equal(
    amountToBuy(f.plan.draft.items[0], f.plan.draft.checks[key]),
    200,
  );
  f.apply({ type: "generate", mealIds: ["1", "2"], replace: true });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["1", "2"]);
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  assert.equal(f.plan.draft.checks[key].boughtQuantity, 100);
  assert.equal(
    amountToBuy(f.plan.draft.items[0], f.plan.draft.checks[key]),
    600,
  );
});

test("ominventering börjar utan gamla svar och avbrott återställer status och historik", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      items.map((item) => [item.key, { bought: true, boughtQuantity: null }]),
    ),
  });
  assert.equal(f.covered("1"), true);
  const historyId = f.plan.history[0].id;
  f.apply({ type: "generate", mealIds: ["1"], reinventoryMealIds: ["1"] });
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.draft.stage, "inventory");
  assert.deepEqual(f.plan.draft.checks, {});
  assert.equal(f.plan.history[0].id, historyId);
  f.apply({ type: "cancelInventory", id: f.plan.draft.id });
  assert.equal(f.covered("1"), true);
  assert.equal(f.plan.draft, null);
  assert.equal(f.plan.history[0].id, historyId);
});

test("ominventering utökar en aktiv lista och avbrott återställer den", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const first = f.plan.draft;
  f.apply({ type: "finalizeInventory", id: first.id });
  f.apply({
    type: "finish",
    id: first.id,
    confirmationChecks: Object.fromEntries(
      first.items.map((item) => [
        item.key,
        { bought: true, boughtQuantity: null },
      ]),
    ),
  });
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  const secondId = f.plan.entries.at(-1).id;
  f.apply({ type: "generate", mealIds: [secondId] });
  const activeId = f.plan.draft.id;
  f.apply({
    type: "check",
    id: activeId,
    key: f.plan.draft.items[0].key,
    field: "home",
    value: true,
  });
  f.apply({
    type: "generate",
    mealIds: ["1", secondId],
    reinventoryMealIds: ["1"],
    replace: true,
  });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["1", secondId]);
  assert.equal(f.covered("1"), false);
  f.apply({ type: "cancelInventory", id: activeId });
  assert.equal(f.covered("1"), true);
  assert.deepEqual(Object.keys(f.plan.draft.meals), [secondId]);
  assert.equal(f.plan.draft.checks[f.plan.draft.items[0].key].home, true);
});

test("avbruten inköpslista efter slutförd ominventering behåller ny bedömning", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      items.map((item) => [item.key, { bought: true, boughtQuantity: null }]),
    ),
  });
  const historyId = f.plan.history[0].id;
  f.apply({ type: "generate", mealIds: ["1"], reinventoryMealIds: ["1"] });
  f.apply({ type: "finalizeInventory", id: f.plan.draft.id });
  assert.equal(f.covered("1"), false);
  f.apply({ type: "discard", id: f.plan.draft.id });
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.history[0].id, historyId);
});

test("delinköp under ominventering bevarar historik och kan därefter avbrytas", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      items.map((item) => [item.key, { bought: true, boughtQuantity: null }]),
    ),
  });
  f.apply({ type: "generate", mealIds: ["1"], reinventoryMealIds: ["1"] });
  f.apply({ type: "finalizeInventory", id: f.plan.draft.id });
  const key = f.plan.draft.items[0].key;
  f.apply({
    type: "finish",
    id: f.plan.draft.id,
    confirmationChecks: { [key]: { bought: true, boughtQuantity: 100 } },
  });
  assert.equal(f.plan.history.length, 2);
  assert.equal(f.plan.draft.stage, "shopping");
  f.apply({ type: "discard", id: f.plan.draft.id });
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.history.length, 2);
});

test("inventering kan slutföras, korrigeras, utökas och avbrytas utan att förlora tidigare lista", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const id = f.plan.draft.id;
  const key = f.plan.draft.items[0].key;
  assert.equal(f.plan.draft.stage, "inventory");
  assert.throws(() => f.apply({ type: "finish", id }), /Slutför inventeringen/);
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  assert.equal(
    amountToBuy(f.plan.draft.items[0], f.plan.draft.checks[key]),
    300,
  );
  f.apply({ type: "finalizeInventory", id });
  assert.equal(f.plan.draft.stage, "shopping");
  f.apply({ type: "reopenInventory", id });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 200 });
  f.apply({ type: "cancelInventory", id });
  assert.equal(f.plan.draft.stage, "shopping");
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  f.apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  f.apply({ type: "generate", mealIds: [f.plan.entries.at(-1).id] });
  assert.equal(f.plan.draft.stage, "inventory");
  assert.equal(f.plan.draft.items[0].amount, 800);
  f.apply({ type: "cancelInventory", id });
  assert.equal(f.plan.draft.stage, "shopping");
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["1"]);
  assert.equal(f.plan.entries.length, 2);
});

test("korrigerad inventering behåller redan avbockad inköpsmängd", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const id = f.plan.draft.id;
  const item = f.plan.draft.items[0];
  f.apply({ type: "check", id, key: item.key, field: "home", value: true });
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "homeQuantity",
    value: 100,
  });
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "check", id, key: item.key, field: "bought", value: true });
  f.apply({ type: "reopenInventory", id });
  assert.equal(f.plan.draft.checks[item.key].boughtQuantity, 300);
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "homeQuantity",
    value: 50,
  });
  f.apply({ type: "finalizeInventory", id });
  assert.equal(amountToBuy(item, f.plan.draft.checks[item.key]), 50);
});

test("bekräftelse av helt inköp köper allt utan att listan först bockas av", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  f.apply({ type: "finalizeInventory", id });
  assert.equal(f.plan.draft.checks[items[0].key]?.bought, undefined);
  f.apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      items.map((item) => [item.key, { bought: true, boughtQuantity: null }]),
    ),
  });
  assert.equal(f.plan.draft, null);
  assert.equal(f.plan.history[0].purchased.length, items.length);
});

test("bekräftelse av delinköp behåller tidigare mängd för övriga varor", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  const key = items[0].key;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: { [key]: { bought: true, boughtQuantity: 100 } },
  });
  assert.equal(f.plan.history[0].purchased[0].amount, 100);
  assert.equal(f.plan.draft.stage, "shopping");
  assert.equal(f.plan.draft.items[0].amount, 300);
});

test("allt inköpt efter delinköp täcker bara återstående mängd en gång", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  const key = items[0].key;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: { [key]: { bought: true, boughtQuantity: 100 } },
  });
  assert.equal(f.plan.draft.items[0].amount, 300);
  f.apply({
    type: "finish",
    id: f.plan.draft.id,
    confirmationChecks: allPurchaseChecks(f.plan.draft),
  });
  assert.equal(f.plan.draft, null);
  assert.equal(f.covered("1"), true);
  assert.equal(f.plan.history.length, 2);
  assert.equal(f.plan.history[1].purchased[0].amount, 100);
  assert.equal(f.plan.history[0].purchased[0].inferredAmount, 300);
});

test("markerade delmängder och manuella varor bekräftas direkt från inköpslistan", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const { id, items } = f.plan.draft;
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "manual", id, name: "Servetter", amount: "2 paket" });
  const manualId = f.plan.draft.manual[0].id;
  f.apply({
    type: "check",
    id,
    key: items[0].key,
    field: "bought",
    value: true,
  });
  f.apply({
    type: "check",
    id,
    key: items[0].key,
    field: "boughtQuantity",
    value: 100,
  });
  f.apply({ type: "check", id, key: manualId, field: "bought", value: true });
  assert.equal(purchaseSummary(f.plan.draft).state, "some");
  f.apply({ type: "finish", id });
  assert.ok(
    f.plan.history[0].purchased.some(
      (item) => item.name === "Servetter" && item.amount === "2 paket",
    ),
  );
  assert.ok(
    f.plan.history[0].purchased.some(
      (item) => item.key === items[0].key && item.amount === 100,
    ),
  );
  assert.equal(f.plan.draft.items[0].amount, 300);
});

test("kopiering och export innehåller bara kvarvarande inköp", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const id = f.plan.draft.id;
  const item = f.plan.draft.items[0];
  f.apply({ type: "check", id, key: item.key, field: "home", value: true });
  f.apply({
    type: "check",
    id,
    key: item.key,
    field: "homeQuantity",
    value: 100,
  });
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "manual", id, name: "Diskmedel", amount: "1 flaska" });
  assert.equal(
    shoppingListText(f.plan.draft),
    "Ris: 300 g\nDiskmedel: 1 flaska",
  );
  const spanishExport = {
    name: (row) => row.name === "Ris" ? "Arroz" : row.name,
    measure: (amount, unit) => `${amount} ${unit}`,
    csvMeasure: (amount, unit) => ({ amount: String(amount), unit }),
    headers: ["Producto", "Falta", "Unidad", "Comentario"],
  };
  assert.equal(shoppingListText(f.plan.draft, spanishExport), "Arroz: 300 g\nDiskmedel: 1 flaska");
  assert.match(shoppingListCsv(f.plan.draft, spanishExport), /^"Producto","Falta","Unidad","Comentario"\r\n"Arroz","300","g",""/);
  f.apply({ type: "check", id, key: item.key, field: "bought", value: true });
  assert.equal(shoppingListText(f.plan.draft), "Diskmedel: 1 flaska");
  assert.match(
    shareShoppingListText({
      ...f.plan.draft,
      comment: "Kolla affärens öppettider",
    }),
    /^Diskmedel: 1 flaska$/,
  );
  assert.equal(
    shoppingListCsv(f.plan.draft),
    '"Vara","Återstår","Enhet","Kommentar"\r\n"Diskmedel","1 flaska","",""',
  );
});

test("färdighandlad måltid behåller status vid flytt och mindre portion, men kopia och ökning kräver nya inköp", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const id = f.plan.draft.id,
    key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "finalizeInventory", id });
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
  f.apply({ type: "finalizeInventory", id });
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
  f.apply({ type: "finalizeInventory", id });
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
  f.apply({ type: "finalizeInventory", id: f.plan.draft.id });
  f.apply({ type: "finish", id: f.plan.draft.id });
  assert.equal(f.covered("1"), true);
});

test("portionsändring bevarar inköpshistorik och redan köpta mängder", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  f.apply({ type: "generate", from: "2027-01-01", to: "2027-01-01" });
  const id = f.plan.draft.id;
  const key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "bought", value: true });
  f.apply({ type: "finalizeInventory", id });
  f.apply({ type: "finish", id });
  const history = structuredClone(f.plan.history);
  f.apply({ type: "edit", id: "1", change: { servings: 6 } });
  assert.equal(f.plan.draft.items[0].amount, 200);
  assert.deepEqual(f.plan.history, history);
  f.apply({ type: "edit", id: "1", change: { servings: 2 } });
  assert.equal(f.covered("1"), true);
  assert.deepEqual(f.plan.history, history);

  f.apply({ type: "add", recipeId: "M001", date: "2027-01-02" });
  const nextId = f.plan.entries.at(-1).id;
  f.apply({ type: "generate", mealIds: [nextId], replace: true });
  const draftId = f.plan.draft.id;
  const draftKey = f.plan.draft.items[0].key;
  f.apply({ type: "finalizeInventory", id: draftId });
  f.apply({ type: "check", id: draftId, key: draftKey, field: "bought", value: true });
  f.apply({ type: "check", id: draftId, key: draftKey, field: "boughtQuantity", value: 100 });
  f.apply({ type: "edit", id: nextId, change: { servings: 6 } });
  assert.equal(f.plan.draft.checks[draftKey].boughtQuantity, 100);
  assert.deepEqual(f.plan.history, history);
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
  const id = f.plan.draft.id,
    key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({ type: "swap", id: "1", otherId: "2" });
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
  assert.equal(f.plan.draft.items[0].sources[0].day, "2027-01-02");
  assert.equal(f.plan.draft.items[0].sources[1].day, "2027-01-01");
});

test("en vald färdighandlad rätt omprövar gemensam mjölk för fem återstående rätter", () => {
  const milk = (id, amount) => ({
    id,
    name: id,
    servings: 4,
    ingredients: [
      {
        ingredientId: "milk",
        name: "Mjölk",
        required: true,
        quantity: amount,
        unit: "dl",
        scaling: "Proportionell",
      },
      {
        ingredientId: `other-${id}`,
        name: `Annan ${id}`,
        required: true,
        quantity: 1,
        unit: "st",
        scaling: "Proportionell",
      },
    ],
  });
  const cards = [milk("M001", 5), milk("M002", 1.25)];
  let plan = emptyMealPlan();
  let sequence = 0;
  const apply = (action) => {
    plan = applyMealPlanAction(
      plan,
      action,
      cards,
      () => String(++sequence),
      "2027-01-02T12:00:00Z",
    );
  };
  for (let index = 0; index < 5; index++)
    apply({
      type: "add",
      recipeId: index ? "M002" : "M001",
      date: `2027-01-0${index + 2}`,
    });
  apply({ type: "generate", mealIds: plan.entries.map((entry) => entry.id) });
  let { id, items } = plan.draft;
  apply({ type: "finalizeInventory", id });
  apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      items.map((item) => [item.key, { bought: true, boughtQuantity: null }]),
    ),
  });
  assert.equal(plan.history.length, 1);
  const historyId = plan.history[0].id;
  const milkKey = items.find((item) => item.name === "Mjölk").key;
  apply({
    type: "generate",
    mealIds: [plan.entries[0].id],
    reinventoryMealIds: [plan.entries[0].id],
    reinventoryScope: "selected",
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.equal(
    plan.draft.items.find((item) => item.key === milkKey).amount,
    10,
  );
  assert.equal(
    plan.draft.items.find((item) => item.key === milkKey).sources.length,
    5,
  );
  id = plan.draft.id;
  apply({ type: "cancelInventory", id });
  assert.equal(plan.draft, null);
  assert.equal(plan.history[0].id, historyId);
  assert.equal(
    plan.entries.every((entry) =>
      isCovered(plan, mealNeeds(cards, plan.entries), entry),
    ),
    true,
  );
  apply({
    type: "generate",
    mealIds: plan.entries.map((entry) => entry.id),
    reinventoryMealIds: plan.entries.map((entry) => entry.id),
    reinventoryScope: "all",
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.equal(
    plan.draft.items.find((item) => item.key === milkKey).amount,
    10,
  );
  assert.equal(Object.keys(plan.draft.meals).length, 5);
  apply({ type: "cancelInventory", id: plan.draft.id });
  apply({
    type: "generate",
    mealIds: [plan.entries[0].id],
    reinventoryMealIds: [plan.entries[0].id],
    reinventoryScope: "ingredient",
    ingredientKey: milkKey,
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.deepEqual(
    plan.draft.items.map((item) => item.key),
    [milkKey],
  );
  assert.equal(plan.draft.items[0].amount, 10);
  id = plan.draft.id;
  apply({ type: "check", id, key: milkKey, field: "home", value: true });
  apply({ type: "check", id, key: milkKey, field: "homeQuantity", value: 6 });
  assert.equal(amountToBuy(plan.draft.items[0], plan.draft.checks[milkKey]), 4);
  apply({ type: "finalizeInventory", id });
  apply({ type: "finish", id });
  assert.equal(plan.history[0].purchased.length, 0);
  assert.equal(plan.history[1].id, historyId);
  assert.equal(plan.draft.items.find((item) => item.key === milkKey).amount, 4);
});

test("fullständig ominventering använder dagens val och förflutna rätter utesluts", () => {
  const f = fixture();
  for (const date of ["2027-01-01", "2027-01-02", "2027-01-03"])
    f.apply({ type: "add", recipeId: "M001", date });
  f.apply({
    type: "generate",
    mealIds: ["1", "2", "3"],
    reinventoryScope: "all",
    today: "2027-01-02",
    cookedMealIds: ["2"],
  });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["3"]);
  assert.equal(f.plan.draft.items[0].amount, 400);
  assert.deepEqual(f.plan.cookedToday["2027-01-02"], ["2"]);
  f.apply({ type: "cancelInventory", id: f.plan.draft.id });
  f.apply({
    type: "generate",
    mealIds: ["1", "2", "3"],
    reinventoryScope: "all",
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.equal(f.plan.draft.items[0].amount, 800);
});

test("ny inventering tar bort dagens lagade rätt från aktivt utkast utan att tappa senare behov", () => {
  const f = fixture();
  for (const date of ["2027-01-02", "2027-01-03"])
    f.apply({ type: "add", recipeId: "M001", date });
  f.apply({ type: "generate", mealIds: ["1", "2"] });
  f.apply({
    type: "generate", mealIds: ["2"], today: "2027-01-02", cookedMealIds: ["1"],
  });
  assert.deepEqual(Object.keys(f.plan.draft.meals), ["2"]);
  assert.deepEqual(f.plan.cookedToday["2027-01-02"], ["1"]);
});

test("fullständig ominventering avbruten från aktiv lista återställer tidigare kryss", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-03" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const id = f.plan.draft.id;
  const key = f.plan.draft.items[0].key;
  f.apply({ type: "check", id, key, field: "home", value: true });
  f.apply({ type: "check", id, key, field: "homeQuantity", value: 100 });
  f.apply({
    type: "generate",
    mealIds: ["1"],
    reinventoryScope: "all",
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.equal(f.plan.draft.checks[key], undefined);
  f.apply({ type: "cancelInventory", id });
  assert.equal(f.plan.draft.checks[key].homeQuantity, 100);
});

test("flytt till förflutet tar bort måltiden ur pågående ominventering", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-03" });
  f.apply({
    type: "generate",
    mealIds: ["1"],
    reinventoryScope: "all",
    today: "2027-01-02",
    cookedMealIds: [],
  });
  assert.equal(f.plan.draft.items[0].amount, 400);
  f.apply({ type: "edit", id: "1", change: { date: "2027-01-01" } });
  assert.equal(f.plan.draft, null);
  f.apply({ type: "edit", id: "1", change: { date: "2027-01-03" } });
  assert.deepEqual(
    inventoryCandidates(
      f.plan,
      mealNeeds(recipes, f.plan.entries),
      "2027-01-02",
    ).pending.map((entry) => entry.id),
    ["1"],
  );
});

test("ersatt rätt ärver inte tidigare rätts täckning", () => {
  const f = fixture();
  f.apply({ type: "add", recipeId: "M001", date: "2027-01-03" });
  f.apply({ type: "generate", mealIds: ["1"] });
  const id = f.plan.draft.id;
  f.apply({ type: "finalizeInventory", id });
  f.apply({
    type: "finish",
    id,
    confirmationChecks: Object.fromEntries(
      f.plan.draft.items.map((item) => [
        item.key,
        { bought: true, boughtQuantity: null },
      ]),
    ),
  });
  assert.equal(f.covered("1"), true);
  const historyId = f.plan.history[0].id;
  f.apply({ type: "replace", id: "1", recipeId: "M002" });
  assert.equal(f.covered("1"), false);
  assert.equal(f.plan.draft.items[0].amount, 400);
  assert.equal(f.plan.history[0].id, historyId);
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

test("snabba lokala avbockningar synkroniseras i ordning utan dubblering", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-rapid-checks-"));
  try {
    const store = mealPlanStore(path.join(dir, "plan.json"));
    let plan = await store.update(
      0,
      { type: "add", recipeId: "M001", date: "2027-01-03" },
      async () => recipes,
    );
    plan = await store.update(
      plan.revision,
      { type: "generate", mealIds: [plan.entries[0].id] },
      async () => recipes,
    );
    const { id, items } = plan.draft;
    const key = items[0].key;
    const actions = Array.from({ length: 24 }, (_, index) => ({
      type: "check",
      id,
      key,
      field: "homeQuantity",
      value: index + 1,
    }));
    const operations = actions.map(() => randomUUID());
    for (const [index, action] of actions.entries())
      plan = await store.update(
        plan.revision,
        action,
        async () => recipes,
        operations[index],
      );
    const replay = await store.update(
      2,
      actions[0],
      async () => recipes,
      operations[0],
    );
    assert.equal(replay.revision, plan.revision);
    assert.equal(replay.draft.checks[key].homeQuantity, 24);
    assert.equal((await store.read()).draft.checks[key].homeQuantity, 24);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("en offlinekö med inventering och delinköp ger samma resultat efter synkronisering", async () => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "matrik-offline-flow-"),
  );
  try {
    const store = mealPlanStore(path.join(directory, "plan.json"));
    let local = emptyMealPlan();
    const queue = [];
    const enqueue = (action) => {
      const generatedIds = [];
      const queued = {
        ...action,
        operationId: randomUUID(),
        occurredAt: "2027-01-02T12:00:00Z",
      };
      local = applyMealPlanAction(local, queued, recipes, () => {
        const id = randomUUID();
        generatedIds.push(id);
        return id;
      });
      queue.push({ action: queued, generatedIds });
      return local;
    };
    const added = enqueue({
      type: "add",
      recipeId: "M001",
      date: "2027-01-02",
    });
    const entryId = added.entries[0].id;
    enqueue({ type: "edit", id: entryId, change: { servings: 5 } });
    enqueue({ type: "recipeNote", recipeId: "M001", text: "Test offline" });
    enqueue({ type: "experience", id: entryId, text: "Fungerade bra" });
    enqueue({ type: "generate", mealIds: [entryId] });
    const draftId = local.draft.id;
    const key = local.draft.items[0].key;
    enqueue({
      type: "check",
      id: draftId,
      key,
      field: "homeQuantity",
      value: 100,
    });
    enqueue({ type: "check", id: draftId, key, field: "home", value: true });
    enqueue({ type: "check", id: draftId, key, field: "home", value: false });
    enqueue({ type: "check", id: draftId, key, field: "home", value: true });
    enqueue({ type: "manual", id: draftId, name: "Provvara", amount: "2 st" });
    enqueue({ type: "finalizeInventory", id: draftId });
    enqueue({
      type: "check",
      id: draftId,
      key,
      field: "boughtQuantity",
      value: 100,
    });
    enqueue({ type: "check", id: draftId, key, field: "bought", value: true });
    enqueue({ type: "check", id: draftId, key, field: "bought", value: false });
    enqueue({ type: "check", id: draftId, key, field: "bought", value: true });
    enqueue({ type: "finish", id: draftId });
    assert.ok(local.draft, "delinköpet ska lämna en aktiv lista");
    enqueue({ type: "bulk", id: draftId, phase: "bought", mode: "all" });
    enqueue({ type: "finish", id: draftId });
    enqueue({
      type: "generate",
      mealIds: [entryId],
      reinventoryMealIds: [entryId],
      reinventoryScope: "selected",
      today: "2027-01-02",
      cookedMealIds: [],
    });
    assert.equal(local.draft.stage, "inventory");
    assert.deepEqual(Object.keys(local.draft.meals), [entryId]);
    assert.equal(local.history.length, 2);

    let revision = 0;
    for (const [index, item] of queue.entries()) {
      const result = await store.update(
        revision,
        item.action,
        async () => recipes,
        item.action.operationId,
        item.generatedIds,
      );
      revision = result.revision;
      if (index === 0) {
        const retry = await store.update(
          0,
          item.action,
          async () => recipes,
          item.action.operationId,
          item.generatedIds,
        );
        assert.equal(
          retry.revision,
          1,
          "förlorad kvittens får inte skapa en dubbel måltid",
        );
      }
    }
    const {
      revision: _,
      appliedOperations: __,
      ...synced
    } = await store.read();
    const { revision: localRevision, ...offline } = local;
    assert.deepEqual(synced, offline);
    assert.equal(local.draft.stage, "inventory");
    assert.equal(local.history.length, 2);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("köpt mängdvara täcker även kopplad kontrollvara utan extra inköpsrunda", () => {
  const mixedRecipes = [
    {
      id: "M001",
      name: "Mängd",
      servings: 4,
      ingredients: [
        {
          ingredientId: "140",
          name: "Rapsolja",
          required: true,
          quantity: 50,
          unit: "ml",
          scaling: "Proportionell",
        },
      ],
    },
    {
      id: "M002",
      name: "Kontroll",
      servings: 4,
      ingredients: [
        {
          ingredientId: "140",
          name: "Rapsolja",
          required: true,
          purchaseMode: "Kontrollera hemma",
        },
      ],
    },
  ];
  let plan = emptyMealPlan();
  let counter = 0;
  const apply = (action) => {
    plan = applyMealPlanAction(plan, action, mixedRecipes, () =>
      String(++counter),
    );
  };
  apply({ type: "add", recipeId: "M001", date: "2027-01-01" });
  apply({ type: "add", recipeId: "M002", date: "2027-01-02" });
  apply({ type: "generate", mealIds: plan.entries.map((entry) => entry.id) });
  const id = plan.draft.id;
  assert.equal(plan.draft.items.length, 1);
  assert.equal(plan.draft.items[0].key, "140|volume");
  apply({ type: "finalizeInventory", id });
  apply({ type: "bulk", id, phase: "bought", mode: "all" });
  apply({ type: "finish", id });
  assert.equal(plan.draft, null);
  assert.ok(
    plan.entries.every((entry) =>
      isCovered(plan, mealNeeds(mixedRecipes, plan.entries), entry),
    ),
  );
});
