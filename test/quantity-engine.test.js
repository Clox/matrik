import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateQuantity,
  convertQuantity,
  quantityInBase,
  purchaseQuantity,
  presentation,
  defaultQuantityConfig,
  formatQuantity,
  kitchenMeasure,
} from "../shared/quantity-engine.js";
import { shoppingList, remainingPurchase } from "../shared/shopping-list.js";
import { ingredientCost, recipeCost } from "../shared/pricing.js";
import {
  renderQuantitySteps,
  validateInstructionSets,
} from "../shared/instruction-quantities.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";
import {
  applyMealPlanAction,
  emptyMealPlan,
  isCovered,
  mealNeeds,
  amountToBuy,
} from "../shared/meal-plan.js";

const line = (id, quantity, unit = "st", extra = {}) => ({
  ingredientId: String(id),
  name: "Ingrediens " + id,
  quantity,
  unit,
  required: true,
  scaling: "Proportionell",
  ...extra,
});
const recipe = (id, ingredients) => ({
  id,
  name: id,
  servings: 4,
  ingredients,
});
const entry = (recipeId, servings = 4) => ({
  id: recipeId,
  recipeId,
  servings,
  date: "2027-01-02",
});

test("lök skalas från originalet och inköpssteg tillämpas efter lager", () => {
  const r = recipe("M001", [line(3, 2)]);
  assert.equal(calculateQuantity(r.ingredients[0], 3, 4, r).practical, 1.5);
  const item = shoppingList([r], [entry("M001", 3)])[0];
  for (const [home, buy] of [
    [0, 2],
    [0.5, 1],
    [1, 1],
    [2, 0],
  ])
    assert.equal(remainingPurchase(item, Math.max(0, item.amount - home)), buy);
  assert.equal(
    recipeCost(r, 3, { 3: { price: 10, amount: 1, unit: "st" } }).known,
    15,
  );
  const b = recipe("M002", [line(3, 0.5)]);
  const a = recipe("M003", [line(3, 0.5)]);
  const sum = shoppingList([a, b], [entry("M003"), entry("M002")])[0];
  assert.equal(sum.amount, 1);
  assert.equal(remainingPurchase(sum), 1);
});
test("enheter normaliseras utan dimensionsgissning", () => {
  const a = recipe("M001", [
    line(28, 500, "g"),
    line(4, 2, "dl"),
    line(6, 1, "msk"),
  ]);
  const b = recipe("M002", [
    line(28, 0.8, "kg"),
    line(4, 150, "ml"),
    line(6, 2, "tsk"),
  ]);
  const list = shoppingList([a, b], [entry(a.id), entry(b.id)]);
  assert.equal(list.find((x) => x.ingredientId === "28").total, 1300);
  assert.equal(list.find((x) => x.ingredientId === "4").total, 350);
  assert.equal(
    amountToBuy(
      list.find((x) => x.ingredientId === "4"),
      { home: true, homeQuantity: 1.5 },
    ),
    2,
  );
  assert.equal(list.find((x) => x.ingredientId === "6").total, 25);
  assert.equal(convertQuantity(1, "krm", "ml"), 1);
  assert.equal(
    ingredientCost({ price: 10, amount: 1, unit: "ml" }, 1, "krm").amount,
    10,
  );
  assert.equal(convertQuantity(1, "dl", "g"), null);
  assert.equal(
    ingredientCost({ price: 10, amount: 1, unit: "g" }, 1, "dl", "999").status,
    "conversion-needed",
  );
  const c = recipe("M003", [
    line(999, 500, "g"),
    line(998, 1, "st"),
    line(999, 1, "st"),
  ]);
  assert.equal(shoppingList([c], [entry(c.id)]).length, 3);
});
test("profiler bevarar små mängder, bakning och ursprung", () => {
  const oil = calculateQuantity(line(140, 27, "msk"), 8, 4);
  assert.equal(
    presentation(oil.practical, "msk", { preferred: ["dl"] }).unit,
    "dl",
  );
  assert.deepEqual(presentation(400, "ml", { preferred: ["dl"] }), {
    amount: 4,
    unit: "dl",
  });
  assert.equal(calculateQuantity(line(8, 0.01, "tsk"), 1, 4).practical, 0.0025);
  assert.equal(
    calculateQuantity(line(40, 1, "st"), 1, 4, { id: "D001" }).practical,
    0.25,
  );
  assert.equal(
    calculateQuantity(line(40, 1, "st"), 2, 4, { id: "M010" }).practical,
    0.5,
  );
  const l = line(3, 2);
  for (const count of [4, 9, 2, 4]) {
    const q = calculateQuantity(l, count, 4);
    assert.ok(q.practical > 0);
    assert.equal(l.quantity, 2);
  }
  assert.equal(calculateQuantity(l, 4, 4).practical, 2);
  assert.equal(formatQuantity(1.5, "sv"), "1,5");
  for (let i = 1; i <= 100; i++) {
    assert.equal(quantityInBase(i / 10, "dl"), i * 10);
    assert.ok(purchaseQuantity(i / 10, "st") >= i / 10 - 1e-10);
  }
});
test("förpackningar summeras före avrundning", () => {
  const a = recipe("M001", [
    line(98, 0.5, "burk", { packageSize: "6 burkar" }),
  ]);
  const b = recipe("M002", [
    line(98, 0.5, "burk", { packageSize: "6 burkar" }),
  ]);
  const item = shoppingList([a, b], [entry(a.id), entry(b.id)])[0];
  assert.equal(item.amount, 1);
  assert.equal(item.packages.count, 1);
});
test("godkänd omräkning kräver källa och normaliserar enheter", () => {
  const conversion = {
    ingredientId: "999",
    from: "dl",
    to: "g",
    factor: 60,
    kind: "estimated",
    source: "Testkälla",
    approved: true,
  };
  assert.equal(convertQuantity(200, "ml", "kg", conversion), 0.12);
  const config = structuredClone(defaultQuantityConfig);
  config.conversions = [conversion];
  const old = defaultQuantityConfig.conversions;
  // Conversion arithmetic is verified independently of the active configuration.
  assert.deepEqual(validateQuantityConfig(config), []);
  assert.ok(
    validateQuantityConfig({
      ...config,
      conversions: [{ ...conversion, source: "" }],
    }).length,
  );
  assert.deepEqual(defaultQuantityConfig.conversions, old);
});
test("instruktionsandelar och rester följer samma mängd på svenska och spanska", () => {
  const r = recipe("M001", [line(4, 4, "dl")]);
  const steps = [
    {
      text: { sv: "Använd {a}.", es: "Usa {a}." },
      refs: { a: { ingredientId: "4", mode: "share", share: 0.75 } },
    },
    {
      text: { sv: "Tillsätt {b}.", es: "Añade {b}." },
      refs: { b: { ingredientId: "4", mode: "remainder" } },
    },
  ];
  validateInstructionSets(r, { full: steps });
  assert.deepEqual(renderQuantitySteps(r, steps, 8, "sv"), [
    "Använd 6 dl.",
    "Tillsätt 2 dl.",
  ]);
  assert.deepEqual(renderQuantitySteps(r, steps, 8, "es"), [
    "Usa 600 ml.",
    "Añade 200 ml.",
  ]);
  assert.throws(
    () => renderQuantitySteps(r, [...steps, steps[0]], 8, "sv"),
    /överstiger/,
  );
});
test("ändrade portioner bevarar kvitto och ger endast nytt behov", () => {
  const recipes = [recipe("M001", [line(3, 2)])];
  let plan = emptyMealPlan(),
    seq = 0;
  const apply = (action) => {
    plan = applyMealPlanAction(
      plan,
      action,
      recipes,
      () => String(++seq),
      "2027-01-02T12:00:00Z",
    );
  };
  apply({ type: "add", recipeId: "M001", date: "2027-01-02", servings: 4 });
  const meal = plan.entries[0].id;
  apply({ type: "generate", mealIds: [meal] });
  const { id, items } = plan.draft;
  apply({ type: "finalizeInventory", id });
  apply({
    type: "finish",
    id,
    confirmationChecks: {
      [items[0].key]: { bought: true, boughtQuantity: null },
    },
  });
  const history = structuredClone(plan.history);
  apply({ type: "edit", id: meal, change: { servings: 6 } });
  assert.deepEqual(plan.history, history);
  assert.equal(
    isCovered(plan, mealNeeds(recipes, plan.entries), plan.entries[0]),
    false,
  );
  assert.equal(plan.draft.items[0].amount, 1);
});

test("små mängder visas och kryddmått kan kombineras", () => {
  assert.notEqual(formatQuantity(0.00000001, "sv"), "0");
  assert.deepEqual(kitchenMeasure(35, "ml", { id: "spice" }, "sv"), {
    amount: "2 msk + 1",
    unit: "tsk",
  });
});
