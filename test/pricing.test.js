import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ingredientCost, planCost, recipeCost } from "../shared/pricing.js";
import {
  measureRelations,
  ratesFromRelations,
} from "../shared/price-measure-editor.js";
import seedMeasures from "../data/price-measures.json" with { type: "json" };

const prices = {
  39: { price: 16, amount: 1, unit: "l" },
  25: { price: 20, amount: 2, unit: "kg" },
  40: { price: 30, amount: 10, unit: "st" },
  41: { price: 12, amount: 1, unit: "burkar" },
};
const recipe = {
  id: "T001",
  servings: 4,
  ingredients: [
    {
      ingredientId: "39",
      name: "Mjölk",
      quantity: 2,
      unit: "dl",
      required: true,
      scaling: "Proportionell",
    },
    {
      ingredientId: "40",
      name: "Ägg",
      quantity: 2,
      unit: "st",
      required: true,
      scaling: "Hela enheter",
      alternatives: [
        {
          ingredientId: "41",
          name: "Bönor",
          quantity: 1,
          unit: "burkar",
          scaling: "Hela enheter",
        },
      ],
    },
  ],
};

test("pris räknas för använd mängd i kompatibla enheter och kända ingrediensmått", () => {
  assert.equal(ingredientCost(prices["39"], 2, "dl").amount, 3.2);
  assert.equal(
    ingredientCost({ price: 20, amount: 1, unit: "kg" }, 250, "g").amount,
    5,
  );
  assert.equal(ingredientCost(prices["25"], 1, "msk", "25").amount, 0.09);
  assert.equal(ingredientCost(prices["40"], 2, "st").amount, 6);
  assert.equal(
    ingredientCost(prices["25"], 1, "st", "25").status,
    "conversion-needed",
  );
});

test("portioner och valt alternativ påverkar pris utan att ändra recept eller plan", () => {
  const before = structuredClone(recipe);
  assert.equal(recipeCost(recipe, 4, prices).known, 9.2);
  assert.equal(recipeCost(recipe, 8, prices).known, 18.4);
  const choice = { 40: { ingredientId: "41", included: true } };
  assert.equal(recipeCost(recipe, 4, prices, choice).known, 15.2);
  assert.deepEqual(recipe, before);
  const entries = [
    { recipeId: "T001", servings: 4, choices: {} },
    { recipeId: "T001", servings: 8, choices: choice },
  ];
  const total = planCost(entries, [recipe], prices);
  assert.equal(total.meals, 2);
  assert.equal(total.portions, 12);
  assert.ok(Math.abs(total.known - 39.6) < 1e-9);
  assert.deepEqual(entries[0].choices, {});
});

test("saknad källa och osäker omräkning blir luckor, inte tysta nollor", () => {
  assert.equal(ingredientCost(null, 2, "dl").status, "missing-price");
  assert.equal(
    ingredientCost({ price: 20, amount: 1, unit: "kg" }, 2, "dl").status,
    "conversion-needed",
  );
  const result = recipeCost(recipe, 4, { 39: prices["39"] });
  assert.equal(result.known, 3.2);
  assert.equal(result.complete, false);
  assert.equal(result.gaps[0].status, "missing-price");
});

test("manuell prisändring gäller samma ingrediens-ID och lagras separat", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-prices-"));
  process.env.MATRIK_PRICES_FILE = path.join(dir, "prices.json");
  try {
    const { readPrices, updatePrice } = await import(
      `../server/prices.js?test=${Date.now()}`
    );
    const old = recipeCost(recipe, 4, prices).known;
    const reference = updatePrice("39", {
      product: "Mjölk",
      price: 20,
      amount: 1,
      unit: "l",
    });
    assert.equal(readPrices()["39"].price, 20);
    assert.equal(
      recipeCost(recipe, 4, { ...prices, 39: reference }).known,
      old + 0.8,
    );
    assert.throws(() =>
      updatePrice("39", { price: 10, amount: 0, unit: "kg" }),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.MATRIK_PRICES_FILE;
  }
});

test("prisomräkning kan ändras och återställas från isolerad säkerhetskopia", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-price-backup-"));
  const priceFile = path.join(dir, "prices.json");
  const measureFile = path.join(dir, "price-measures.json");
  process.env.MATRIK_PRICES_FILE = priceFile;
  process.env.MATRIK_PRICE_MEASURES_FILE = measureFile;
  try {
    const { readPrices, readPriceMeasures, updatePrice, updatePriceMeasure } =
      await import(`../server/prices.js?backup=${Date.now()}`);
    updatePrice("119", {
      product: "Kranvatten",
      price: 0,
      amount: 1,
      unit: "l",
      kind: "estimated",
    });
    updatePriceMeasure("111", {
      rates: { mass: 1, slice: 18 },
      note: "18 g/skiva",
    });
    const expected = ingredientCost(
      readPrices()["111"],
      8,
      "skivor",
      "111",
      readPriceMeasures(),
    );
    assert.equal(expected.status, "priced");
    assert.equal(readPrices()["119"].price, 0);
    execFileSync(process.execPath, ["scripts/backup-meal-plan.js"], {
      cwd: path.resolve(import.meta.dirname, ".."),
      env: { ...process.env, MATRIK_BACKUP_DATA_DIR: dir },
    });
    const priceBackup = fs.readdirSync(path.join(dir, "backups", "prices"))[0];
    const measureBackup = fs.readdirSync(
      path.join(dir, "backups", "price-measures"),
    )[0];
    updatePrice("119", { product: "Vatten", price: 2, amount: 1, unit: "l" });
    updatePriceMeasure("111", {
      rates: { mass: 1, slice: 25 },
      note: "25 g/skiva",
    });
    fs.copyFileSync(
      path.join(dir, "backups", "prices", priceBackup),
      priceFile,
    );
    fs.copyFileSync(
      path.join(dir, "backups", "price-measures", measureBackup),
      measureFile,
    );
    assert.equal(readPrices()["119"].price, 0);
    assert.equal(readPriceMeasures()["111"].rates.slice, 18);
    assert.equal(
      ingredientCost(
        readPrices()["111"],
        8,
        "skivor",
        "111",
        readPriceMeasures(),
      ).amount,
      expected.amount,
    );
    updatePriceMeasure("111", { rates: {}, note: "Omräkning borttagen" });
    assert.equal(
      ingredientCost(
        readPrices()["111"],
        8,
        "skivor",
        "111",
        readPriceMeasures(),
      ).status,
      "conversion-needed",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.MATRIK_PRICES_FILE;
    delete process.env.MATRIK_PRICE_MEASURES_FILE;
  }
});

test("begripliga prisrelationer bevarar alla befintliga omräkningar", () => {
  for (const [id, measure] of Object.entries(seedMeasures)) {
    const relations = measureRelations(measure.rates);
    assert.ok(relations.length, `Saknar visad relation för ${id}`);
    const rates = ratesFromRelations(relations);
    const families = Object.keys(measure.rates);
    for (const from of families)
      for (const to of families)
        assert.ok(
          Math.abs(
            rates[from] / rates[to] - measure.rates[from] / measure.rates[to],
          ) < 1e-10,
          `${id}: ${from}/${to}`,
        );
  }
  assert.deepEqual(measureRelations(seedMeasures["111"].rates), [
    { sourceUnit: "skiva", targetUnit: "g", value: 17.5 },
  ]);
  assert.deepEqual(ratesFromRelations([]), {});
  assert.throws(() =>
    ratesFromRelations([{ sourceUnit: "st", targetUnit: "g", value: 0 }]),
  );
});
