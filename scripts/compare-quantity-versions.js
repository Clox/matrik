// Private, reproducible catalogue review. Never commit its output.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import * as current from "../shared/quantity-engine.js";
import { publicCatalog } from "../shared/catalog-privacy.js";
import { checkCatalog } from "../shared/recipe-quality.js";

const args = process.argv.slice(2);
const arg = name => args[args.indexOf(name) + 1];
const catalogPath = args.includes("--catalog") && arg("--catalog");
const output = args.includes("--output") && arg("--output");
const baseline = args.includes("--baseline") && arg("--baseline");
if (!catalogPath || !output || !/^[a-f0-9]{40}$/.test(baseline || ""))
  throw Error("Ange --catalog ABSOLUT_FIL --baseline FULL_SHA --output PRIVAT_KATALOG.");
const root = path.resolve(import.meta.dirname, "..");
const git = a => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const revision = git(["rev-parse","HEAD"]);
const dirty = Boolean(git(["status","--porcelain"]));
if (dirty && !args.includes("--allow-dirty")) throw Error("Kör från ren revision.");
const relative = path.relative(root, path.resolve(output));
if (!relative.startsWith("..") || !path.isAbsolute(output))
  throw Error("Granskningsunderlaget måste ligga utanför arbetskopian.");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-baseline-"));
