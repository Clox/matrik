import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateQuantity, defaultQuantityConfig, formatKitchenQuantity,
  convertQuantity, practicalPart, setQuantityConfig,
} from "../shared/quantity-engine.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";
import previous from "../data/quantity-v1-defaults.json" with { type: "json" };

const scaled = (ingredientId, quantity, unit, portions = 1, base = 1.01, recipe = {}) =>
  calculateQuantity({ ingredientId, quantity, unit }, portions, base, recipe);

// Historical regression coverage for the version 4 compatibility path.
import { setQuantityConfig as setLegacyConfig, defaultQuantityConfig as legacyDefaults } from "../shared/quantity-engine.js";
setLegacyConfig({ ...legacyDefaults, practicalModel: undefined });

test("mängdberoende steg ger användbara mängder utan att utplåna små mängder", () => {
  assert.equal(scaled("3", 1.212, "st").practical, 1);
  assert.equal(scaled("3", 1.717, "st").practical, 1.5);
  assert.equal(scaled("40", 1.818, "st").practical, 2);
  assert.equal(scaled("8", 5.555, "ml").practical, 5);
  assert.equal(scaled("140", 34.845, "ml").practical, 35);
  assert.equal(scaled("140", 409.04, "ml").practical, 400);
  const tiny = scaled("40", 0.1, "st");
  assert.ok(tiny.practical > 0 && tiny.practical <= tiny.exact * 1.3);
});

test("köksmått och lokalisering bevarar mängden", () => {
  assert.equal(formatKitchenQuantity(1700, "g"), "1,7 kg");
  assert.equal(formatKitchenQuantity(35, "ml", { id: "oil" }), "35 ml");
  assert.equal(formatKitchenQuantity(35, "ml", { id: "oil" }, "es"), "35 ml");
  assert.equal(formatKitchenQuantity(22.5, "ml", { id: "oil" }), "1½ msk");
  assert.equal(formatKitchenQuantity(3.75, "ml", { id: "spice" }, "es"), "¾ cdta.");
  assert.equal(formatKitchenQuantity(2, "dl", null, "es"), "200 ml");
  assert.equal(convertQuantity(1, "dl", "g", defaultQuantityConfig.conversions.find(c => c.ingredientId === "47")), 95);
  assert.equal(convertQuantity(1, "dl", "g"), null);
});

test("delmängd och rest behåller totalsumman även för små portioner", () => {
  for (const total of [0.1, 0.5, 1.5, 17.5, 225]) {
    const part = practicalPart(total, 0.5, "g", { id: "weight" });
    assert.ok(part > 0 && part < total);
    assert.ok(Math.abs(part + (total - part) - total) < 1e-8);
  }
  const sensitive = scaled("25", 150, "g", 1, 4, { id: "D001" });
  assert.equal(sensitive.precisionLevel, "high");
  assert.equal(sensitive.practical, 37.5);
});

test("uppgradering av sparade regler bevarar administratörens ändringar", () => {
  const saved = structuredClone(previous);
  saved.profiles.half.step = 0.25;
  saved.overrides["M001:3"] = "quarter";
  const updated = upgradeQuantityConfig(saved, defaultQuantityConfig);
  assert.equal(updated.version, 4);
  assert.equal(updated.profiles.half.step, 0.25);
  assert.equal(updated.overrides["M001:3"], "quarter");
  assert.ok(updated.annotations.M014);
  assert.deepEqual(validateQuantityConfig(updated), []);
  setQuantityConfig(defaultQuantityConfig);
});
