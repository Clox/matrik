import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig } from "../shared/quantity-engine.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";

// Historical regression coverage for the version 4 compatibility path.
import { setQuantityConfig as setLegacyConfig, defaultQuantityConfig as legacyDefaults } from "../shared/quantity-engine.js";
setLegacyConfig({ ...legacyDefaults, practicalModel: undefined });

test("kanoniska version 4 bevarar grundvärden och köksmått", () => {
  const cases = [
    ["1",525,"g",525,"525 g"], ["2",190,"g",190,"190 g"],
    ["26",675,"g",675,"675 g"], ["21",875,"g",875,"875 g"],
    ["13",1.75,"st",2,"2 st"], ["23",1.5,"klyftor",1.5,"1½ klyftor"],
    ["40",2.25,"st",2,"2 st"], ["113",11,"tsk",11,"0,55 dl"],
    ["140",2.5,"tsk",2.5,"2½ tsk","frying"], ["140",27,"msk",80/3,"4 dl","frying"],
    ["15",5.25,"dl",5,"5 dl"], ["8",5,"krm",5,"1 tsk"], ["8",4,"krm",4,"4 krm"],
    ["14",28,"g",28,"28 g"], ["111",210,"g",210,"1½ paket (210 g)"], ["98",400,"ml",400,"4 dl"],
  ];
  for (const [id, quantity, unit, expected, display, usage] of cases) {
    const line = { ingredientId:id, quantity, unit, scaling:"Proportionell" };
    const recipe = { id:"M999", servings:4, quantityUsage:usage };
    const q = calculateQuantity(line, 4, 4, recipe);
    assert.ok(Math.abs(q.practical - expected) < 1e-8, id);
    assert.equal(formatKitchenQuantity(q.practical, unit, profileFor(line, recipe)), display, id);
  }
});
test("riskkänsliga mängder och kända naturliga värden bevaras", () => {
  const line = { ingredientId:"40", quantity:2.25, unit:"st" };
  assert.equal(calculateQuantity(line, 4, 4, { id:"D999", type:"Dessert", quantityUsage:"baking" }).practical, 2.25);
  const meat = { ingredientId:"1", quantity:500, unit:"g" };
  assert.equal(calculateQuantity(meat, 4, 4, { id:"M999" }).practical, 500);
});
test("äldre sparade profiler uppgraderas med bevarade ändringar", () => {
  const old = structuredClone(defaultQuantityConfig);
  delete old.qualityStandardRevision;
  old.profiles.weight.step = 7;
  const updated = upgradeQuantityConfig(old, defaultQuantityConfig);
  assert.equal(updated.profiles.weight.step, 7);
  assert.equal(updated.version, 4);
  assert.equal(updated.qualityStandardRevision, defaultQuantityConfig.qualityStandardRevision);
  assert.deepEqual(upgradeQuantityConfig(updated, defaultQuantityConfig), updated);
});
test("ris använder endast godkända ingrediensspecifika volymfaktorer", () => {
  const config = structuredClone(defaultQuantityConfig);
  const line = { ingredientId:"29", quantity:300, unit:"g" };
  const recipe = { id:"M999" };
  config.conversions.push({ ingredientId:"29", from:"dl", to:"g", factor:75,
    approved:true, source:"Dokumenterad testmätning för aktuell rissort", kind:"estimated" });
  let profile = profileFor(line, recipe, config);
  assert.equal(formatKitchenQuantity(calculateQuantity(line, 4, 4, recipe, config).practical, "g", profile), "4 dl");
  config.conversions.at(-1).approved = false;
  profile = profileFor(line, recipe, config);
  assert.equal(profile.culinary?.reference, null);
});