try {
  const archive = execFileSync("git", ["archive",baseline,"shared","data","package.json"],
    { cwd: root, maxBuffer: 150 * 1024 * 1024 });
  execFileSync("tar", ["-x","-C",temporary], { input: archive });
  const old = await import(pathToFileURL(path.join(temporary,"shared/quantity-engine.js")));
  const bytes = fs.readFileSync(catalogPath);
  const input = JSON.parse(bytes);
  const catalog = publicCatalog(input.catalog || input);
  const portions = [1,2,3,4,5,6,7,8,9,10,11,12,24,50,100];
  const refs = [
    ["M001","1",3,500,"g"],["M001","2",3,200,"g"],["M007","21",3,400,"g"],
    ["M002","26",3,700,"g"],["M003","3",3,1,"st"],["M013","19",3,.5,"st"],
    ["M005","39",3,100,"ml"],["M005","38",3,50,"ml"],["M032","68",3,50,"ml"],
    ["M026","86",3,15,"ml"],["D004","128",3,40,"g"],["D002","120",4,1000,"ml"],
    ["D001","116",3,100,"g"],["M005","40",3,1,"st"],["M001","6",3,10,"ml"],
    ["M007","17",4,250,"ml"]
  ];
  const referenceMap = new Map(refs.map(([r,i,n,v,u]) => [`${r}:${i}:${n}`,current.quantityInBase(v,u)]));
  const rows = [], referenceResults = [], counts = {}, risks = [];
  const score = shown => {
    const s = String(shown).replace(/\s*\([^)]*\)/g,"");
    const decimal = /[,.](\d+)/.exec(s);
    const grams = /^(\d+) g$/.exec(s);
    return (s.includes("+") ? 8 : 0) + (decimal ? (decimal[1].length > 1 ? 4 : 1) : 0) +
      (/[⅛⅜⅝⅞]/.test(s) ? 3 : 0) + (/[¼¾]/.test(s) ? 1 : 0) +
      (grams && Number(grams[1]) >= 100 && Number(grams[1]) % 50 !== 0 ? 1 : 0);
  };
  const rounded = n => Number(n.toPrecision(10));
  for (const recipe of catalog.recipes) for (const primary of recipe.ingredients || []) {
    for (const line of [primary, ...(primary.alternatives || []).filter(a => a && typeof a === "object")]) {
      if (!(Number(line.quantity) > 0) || !line.unit) continue;
      const p4 = old.profileFor(line,recipe), p5 = current.profileFor(line,recipe);
      for (const n of portions) {
        const a = old.calculateQuantity(line,n,recipe.servings,recipe);
        const b = current.calculateQuantity(line,n,recipe.servings,recipe);
        const f = current.measure(line.unit).factor;
        const oldText = old.formatKitchenQuantity(a.practical,line.unit,p4);
        const newText = current.formatKitchenQuantity(b.practical,line.unit,p5);
        const oldBase = a.practical*f, newBase = b.practical*f, exact = b.exact*f;
        const delta = Math.abs(newBase-oldBase);
        const relative = exact ? Math.abs(newBase-exact)/exact : 0;
        const changed = delta > Math.max(1e-8,exact*1e-9) || oldText !== newText;
        const status = !changed ? "unchanged" : score(newText) < score(oldText) ? "simpler" :
          score(newText) > score(oldText) ? "more_complex" : "review";
        counts[status] = (counts[status] || 0) + 1;
        const row = { recipe:recipe.id, ingredient:line.ingredientId, name:line.name,
          alternative:line !== primary, portions:n, sourceUnit:line.unit,
          exact:rounded(a.exact), previous:rounded(a.practical), current:rounded(b.practical),
          previousText:oldText, currentText:newText,
          previousTextEs:old.formatKitchenQuantity(a.practical,line.unit,p4,"es"),
          currentTextEs:current.formatKitchenQuantity(b.practical,line.unit,p5,"es"),
          absoluteFromExact:rounded(Math.abs(newBase-exact)), relativeFromExact:rounded(relative),
          changeFromPrevious:rounded(delta), role:b.role,
          reason:{ rule:b.decision?.rule || b.rule, roleSource:b.roleSource,
            score:b.decision?.score, allowedAbsolute:b.decision?.cap,
            explanation:b.rule === "fixed" ? "Fast mängd" : b.rule === "original" ? "Grundmängden bevaras" :
              "Rangordning efter köksmått och avvikelse inom rollens gränser" },
          proportion:b.decision?.proportions || [], status };
        rows.push(JSON.stringify(row));
        if (status === "more_complex" && risks.length < 50)
          risks.push({ recipe:recipe.id, ingredient:line.ingredientId, portions:n, previousText:oldText, currentText:newText });
        const key = `${recipe.id}:${line.ingredientId}:${n}`;
        if (referenceMap.has(key) && line === primary) {
          const expected = referenceMap.get(key);
          referenceResults.push({ recipe:recipe.id, name:line.name, portions:n,
            old:oldText, current:newText, expectedBase:expected, actualBase:rounded(newBase),
            match:Math.abs(newBase-expected)<1e-6, role:b.role });
        }
      }
    }
  }
  const quality = checkCatalog(catalog);
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  const manifest = { revision, dirty, baseline, catalogSha256:hash, scope:"public projection of DEV catalog",
    recipes:catalog.recipes.length, ingredients:catalog.ingredientOptions.length,
    portions, rows:rows.length, counts, references:referenceResults.length,
    note:"Text simplicity is an indicator; culinary improvement requires editorial review." };
  fs.mkdirSync(output,{recursive:true,mode:0o700});
  const write = (name,data) => fs.writeFileSync(path.join(output,name),data,{mode:0o600});
  write("jämförelse.jsonl.gz",gzipSync(rows.join("\n")+"\n"));
  write("KATALOGKVALITET.json",JSON.stringify(quality,null,2));
  write("manifest.json",JSON.stringify(manifest,null,2));
  referenceResults.sort((a,b) => refs.findIndex(r => r[0] === a.recipe && r[1] === catalog.recipes.find(x => x.id === a.recipe)?.ingredients.find(l => l.name === a.name)?.ingredientId) - refs.findIndex(r => r[0] === b.recipe && r[1] === catalog.recipes.find(x => x.id === b.recipe)?.ingredients.find(l => l.name === b.name)?.ingredientId));
  write("REFERENSER.md",`# Referensfall\n\nRevision \`${revision}\` jämförd med \`${baseline}\`.\n\n` +
    "| Recept | Ingrediens | Portioner | V4 | V5 | Förväntad basmängd | Match |\n|---|---|---:|---|---|---:|---|\n" +
    referenceResults.map(r => `| ${r.recipe} | ${r.name} | ${r.portions} | ${r.old} | ${r.current} | ${r.expectedBase} | ${r.match ? "Ja" : "Nej"} |`).join("\n") + "\n");
  write("SAMMANFATTNING.md",`# Mängdjämförelse\n\nRevision \`${revision}\`, baslinje \`${baseline}\`.\n\n` +
    `${manifest.recipes} recept, ${manifest.ingredients} ingredienser och ${rows.length} radberäkningar inklusive alternativ.\n\n` +
    Object.entries(counts).map(([k,v])=>`- ${k}: ${v}`).join("\n") +
    "\n\nKategorierna beskriver presentationens enkelhet som indikator. Förändrad mängd kan påverka smak och konsistens. Ingen automatisk klassning ersätter provlagning. Se referenserna och kandidaterna nedan.\n\n" +
    risks.map(r=>`- ${r.recipe}/${r.ingredient}, ${r.portions} port. ${r.previousText} → ${r.currentText}`).join("\n") + "\n");
  console.log(JSON.stringify(manifest));
} finally { fs.rmSync(temporary,{recursive:true,force:true}); }
