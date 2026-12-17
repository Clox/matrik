import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig as defaults } from "../shared/quantity-engine.js";
import { publicRecipe } from "../shared/catalog-privacy.js";
import { ingredientCost, recipeCost } from "../shared/pricing.js";
import { shoppingList } from "../shared/shopping-list.js";
import { renderQuantitySteps, annotationSteps } from "../shared/instruction-quantities.js";
import legacyInstructions from "../data/quantity-instructions.json" with { type: "json" };
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";

const line=(id,quantity,unit)=>({ingredientId:id,name:"Ingrediens",quantity,unit,required:true,scaling:"Proportionell"});
const show=(id,n,unit,usage="normal",lang="sv")=>{
  const l=line(id,n,unit), r={id:"M999",quantityUsage:usage};
  const q=calculateQuantity(l,4,4,r);
  return [q,formatKitchenQuantity(q.practical,unit,profileFor(l,r),lang)];
};
// Historical regression coverage for the version 4 compatibility path.
import { setQuantityConfig as setLegacyConfig, defaultQuantityConfig as legacyDefaults } from "../shared/quantity-engine.js";
setLegacyConfig({ ...legacyDefaults, practicalModel: undefined });

test("vanliga köksmått och känslig bakning använder olika precision",()=>{
  assert.equal(show("113",11,"tsk","dessert")[1],"3¾ msk");
  assert.equal(show("25",1.125,"dl","baking")[1],"1,1 dl");
  assert.equal(show("8",.75,"krm")[1],"1 krm");
  assert.equal(show("8",4,"krm")[1],"4 krm");
  assert.equal(show("8",5,"krm")[1],"1 tsk");
  assert.equal(show("114",.5,"msk")[1],"1½ tsk");
  assert.equal(show("114",1.5,"tsk","dessert")[1],"1½ tsk");
  assert.equal(show("12",1.75,"st")[0].practical,2);
  assert.equal(show("15",5.25,"dl")[1],"5 dl");
  for(const [id,n,u] of [["3",1.5,"st"],["22",1.5,"st"],["24",1.5,"msk"],["140",1.5,"msk"]])
    assert.equal(show(id,n,u)[0].practical,n);
  assert.equal(show("40",4.5,"st","normal")[0].practical,5);
  assert.equal(show("40",2.25,"st","dessert")[0].practical,2.25);
  assert.equal(show("40",2.25,"st","normal")[0].practical,2);
  assert.equal(show("25",1.125,"dl","baking","es")[1],"110 ml");
});
test("bacon behåller vikt och visar bara hela eller halva referenspaket",()=>{
  assert.equal(show("111",300,"g")[1],"300 g");
  assert.equal(show("111",210,"g")[1],"1½ paket (210 g)");
  assert.equal(show("111",125,"g")[0].practical,125);
  const projected=publicRecipe({id:"M013",ingredients:[line("111",8,"skivor")]});
  assert.equal(projected.ingredients[0].quantity,160);
  assert.equal(projected.ingredients[0].unit,"g");
  assert.match(projected.ingredients[0].quantityReference.source,/livsmedelsverket/);
});
test("tacokrydda har produktbunden prisomräkning och okänd produkt ger lucka",()=>{
  const projected=publicRecipe({id:"M007",servings:4,ingredients:[line("14",1,"påse")]});
  assert.equal(projected.ingredients[0].quantity,28);
  assert.equal(projected.ingredients[0].unit,"g");
  const price={price:14,amount:1,unit:"påse",url:"https://www.mathem.se/se/products/7637-santa-maria-taco-kryddmix-mild/"};
  assert.equal(ingredientCost(price,14,"g","14").amount,7);
  assert.equal(ingredientCost({...price,url:"https://example.org/"},14,"g","14").status,"conversion-needed");
  assert.equal(recipeCost(projected,4,{"14":price}).known,14);
  const other=publicRecipe({id:"M056",ingredients:[line("14",1,"msk")]});
  assert.equal(other.ingredients[0].quantity,8.4);
  assert.equal(other.ingredients[0].unit,"g");
});
test("okänd förpackning blir kontrollvara och saknar beräknat pris",()=>{
  const recipe=publicRecipe({id:"M034",servings:4,ingredients:[line("98",2,"burkar")]});
  assert.equal(recipe.ingredients[0].packageSizeUnknown,true);
  assert.equal(shoppingList([recipe],[{recipeId:"M034",servings:4}])[0].checkOnly,true);
  assert.equal(recipeCost(recipe,4,{"98":{price:20,amount:1,unit:"burk"}}).complete,false);
  assert.equal(publicRecipe({...recipe,ingredients:[line("98",400,"ml")]}).ingredients[0].packageSizeUnknown,undefined);
});
test("delmängder fördelas kumulativt och rester motsvarar totalen",()=>{
  const recipe={id:"M999",servings:4,ingredients:[line("15",5.25,"dl")]};
  const steps=[{text:{sv:"Använd {a}, {b} och {c}."},refs:{
    a:{ingredientId:"15",mode:"share",share:1/3},
    b:{ingredientId:"15",mode:"share",share:1/3},
    c:{ingredientId:"15",mode:"remainder"}
  }}];
  const result=renderQuantitySteps(recipe,steps,4,"sv",(n)=>String(n))[0];
  const numbers=result.match(/\d+(?:\.\d+)?/g).map(Number);
  assert.ok(Math.abs(numbers.reduce((a,b)=>a+b,0)-5)<1e-8);
  assert.ok(numbers.every(n=>n>0));
});
test("skalade instruktioner behåller vattnets namn och böjer antal",()=>{
  const source=legacyInstructions.M001.full[0].source;
  const recipe={id:"M001",servings:4,recipe:source,ingredients:[
    line("155",3,"dl"),line("3",2,"st"),line("23",2,"klyftor"),line("22",2,"st"),
    line("1",700,"g"),line("2",250,"g"),line("24",2,"msk"),line("25",1,"msk"),
    line("6",1,"msk"),line("26",800,"g"),line("4",2,"dl")
  ]};
  const steps=annotationSteps(recipe,"full",defaults.annotations.M001.full);
  const sv=renderQuantitySteps(recipe,steps,3,"sv").join(" ");
  const es=renderQuantitySteps(recipe,steps,3,"es").join(" ");
  assert.match(sv,/2¼ dl vatten/);
  assert.match(sv,/1½ vitlöksklyftor/);
  assert.match(es,/225 ml de agua/);
});
test("uppgradering av version tre bevarar egna regler och ändrar standardvärden",()=>{
  const saved=structuredClone(defaults);
  saved.version=3; delete saved.culinary.presentationVersion;
  saved.culinary.policies.weightNormal[0].relative=.123;
  saved.culinary.usagePolicies.egg.dessert="egg";
  const updated=upgradeQuantityConfig(saved,defaults);
  assert.equal(updated.version,4);
  assert.equal(updated.culinary.policies.weightNormal[0].relative,.123);
  assert.equal(updated.culinary.usagePolicies.egg.dessert,"eggPrecise");
  assert.deepEqual(validateQuantityConfig(updated),[]);
});
