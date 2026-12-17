import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuantity, profileFor, formatKitchenQuantity, quantityUncertain, defaultQuantityConfig,
  setQuantityConfig, purchaseQuantity } from "../shared/quantity-engine.js";
import { commercialPackage, packageGrams } from "../shared/culinary-quantity.js";
import { shoppingList, remainingPurchase } from "../shared/shopping-list.js";
import { publicCatalog, publicRecipe, householdRecipes, preservePrivateRecipe } from "../shared/catalog-privacy.js";
import { emptyMealPlan, applyMealPlanAction } from "../shared/meal-plan.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";

const line = (id, quantity, unit, extra={}) => ({ ingredientId: id, name: "Råvara", quantity, unit, required: true, scaling: "Proportionell", ...extra });
const q = (id,n,u,usage="normal") => calculateQuantity(line(id,n,u),4,4,{id:"M999",quantityUsage:usage});
// Historical regression coverage for the version 4 compatibility path.
import { setQuantityConfig as setLegacyConfig, defaultQuantityConfig as legacyDefaults } from "../shared/quantity-engine.js";
setLegacyConfig({ ...legacyDefaults, practicalModel: undefined });

test("mänskliga mått väljs efter mängd och användning", () => {
  for (const [id,n,u,usage,expected] of [
    ["25",1.125,"dl","normal",1.1],["25",2.3,"dl","normal",2.3],["25",4.87,"dl","normal",5],
    ["140",2.5,"tsk","frying",2.5],["140",2.3,"msk","frying",2],["140",6.8,"msk","frying",100/15],
    ["140",27,"msk","frying",400/15],["2",187.5,"g","normal",190],["1",876,"g","normal",900],
    ["40",2.25,"st","normal",2],["40",3.75,"st","normal",4],["3",1.5,"st","normal",1.5],
  ]) assert.ok(Math.abs(q(id,n,u,usage).practical-expected)<1e-8, `${id} ${n}`);
  const frying=q("140",12.5,"ml","frying"), baking=q("140",12.5,"ml","baking");
  assert.equal(frying.practical,12.5); assert.equal(baking.practical,12.5);
  assert.equal(baking.precisionLevel,"high");
  assert.equal(q("118",0.125,"tsk","baking").practical,0.125);
  assert.ok(q("8",0.01,"tsk").practical>0);
});
test("köksmått och språk följer samma praktiska mängd", () => {
  const p=profileFor(line("155",75,"ml"));
  assert.equal(formatKitchenQuantity(75,"ml",p),"¾ dl");
  assert.equal(formatKitchenQuantity(75,"ml",p,"es"),"75 ml");
  assert.equal(formatKitchenQuantity(35,"ml",p),"35 ml");
  assert.equal(formatKitchenQuantity(35,"ml",p,"es"),"35 ml");
  assert.equal(quantityUncertain({quantityMode:"Ungefärlig"}),false);
  assert.equal(quantityUncertain({quantityMode:"Ungefärlig",note:"Efter smak"}),true);
});
test("receptreferens och kommersiella förpackningar hålls isär", () => {
  for (const [n,expected,shown] of [[70,70,"½ paket (70 g)"],[125,125,"125 g"],[140,140,"1 paket (140 g)"],
    [150,150,"150 g"],[210,210,"1½ paket (210 g)"],[280,280,"2 paket (280 g)"]]) {
    const l=line("111",n,"g"), r={id:"M999",servings:4,ingredients:[l]};
    const x=calculateQuantity(l,4,4,r);
    assert.equal(x.practical,expected);
    assert.equal(formatKitchenQuantity(x.practical,"g",profileFor(l,r)),shown);
  }
  const r={id:"M999",servings:4,ingredients:[line("111",210,"g")]}, entries=[{recipeId:r.id,servings:4}];
  const item=shoppingList([r],entries,{packagePreferences:{"111":{packageId:"bacon-tulip-125"}}})[0];
  assert.equal(item.amount,210);
  assert.equal(remainingPurchase(item,100),125);
  assert.equal(item.commercialPackage.netG,125);
  assert.equal(commercialPackage(defaultQuantityConfig,"111",{market:"es-ES"}),null);
  assert.equal(packageGrams({netG:400,drainedG:240},"drained"),240);
  assert.equal(packageGrams({netG:400},"drained"),null);
  assert.equal(purchaseQuantity(241,"g",null,{netG:400,drainedG:240,basis:"drained"}),480);
  const unknown=line("14",1,"påse");
  assert.equal(calculateQuantity(unknown,4,4).practical,1);
  assert.equal(profileFor(unknown).culinary,undefined);
});
test("ris använder dokumenterat volymmått endast för angiven rissort", () => {
  const known=line("29",300,"g",{purchaseNote:"Basmatiris"}), unknown=line("29",300,"g");
  let a=calculateQuantity(known,4,4), b=calculateQuantity(unknown,4,4);
  assert.equal(formatKitchenQuantity(a.practical,"g",profileFor(known)),"4¼ dl");
  assert.equal(b.estimated,false);
  assert.equal(formatKitchenQuantity(b.practical,"g",profileFor(unknown)),"300 g");
});
test("äldre förpackningsmått kräver en uttrycklig receptreferens", () => {
  const raw={id:"M007",ingredients:[line("14",1,"påse"),line("17",1,"burk"),line("18",1,"påse")]};
  const projected=publicRecipe(raw);
  assert.deepEqual(projected.ingredients.map(x=>[x.quantity,x.unit]),[[28,"g"],[230,"ml"],[1,"påse"]]);
  assert.equal(raw.ingredients[0].unit,"påse");
  assert.ok(projected.ingredients[0].quantityReference.source);
  assert.equal(publicRecipe({...raw,id:"M999"}).ingredients[0].unit,"påse");
  const r={id:"M999",servings:4,ingredients:[line("111",210,"g",{packageSize:"120 g"})]};
  const item=shoppingList([r],[{recipeId:r.id,servings:4}])[0];
  assert.equal(remainingPurchase(item,100),120);
});
test("privata ingredienser och texter stannar i valt hushåll", () => {
  const privateLine=line("20",1,"dl",{scaling:"Personspecifik",name:"Privat",note:"Privat kommentar"});
  const original={id:"M007",name:"Tacos",servings:4,recipe:"Privat text",ingredients:[line("3",2,"st"),privateLine]};
  const raw={recipes:[original],ingredientOptions:[{id:"3",name:"Lök"},{id:"20",name:"Privat"}]};
  const projected=publicCatalog(raw);
  assert.equal(projected.recipes[0].ingredients.length,1);
  assert.ok(!JSON.stringify(projected).includes("Privat"));
  assert.equal(raw.recipes[0].ingredients.length,2);
  assert.throws(()=>preservePrivateRecipe(original,{...projected.recipes[0],recipe:"Ändrad"}),/privata/);
  const saved=preservePrivateRecipe(original,projected.recipes[0]);
  assert.equal(saved.ingredients.length,2); assert.equal(saved.recipe,"Privat text");
  const plan=applyMealPlanAction(emptyMealPlan(),{type:"privateIngredient",operation:"add",recipeId:"M007",
    name:"Egen växtbaserad grädde",quantity:1,unit:"dl"},projected.recipes,()=>"private-id");
  assert.equal(householdRecipes(projected.recipes,plan)[0].ingredients.length,2);
  assert.equal(householdRecipes(projected.recipes,emptyMealPlan())[0].ingredients.length,1);
  assert.equal(calculateQuantity(householdRecipes(projected.recipes,plan)[0].ingredients[1],12,4).practical,1);
});
test("version två med egna regler uppgraderas utan att förlora dem", () => {
  const old=structuredClone(defaultQuantityConfig);old.version=2;delete old.culinary;old.profiles.weight.step=7;
  const updated=upgradeQuantityConfig(old,defaultQuantityConfig);
  assert.equal(updated.version,4);assert.equal(updated.profiles.weight.step,7);
  assert.ok(updated.culinary.legacyProfiles.includes("weight"));
  assert.deepEqual(validateQuantityConfig(updated),[]);
  const invalid=structuredClone(updated);invalid.culinary.packages[0].drainedG=999;
  assert.ok(validateQuantityConfig(invalid).length);
  setQuantityConfig(defaultQuantityConfig);
});
