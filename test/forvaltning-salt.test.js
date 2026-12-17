import test from "node:test";
import assert from "node:assert/strict";
import { rankQuantity } from "../shared/practical-quantity.js";
import { defaultQuantityConfig as config, formatKitchenQuantity } from "../shared/quantity-engine.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";
import { checkRecipe } from "../shared/recipe-quality.js";
import { reconcileEditorialImport } from "../shared/editorial-review.js";
import plan from "../data/editorial-v5-review.json" with { type: "json" };
import evidence from "../data/product-reference-evidence.json" with { type: "json" };

test("salt använder praktiska kandidater inom båda toleranserna", () => {
  const rank = x => rankQuantity(x, "volume", "salt", config.practicalModel).amount;
  assert.equal(formatKitchenQuantity(rank(6.5625), "ml"), "1¼ tsk");
  assert.equal(formatKitchenQuantity(rank(15.625), "ml"), "1 msk");
  assert.equal(rankQuantity(6.5625, "volume", "precise", config.practicalModel).amount, 6.5625);
  assert.notEqual(rank(14), 15);
  assert.equal(rank(9.375), 9.375);
  const saved = structuredClone(config.practicalModel);
  delete saved.roles.salt.candidateStepAbove;
  assert.ok(Math.abs(rankQuantity(9.375, "volume", "salt", saved).amount - 9.375) <= 9.375 * 0.05);
});
test("naturliga grundmått ger ingen grundmåttsvarning", () => {
  for (const [name, quantity, unit] of [["Ost",120,"g"],["Maränger",120,"g"],["Vetemjöl",2.5,"msk"]]) {
    const issues = checkRecipe({id:"M999", name:"Test", servings:4, ingredients:[
      {ingredientId:"999", name, quantity, unit, quantityRole:"main"}
    ]});
    assert.ok(!issues.some(i => i.code === "base-measure"), name);
  }
  const issues = checkRecipe({id:"M999",name:"Test",servings:4,ingredients:[
    {ingredientId:"999",name:"Potatis",quantity:123.75,unit:"g",quantityRole:"main"}
  ]});
  assert.ok(issues.some(i => i.code === "base-measure"));
});
test("import återapplicerar endast granskade källvärden och stoppar konflikter", () => {
  const e = plan.recipes.find(e => e.recipe === "M034");
  const source = {recipes:[{id:e.recipe,ingredients:[{ingredientId:e.ingredient,...e.before}]}],ingredientOptions:[]};
  const original = structuredClone(source);
  const first = reconcileEditorialImport(source,plan);
  assert.deepEqual(source,original);
  assert.deepEqual(first.catalog.recipes[0].ingredients[0],{ingredientId:e.ingredient,...e.after});
  assert.equal(reconcileEditorialImport(first.catalog,plan).changes.length,0);
  source.recipes[0].ingredients[0].quantity = 987;
  assert.throws(() => reconcileEditorialImport(source,plan),/har ändrats/);
});
test("uppgradering bevarar anpassade saltgränser", () => {
  const old = structuredClone(config);
  old.qualityStandardRevision = 1;
  old.practicalModel.roles.salt.absolute.volume = 0.1;
  delete old.practicalModel.roles.salt.overAbsolute;
  const updated = upgradeQuantityConfig(old,config);
  assert.equal(updated.practicalModel.roles.salt.absolute.volume,0.1);
  assert.equal(updated.qualityStandardRevision,config.qualityStandardRevision);
});
test("produktreferenser har spårbar källa och prisbas", () => {
  for (const e of evidence) {
    const p = config.culinary.packages.find(p => p.id === e.packageId);
    assert.ok(p && p.kind === "product" && p.source === e.source);
    assert.ok(p.netG > 0 && (p.drainedG == null || p.drainedG <= p.netG));
    assert.ok(e.observedAt && e.priceBasis === "package" && e.priceEstimateSEK > 0);
  }
});
