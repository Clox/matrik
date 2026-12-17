import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuantity, defaultQuantityConfig as config, formatKitchenQuantity } from "../shared/quantity-engine.js";
import { rankQuantity, roleFor } from "../shared/practical-quantity.js";
import { ingredientCost, recipeCost } from "../shared/pricing.js";
import { reconcileEditorialImport } from "../shared/editorial-review.js";
import { publicRecipe } from "../shared/catalog-privacy.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";
import plan from "../data/editorial-v5-review.json" with { type: "json" };
import translations from "../data/i18n/catalog-es.json" with { type: "json" };

test("saltets uppåtgräns gäller ordinär matlagning och känsliga processer förblir precisa", () => {
  const salt = { ingredientId:"8", name:"Salt", quantity:0.75, unit:"tsk" };
  const ordinary = { id:"M010", name:"Fisk med potatis", recipe:"Koka potatisen." };
  assert.equal(formatKitchenQuantity(calculateQuantity(salt,9,4,ordinary).practical,"tsk"),"1¾ tsk");
  assert.equal(roleFor(salt,{name:"Krämig kycklingsoppa med grönsaker och bröd",recipe:"Servera med bröd."},"spice",config.practicalModel).role,"salt");
  for (let n=1;n<=100;n++) {
    const q=calculateQuantity(salt,n,4,ordinary);
    assert.ok(q.practical <= q.exact * 1.05 + 1e-8);
  }
  for (const recipe of [{name:"Fermenterad kål",recipe:"Gör en saltlag."},{name:"Inläggning",recipe:"Konservera."}]) {
    assert.equal(roleFor(salt,recipe,"spice",config.practicalModel).role,"precise");
    assert.equal(rankQuantity(8.4375,"volume","precise",config.practicalModel).amount,8.4375);
  }
});

test("M007 och M056 använder gram, med proportion och pris per vald produkt", () => {
  const raw={recipes:[{id:"M007",servings:4,ingredients:[
    {ingredientId:"14",name:"Tacokrydda",required:true,quantity:1,unit:"påse",scaling:"Hela enheter",rounding:"Uppåt",purchaseUnit:"påse",packageSize:"",purchaseNote:"Skalas i hela påsar."},
    {ingredientId:"21",name:"Köttfärs",quantity:500,unit:"g",scaling:"Proportionell"}
  ]},{id:"M056",servings:4,ingredients:[{ingredientId:"14",name:"Tacokrydda",quantity:1,unit:"msk",scaling:"Proportionell"}]}],ingredientOptions:[]};
  const only={...plan,defaultUnits:{},recipes:plan.recipes.filter(e=>["M007","M056"].includes(e.recipe)&&e.ingredient==="14"),textChanges:[]};
  Object.assign(raw.recipes[1].ingredients[0], only.recipes.find(e=>e.recipe==="M056").before);
  const corrected=reconcileEditorialImport(raw,only).catalog;
  assert.equal(reconcileEditorialImport(corrected,only).changes.length,0);
  const r=corrected.recipes[0], spice=r.ingredients[0], meat=r.ingredients[1];
  assert.equal(calculateQuantity(spice,1,4,r).practical,7);
  for(let n=1;n<=100;n++){
    const a=calculateQuantity(spice,n,4,r).practical,b=calculateQuantity(meat,n,4,r).practical;
    assert.ok(Math.abs((a/b)/(28/500)-1)<=0.12+1e-8, String(n));
  }
  const small={price:14,amount:1,unit:"påse",url:"https://www.mathem.se/se/products/7637-santa-maria-taco-kryddmix-mild/"};
  const big={price:140,amount:1,unit:"burk",url:config.culinary.packages.find(p=>p.id==="taco-santa-maria-original-532").source};
  assert.equal(ingredientCost(small,14,"g","14").amount,7);
  assert.equal(ingredientCost(big,266,"g","14").amount,70);
  assert.equal(corrected.recipes[1].ingredients[0].quantity,8.4);
  assert.equal(recipeCost(r,1,{"14":small}).known,7/28*14);
});

test("avrunnen vikt, nettovikt och prisbas hålls isär", () => {
  const pkg=id=>config.culinary.packages.find(p=>p.id===id);
  const bean=pkg("chickpea-eldorado-400");
  const price={price:12,amount:1,unit:"burk",url:bean.source};
  assert.equal(ingredientCost(price,240,"g","105",undefined,{basis:"drained"}).amount,12);
  assert.equal(ingredientCost(price,400,"g","105").amount,12);
  const pineapple=pkg("pineapple-eldorado-567");
  assert.equal(ingredientCost({price:28.5,amount:340,unit:"g",url:pineapple.source},567,"g","100").amount,28.5);
  assert.deepEqual(pkg("pizza-monte-castello-600").componentsG,{dough:400,sauce:200});
});

test("spanska M007 följer den offentliga svenska instruktionen", () => {
  const r=publicRecipe({id:"M007",ingredients:[{ingredientId:"20",scaling:"Personspecifik"}]});
  assert.match(translations[r.recipe],/condimento para tacos/);
  assert.match(translations[r.cardRecipe],/tortillas/);
});

test("sparade standardprofiler uppgraderas med bibehållna egna saltgränser", () => {
  const old=structuredClone(config);old.qualityStandardRevision=2;
  old.practicalModel.roles.salt.overRelative=0.03;
  old.practicalModel.roles.salt.overAbsolute.volume=0.25;
  assert.equal(upgradeQuantityConfig(old,config).practicalModel.roles.salt.overRelative,0.05);
  old.practicalModel.roles.salt.overRelative=0.01;
  assert.equal(upgradeQuantityConfig(old,config).practicalModel.roles.salt.overRelative,0.01);
});
