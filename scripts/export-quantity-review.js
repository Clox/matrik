import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { publicCatalog } from '../shared/catalog-privacy.js';
import { calculateQuantity, profileFor, formatKitchenQuantity, defaultQuantityConfig } from '../shared/quantity-engine.js';
import { upgradeQuantityConfig } from '../shared/quantity-config-upgrade.js';
import { checkCatalog } from '../shared/recipe-quality.js';

// Read-only export. Keep the output outside Git in a private directory.
const [catalogFile, output, expectedRevision, configFile] = process.argv.slice(2);
if (!catalogFile || !output || !expectedRevision || !path.isAbsolute(catalogFile) || !path.isAbsolute(output))
  throw new Error('Använd: node scripts/export-quantity-review.js ABSOLUT_KATALOGFIL ABSOLUT_NY_RAPPORTMAPP FULL_SHA [KONFIGJSON]');
const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
const revision = git(['rev-parse', 'HEAD']);
if (revision !== expectedRevision || git(['status', '--porcelain'])) throw new Error('Kräver ren arbetskopia på angiven revision.');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const bytes = await fs.readFile(catalogFile), input = JSON.parse(bytes), raw = input.catalog || input;
const config = configFile ? upgradeQuantityConfig(JSON.parse(await fs.readFile(configFile, 'utf8')), defaultQuantityConfig) : defaultQuantityConfig;
const catalog = publicCatalog(raw), portions = [1,2,3,4,5,6,7,8,9,12];
const quote = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
const row = a => a.map(quote).join(',');
const quantities = [row(['recept_id','recept','ingrediens_id','ingrediens','alternativ','grundportioner','portioner','grundmängd','enhet','exakt','praktisk','sv','es','profil','regel','avvikelse'])];
const recipes = [row(['recept_id','recept','grundportioner','ingrediensrader'])];
const ingredients = [row(['ingrediens_id','ingrediens','standardenhet','profil','användningar'])];
const usage = new Map(); let calculations = 0;
for (const recipe of catalog.recipes || []) {
  recipes.push(row([recipe.id,recipe.name,recipe.servings,recipe.ingredients.length]));
  for (const line of recipe.ingredients) for (const [index, item] of [line,...(line.alternatives || []).filter(a=>a && typeof a === 'object' && a.ingredientId)].entries()) {
    usage.set(item.ingredientId,(usage.get(item.ingredientId)||0)+1);
    const profile = profileFor(item, recipe, config);
    for (const n of portions) {
      const q = calculateQuantity(item,n,recipe.servings,recipe,config);
      quantities.push(row([recipe.id,recipe.name,item.ingredientId,item.name,index ? 'ja' : 'nej',recipe.servings,n,item.quantity,item.unit,q.exact,q.practical,
        formatKitchenQuantity(q.practical,item.unit,profile,'sv'),formatKitchenQuantity(q.practical,item.unit,profile,'es'),
        profile.culinary?.policy || profile.id,q.rule,q.exact ? (q.practical-q.exact)/q.exact : 0]));
      calculations++;
    }
  }
}
for (const i of catalog.ingredientOptions || []) ingredients.push(row([i.id,i.name,i.defaultUnit,config.culinary?.ingredients?.[i.id]?.policy || config.ingredients?.[i.id] || 'automatisk',usage.get(i.id)||0]));
const quality = checkCatalog(catalog,{config});
const metadata = {revision, generatedAt:new Date().toISOString(), catalogSha256:hash(bytes), configSha256:hash(JSON.stringify(config)), portions,
  recipes:catalog.recipes.length, ingredients:catalog.ingredientOptions.length,
  protectedIngredients:(raw.ingredientOptions||[]).length-catalog.ingredientOptions.length,
  protectedLines:(raw.recipes||[]).reduce((n,r)=>n+(r.ingredients||[]).length,0)-(catalog.recipes||[]).reduce((n,r)=>n+(r.ingredients||[]).length,0), calculations};
await fs.mkdir(output,{mode:0o700});
const write = (name,data) => fs.writeFile(path.join(output,name),data,{mode:0o600,flag:'wx'});
await write('REVISION.json',JSON.stringify(metadata,null,2)+'\n');
await write('MANGDER.csv.gz',gzipSync(quantities.join('\n')+'\n'));
await write('RECEPT.csv',recipes.join('\n')+'\n');
await write('INGREDIENSER.csv',ingredients.join('\n')+'\n');
await write('KVALITET.json',JSON.stringify(quality,null,2)+'\n');
console.log(JSON.stringify(metadata));
