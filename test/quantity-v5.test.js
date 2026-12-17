import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig as config } from "../shared/quantity-engine.js";
import { rankQuantity, coordinateQuantities, quantityRoles } from "../shared/practical-quantity.js";
import { checkRecipe } from "../shared/recipe-quality.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";

const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-7, `${a} != ${b}`);
const model = config.practicalModel;
test("oberoende kulinariska referenser för rangordningen", () => {
  // Values are in grams, millilitres or pieces. These are editorial expectations.
  const cases = [
    [525,"mass","main",500],[187.5,"mass","main",200],[375,"mass","main",400],
    [675,"mass","side",700],[.75,"count","wholeFlexible",1],[.375,"count","wholeFlexible",.5],
    [112.5,"volume","liquid",100],[56.25,"volume","binder",50],[56.25,"volume","liquid",50],
    [16.875,"volume","binder",15],[37.5,"mass","garnish",40],[1000,"volume","fixed",1000],
    [93.75,"mass","garnish",100],[.75,"count","binder",1],
    [11.25,"volume","seasoning",10],[230,"volume","liquid",250],
  ];
  for (const [exact,family,role,expected] of cases)
    close(rankQuantity(exact,family,role,model).amount,expected);
});
test("salt, jäsning och bakning skyddas och naturliga värden bevaras", () => {
  close(rankQuantity(4,"volume","salt",model).amount,4);
  close(rankQuantity(5,"volume","salt",model).amount,5);
  close(rankQuantity(.75,"count","structure",model).amount,.75);
  close(rankQuantity(2.25,"count","structure",model).amount,2.25);
  close(rankQuantity(150,"volume","liquid",model).amount,150);
  close(rankQuantity(500,"mass","main",model).amount,500);
  for(const role of quantityRoles) for(const family of ["mass","volume","count"])
    for(const n of [.001,.1,.25,.375,.75,1,2.25,4,5,11,17,99,525,1100]) {
      const q=rankQuantity(n,family,role,model);
      assert.ok(q.amount>0);
      assert.ok(Math.abs(q.amount-n)<=q.cap+1e-7*Math.max(1,n));
    }
});
test("roll per användning, fasta mängder och bevarade grundrecept", () => {
  const egg={ingredientId:"40",name:"Ägg",quantity:1,unit:"st",scaling:"Proportionell"};
  const recipe={id:"M999",name:"Köttbullar",servings:4,ingredients:[egg]};
  close(calculateQuantity(egg,3,4,recipe).practical,1);
  const baking={...recipe,name:"Kaka",type:"Dessert"};
  close(calculateQuantity(egg,3,4,baking).practical,.75);
  const fixed={...egg,quantityRole:"fixed"};
  close(calculateQuantity(fixed,12,4,recipe).practical,1);
  const original={ingredientId:"1",name:"Kött",quantity:525,unit:"g"};
  close(calculateQuantity(original,4,4,{id:"M999"}).practical,525);
  const p=profileFor({ingredientId:"8",quantity:5,unit:"krm"});
  assert.equal(formatKitchenQuantity(5,"krm",p),"1 tsk");
  assert.equal(formatKitchenQuantity(4,"krm",p),"4 krm");
  assert.equal(formatKitchenQuantity(3.75,"krm",p),"¾ tsk");
  assert.equal(formatKitchenQuantity(2.5,"krm",p),"½ tsk");
  assert.equal(formatKitchenQuantity(1.25,"krm",p),"¼ tsk");
});
test("samband väger samman kandidater och håller sig inom budget", () => {
  const rows={a:{exact:100,candidates:[{value:110,score:0},{value:100,score:3}]},
    b:{exact:100,candidates:[{value:90,score:0},{value:100,score:3}]}};
  const joint=coordinateQuantities(rows,[{ids:["a","b"],tolerance:.05,label:"vätska"}],model);
  assert.ok(joint);
  close(joint.choices.a.value/joint.choices.b.value,1);
});
test("portioner beräknas från original och ökar stabilt över intervall", () => {
  for(const family of ["mass","volume","count"]) for(const role of quantityRoles)
    for(const base of [.1,.5,1,3,7,28,100,230,525,1100]) {
      let previous=0;
      for(let n=1;n<=100;n++) {
        const q=rankQuantity(base*n/4,family,role,model).amount;
        assert.ok(q+1e-7>=previous,`${family}/${role}/${base}/${n}`);
        previous=q;
      }
    }
  const l={ingredientId:"1",name:"Kött",quantity:700,unit:"g"};
  for(const n of [1,2,3,4,5,6,7,8,9,12,24,50,100]) {
    const a=calculateQuantity(l,n,4,{id:"M999"});
    const b=calculateQuantity(l,n,4,{id:"M999"});
    assert.deepEqual(a,b); close(a.exact,700*n/4);
  }
});
test("ogiltiga roller är strukturella fel och regler valideras", () => {
  const bad={id:"M999",name:"Test",servings:4,ingredients:[{ingredientId:"1",name:"Kött",quantity:100,unit:"g",quantityRole:"unknown"}]};
  assert.ok(checkRecipe(bad).some(i=>i.code==="quantity-role" && i.severity==="error"));
  assert.deepEqual(validateQuantityConfig(config),[]);
  const broken=structuredClone(config);broken.practicalModel.roleOverrides["M999:1"]={role:"salt"};
  assert.ok(validateQuantityConfig(broken).length);
});
