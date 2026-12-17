import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { publicCatalog } from "../shared/catalog-privacy.js";
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig as config } from "../shared/quantity-engine.js";
import { structuredStepsFor, renderQuantitySteps, validateAnnotations } from "../shared/instruction-quantities.js";

const [catalogFile, output] = process.argv.slice(2);
if (!catalogFile || !output || !path.isAbsolute(catalogFile) || !path.isAbsolute(output))
  throw new Error("Använd: node scripts/audit-quantity-round4.js ABSOLUT_KATALOGFIL ABSOLUT_RAPPORTMAPP");
const raw = JSON.parse(await fs.readFile(catalogFile, "utf8")).catalog;
const catalog = publicCatalog(raw);
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-r4-baseline-"));
let old, oldPrivacy;
try {
  const archive = execFileSync("git", ["archive", "b6f62971c6ab1bbc4ac5901e214f9cd55e67214e", "shared", "data"], { maxBuffer: 80e6 });
  execFileSync("tar", ["-x", "-C", temp], { input: archive });
  old = await import(pathToFileURL(path.join(temp, "shared/quantity-engine.js")));
  oldPrivacy = await import(pathToFileURL(path.join(temp, "shared/catalog-privacy.js")));
} finally { await fs.rm(temp, { recursive: true, force: true }); }
const previous = oldPrivacy.publicCatalog(raw);
const portions = [1,2,3,4,5,6,7,8,9,10,11,12,24,50,100];
const csv = [];
const row = a => a.map(v => '"' + String(v ?? "").replaceAll('"','""') + '"').join(",");
csv.push(row(["recept","ingrediens","portioner","ursprung","enhet","exakt","praktisk","sv","es","regel","användning","före","före_enhet","före_sv","avvikelse","flagga"]));
const register = new Map(catalog.ingredientOptions.map(i=>[i.id,{...i,policy:config.culinary.ingredients[i.id]?.policy,unit:config.culinary.ingredients[i.id]?.naturalUnit,uses:0,profiles:new Set(),examples:[]}]));
const recipes=[], flags=[], rendered=[];
let calculations=0, renders=0;
validateAnnotations(catalog,config.annotations);
for (const recipe of catalog.recipes) {
  const before = previous.recipes.find(r=>r.id===recipe.id);
  const review = {id:recipe.id,name:recipe.name,examples:[],notes:[]};
  for (const line of recipe.ingredients) for (const item of [line,...(line.alternatives || []).filter(a=>a.ingredientId)]) {
    if (!item.unit || !Number.isFinite(Number(item.quantity)) || Number(item.quantity)<0) continue;
    const profile=profileFor(item,recipe), record=register.get(item.ingredientId);
    if(record){record.uses++;record.profiles.add(profile.culinary?.policy || profile.id);}
    const previousLine=before?.ingredients.find(l=>l.ingredientId===item.ingredientId) || item;
    for(const n of portions) {
      const q=calculateQuantity(item,n,recipe.servings,recipe);
      const p=old.calculateQuantity(previousLine,n,recipe.servings,before || recipe);
      const sv=formatKitchenQuantity(q.practical,item.unit,profile,"sv"), es=formatKitchenQuantity(q.practical,item.unit,profile,"es");
      const relative=q.exact ? Math.abs(q.practical-q.exact)/q.exact : 0;
      const warnings=[];
      if(q.exact>0 && q.practical<=0)warnings.push("noll");
      if(relative>.34+1e-8)warnings.push("stor avvikelse");
      if(sv.includes("+"))warnings.push("flera mått");
      if(/\d[,.]\d{3,}/.test(sv))warnings.push("många decimaler");
      if(item.ingredientId==="40" && q.practical%1)warnings.push("del av ägg");
      if(item.packageSizeUnknown)warnings.push("okänd förpackning");
      if(warnings.length)flags.push({recipe:recipe.id,ingredient:item.name,portions:n,sv,warnings});
      const oldDisplay=old.formatKitchenQuantity(p.practical,previousLine.unit,old.profileFor(previousLine,before || recipe),"sv");
      csv.push(row([recipe.id,item.ingredientId,n,item.quantity,item.unit,q.exact,q.practical,sv,es,profile.culinary?.policy || profile.id,q.usage,p.practical,previousLine.unit,oldDisplay,relative,warnings.join("|")]));
      if([3,8].includes(n)) {
        review.examples.push(`${n} port: ${item.name} ${sv}`);
        if(record && n===3 && record.examples.length<3)record.examples.push(`${recipe.id}: ${sv}`);
      }
      calculations++;
    }
  }
  for(const version of ["full","short"])for(const lang of ["sv","es"])for(const n of portions) {
    const steps=structuredStepsFor(recipe,version,config);
    if(!steps)throw new Error(`Instruktion saknas ${recipe.id} ${version}`);
    const text=renderQuantitySteps(recipe,steps,n,lang).join("\n");
    if([3,8].includes(n))rendered.push({recipe:recipe.id,version,lang,portions:n,text});
    renders++;
  }
  if(config.annotations[recipe.id]?.full?.complete!==true)review.notes.push("Kvalitativ fördelning bevarad");
  recipes.push(review);
}
const mdCell=s=>String(s??"").replaceAll("|","\\|").replaceAll("\n"," ");
const reg=[...register.values()].map(i=>({...i,profiles:[...i.profiles]}));
// Inspect private lines locally without writing their names, IDs or text.
const visibleIds = new Set(catalog.ingredientOptions.map(i=>i.id));
const protectedOptions = (raw.ingredientOptions || []).filter(i=>!visibleIds.has(i.id));
const protectedChecks = protectedOptions.map(option=>{
  const lines = raw.recipes.flatMap(recipe=>recipe.ingredients.flatMap(line=>
    [line,...(line.alternatives || [])].filter(item=>item.ingredientId===option.id)
      .map(item=>({item,recipe}))));
  for(const {item,recipe} of lines) for(const n of portions) {
    const q=calculateQuantity(item,n,recipe.servings,recipe);
    if(!Number.isFinite(q.exact) || !Number.isFinite(q.practical))
      throw new Error("Ogiltig mängd i skyddad ingrediens.");
  }
  return ["Skyddad","Utelämnad ur offentlig rapport",option.unit || "–",
    "Hushållsspecifik","Kontrollerad",lines.length,"Privat innehåll visas endast för behörigt hushåll"];
});
const table=(heads,rows)=>[heads.join(" | "),heads.map(()=> "---").join(" | "),...rows.map(r=>r.map(mdCell).join(" | ").trimEnd())].join("\n");
await fs.mkdir(output,{recursive:true});
await fs.writeFile(path.join(output,"JAMFORELSE.csv.gz"),gzipSync(csv.join("\n")+"\n"));
await fs.writeFile(path.join(output,"INSTRUKTIONER.json.gz"),gzipSync(JSON.stringify(rendered)));
await fs.writeFile(path.join(output,"REGISTER.md"),"# Ingrediensgranskning\n\nProfiler och visade exempel vid tre portioner. Flera regler kan gälla beroende på användning. Skyddade uppgifter redovisas utan identifierare.\n\n"+table(["ID","Ingrediens","Primärt mått","Grundregel","Använda regler","Rader","Exempel"],[...reg.map(i=>[i.id,i.name,i.unit,i.policy||"Enhetsprofil",i.profiles.join(", "),i.uses,i.examples.join("; ")]),...protectedChecks])+"\n");
await fs.writeFile(path.join(output,"RECEPTGRANSKNING.md"),"# Receptgranskning\n\nPraktiska ingrediensmängder för tre och åtta portioner. Instruktioner för båda språken och versionerna finns i den komprimerade filen.\n\n"+table(["Recept","Namn","Visade mängder","Kommentar"],recipes.map(r=>[r.id,r.name,r.examples.join("; "),r.notes.join("; ")]))+"\n");
await fs.writeFile(path.join(output,"FLAGGOR.json"),JSON.stringify(flags,null,2)+"\n");
console.log(JSON.stringify({ingredients:reg.length+protectedChecks.length,publicIngredients:reg.length,recipes:recipes.length,calculations,renders,flags:flags.length}));
