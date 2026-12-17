import { checkChangedCatalog } from "../shared/recipe-quality.js";
import { publicCatalog } from "../shared/catalog-privacy.js";
import { reconcileEditorialImport } from "../shared/editorial-review.js";
import editorialPlan from "../data/editorial-v5-review.json" with { type: "json" };
import fs from "node:fs/promises";
import fss from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

const home = path.resolve(process.env.MATRIK_DEV_HOME || path.join(os.homedir(), ".matrik-development"));
const target = path.join(home, "published");
const cacheDir = path.join(home, "catalog-cache");
const source = process.argv[2];
if (!source) throw new Error("Använd: npm run catalog:import -- SÖKVÄG eller npm run catalog:update -- https://matrik.se");
const sourceUrl = URL.canParse(source) ? new URL(source) : null;
const localHttp = sourceUrl?.protocol === "http:" && ["127.0.0.1", "localhost"].includes(sourceUrl.hostname) && process.env.MATRIK_CATALOG_ALLOW_LOCAL_HTTP === "1";
const remote = sourceUrl?.protocol === "https:" || localHttp;
if (remote && !process.env.MATRIK_CATALOG_COOKIE) throw new Error("Autentiserad lässession krävs i MATRIK_CATALOG_COOKIE för kataloghämtning.");
if (!remote && !path.isAbsolute(source)) throw new Error("Katalogkällan måste vara en absolut sökväg eller HTTPS-adress.");
if (!remote && path.resolve(source) === target) throw new Error("Källan får inte vara samma katalog som målet.");
if (sourceUrl && !remote) throw new Error("Endast HTTPS tillåts. HTTP till loopback kräver uttryckligt testläge.");
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const safeName = name => /^[a-f0-9]{64}$/.test(name);
await fs.mkdir(home,{recursive:true,mode:0o700});
const lockDir=path.join(home,".catalog-sync-lock");
try { await fs.mkdir(lockDir,{mode:0o700}); }
catch(error) {
  if(error.code!=="EEXIST")throw error;
  const owner=await fs.readFile(path.join(lockDir,"owner.json"),"utf8").then(JSON.parse).catch(()=>null);
  let running=false;
  if(!owner && Date.now()-(await fs.stat(lockDir)).mtimeMs<10000)running=true;
  if(owner?.pid)try { process.kill(owner.pid,0); running=true; } catch(e) { if(e.code!=="ESRCH")running=true; }
  if(running)throw new Error("En kataloguppdatering kör redan.");
  await fs.rm(lockDir,{recursive:true,force:true});
  await fs.mkdir(lockDir,{mode:0o700});
}
const lockToken=crypto.randomUUID();
await fs.writeFile(path.join(lockDir,"owner.json"),JSON.stringify({pid:process.pid,token:lockToken}),{mode:0o600});
process.on("exit",()=>{
  try { if(JSON.parse(fss.readFileSync(path.join(lockDir,"owner.json"),"utf8")).token===lockToken)fss.rmSync(lockDir,{recursive:true,force:true}); }
  catch { /* The lock was already removed. */ }
});
const readJson = async file => fs.readFile(file, "utf8").then(JSON.parse).catch(error => {
  if (error.code === "ENOENT") return null;
  throw error;
});
const previous = await readJson(path.join(target, "catalog.json"));
const previousManifest = await readJson(path.join(target, "manifest.json"));
if (previous && previousManifest && sha(Buffer.from(JSON.stringify(previous.catalog))) !== previousManifest.catalogSha256)
  throw new Error("Den lokala katalogen har ändrats sedan senaste importen. Bevara ändringarna innan uppdatering.");
let sourcePublished = source;
let editorialSource = null;
if (!remote && await fs.access(path.join(source,"package.json")).then(() => true).catch(error => {
  if (error.code === "ENOENT") return false;
  throw error;
})) {
  const { verifyPackage } = await import("./catalog-package.js");
  const verified = await verifyPackage(source);
  sourcePublished = verified.published;
  editorialSource = verified.editorial;
}
let incoming;
const requestHeaders = () => ({ ...(process.env.MATRIK_CATALOG_COOKIE ? { cookie:process.env.MATRIK_CATALOG_COOKIE } : {}) });
async function fetchCatalog() {
  const result = await fetch(new URL("/api/catalog", sourceUrl), { redirect:"error", signal:AbortSignal.timeout(30000), headers:{ accept:"application/json", ...requestHeaders() } });
  if (!result.ok) throw new Error(`Katalog-API svarade ${result.status}.`);
  return result.json();
}
if (remote) {
  incoming = { catalog: await fetchCatalog(), imageIndex: null, publishedAt: new Date().toISOString() };
} else incoming = JSON.parse(await fs.readFile(path.join(sourcePublished, "catalog.json"), "utf8"));
const sourceManifest = remote ? null : await readJson(path.join(sourcePublished,"manifest.json"));
const sourceCatalog = incoming.catalog;
const { catalog, changedRecipes } = reconcileEditorialImport(sourceCatalog, editorialPlan);
for (const recipe of catalog.recipes) {
  if (!changedRecipes.includes(recipe.id)) continue;
  const { revision, ...content } = recipe;
  recipe.revision = sha(Buffer.from(JSON.stringify(content))).slice(0, 20);
}
if (!Array.isArray(catalog?.recipes) || !Array.isArray(catalog?.ingredientOptions) || catalog.recipes.length > 10000)
  throw new Error("Källan har inte ett giltigt publicerat katalogformat.");
const ids = new Set();
for (const recipe of catalog.recipes) {
  if (typeof recipe.id !== "string" || !/^[MD]\d{3,5}$/.test(recipe.id) || ids.has(recipe.id)) throw new Error("Katalogen har ogiltiga eller dubbla recept-ID:n.");
  ids.add(recipe.id);
}
const imageKeys = remote
  ? catalog.recipes.flatMap(recipe => [
      ...(recipe.imageId ? [`${recipe.id}:base`] : []),
      ...(recipe.imageVariants || []).map(variant => `${recipe.id}:${variant.id}`),
    ])
  : Object.keys(incoming.imageIndex || {});
if (new Set(imageKeys).size !== imageKeys.length || imageKeys.length > 20000) throw new Error("Ogiltigt bildindex.");
const catalogDigest = sha(Buffer.from(JSON.stringify(sourceCatalog)));
if (sourceManifest?.catalogSha256 && sourceManifest.catalogSha256 !== catalogDigest)
  throw new Error("Källkatalogens kontrollsumma avviker.");
const issues = checkChangedCatalog(publicCatalog(catalog), previous?.catalog);
const errors = issues.filter(issue => issue.severity === "error");
if (errors.length) throw new Error("Katalogen behöver rättas före import. " + errors.slice(0, 5).map(i => i.message).join(" "));
// Completed downloads survive a failed update. Cache entries contain no credentials.
await fs.mkdir(path.join(cacheDir, "objects"), { recursive:true, mode:0o700 });
const cacheFile = path.join(cacheDir, "index.json");
const cache = await readJson(cacheFile) || { formatVersion:1, entries:{} };
if (cache.formatVersion !== 1 || !cache.entries || typeof cache.entries !== "object") throw new Error("Ogiltigt katalogcache-index.");
const sourceKey = remote ? sourceUrl.origin : path.resolve(source);
const cacheKey = key => `${sourceKey}|${key}`;
async function saveCache() {
  const temporary = `${cacheFile}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(cache), { mode:0o600, flag:"wx" });
  await fs.rename(temporary, cacheFile);
}
async function usableFile(filename) {
  if (!safeName(filename)) return null;
  for (const file of [path.join(cacheDir, "objects", filename), path.join(target, "images", filename)]) {
    try { if (sha(await fs.readFile(file)) === filename) return file; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return null;
}
async function storeObject(bytes, digest) {
  const file = path.join(cacheDir, "objects", digest);
  try { await fs.writeFile(file, bytes, { mode:0o600, flag:"wx" }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  if (sha(await fs.readFile(file)) !== digest) throw new Error(`Skadad cachefil: ${digest}`);
  return file;
}
const stage = path.join(home, `.catalog-stage-${crypto.randomUUID()}`);
await fs.mkdir(path.join(stage, "images"), { recursive: true, mode: 0o700 });
const index = {};
const checksums = {};
let downloaded = 0, reused = 0;
try {
  for (const key of imageKeys) {
    const [recipeId, variantId] = key.split(":");
    if (key.split(":").length !== 2 || !ids.has(recipeId) || !/^[\w-]{1,120}$/.test(variantId)) throw new Error(`Ogiltig bildnyckel: ${key}`);
    let file, digest, mimeType, etag;
    const old = previous?.imageIndex?.[key];
    if (remote) {
      const cached = cache.entries[cacheKey(key)];
      const candidate = cached?.sourceEtag ? cached : old;
      const candidateFile = candidate && await usableFile(candidate.filename);
      const url = new URL(`/api/recipes/${encodeURIComponent(recipeId)}/images/${encodeURIComponent(variantId)}`, sourceUrl);
      const headers = { ...requestHeaders(), ...(candidateFile && candidate.sourceEtag ? { "if-none-match":candidate.sourceEtag } : {}) };
      const response = await fetch(url, { redirect:"error", signal: AbortSignal.timeout(60000), headers });
      if (response.status === 304 && candidateFile) {
        file = candidateFile; digest = candidate.filename; mimeType = candidate.mimeType; etag = candidate.sourceEtag;
        reused++;
      } else {
        if (!response.ok) throw new Error(`Bilden ${key} svarade ${response.status}.`);
        const contentLength = Number(response.headers.get("content-length"));
        if (contentLength > 100_000_000) throw new Error(`Ogiltig bildstorlek: ${key}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 100_000_000) throw new Error(`Ogiltig bildstorlek: ${key}`);
        mimeType = response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
        if (!/^image\/(jpeg|png|webp|gif)$/.test(mimeType)) throw new Error(`Ogiltig bildtyp: ${key}`);
        etag = response.headers.get("etag") || null;
        digest = sha(bytes); file = await storeObject(bytes, digest);
        cache.entries[cacheKey(key)] = { filename:digest, mimeType, sourceEtag:etag };
        await saveCache();
        downloaded++;
      }
    } else {
      const entry = incoming.imageIndex[key];
      if (!entry || !safeName(entry.filename)) throw new Error(`Ogiltig bildfil: ${key}`);
      const bytes = await fs.readFile(path.join(sourcePublished, "images", entry.filename));
      digest = sha(bytes);
      if (sourceManifest?.images?.[entry.filename] && digest !== sourceManifest.images[entry.filename])
        throw new Error(`Bildens kontrollsumma avviker: ${key}`);
      if (incoming.imageIndex[key].contentSha256 && digest !== incoming.imageIndex[key].contentSha256)
        throw new Error(`Bildens kontrollsumma avviker: ${key}`);
      mimeType = entry.mimeType;
      etag = entry.sourceEtag || (entry.etag ? `"${entry.etag}"` : null);
      file = await usableFile(digest) || await storeObject(bytes, digest);
    }
    const destination = path.join(stage, "images", digest);
    try { await fs.link(file, destination); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
    index[key] = { filename: digest, mimeType, etag: digest, sourceEtag: etag };
    checksums[digest] = digest;
  }
  if (remote && sha(Buffer.from(JSON.stringify(await fetchCatalog()))) !== catalogDigest)
    throw new Error("Källkatalogen ändrades under hämtningen. Kör uppdateringen igen.");
  const output = { catalog, imageIndex: index, publishedAt: incoming.publishedAt || new Date().toISOString() };
  const manifest = { formatVersion: 1, source, importedAt: new Date().toISOString(), catalogSha256: sha(Buffer.from(JSON.stringify(catalog))),
    qualityWarnings: issues.filter(i => i.severity === "warning").length,
    recipes: catalog.recipes.length, ingredients: catalog.ingredientOptions.length,
    imageReferences: imageKeys.length, imageFiles: Object.keys(checksums).length, images: checksums,
    missingEditorialData: editorialSource ? [] : ["råa Sheet-rader och formler", "tryckprofiler och kortbeskärningar", "Drive-original utanför publicerad katalog"] };
  if (editorialSource) await fs.cp(editorialSource,path.join(stage,"editorial"),{recursive:true,errorOnExist:true,force:false});
  await fs.writeFile(path.join(stage, "catalog.json"), JSON.stringify(output), { mode: 0o600 });
  await fs.writeFile(path.join(stage, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await fs.writeFile(path.join(stage, "prices.json"), JSON.stringify(catalog.prices || {}), { mode: 0o600 });
  await fs.writeFile(path.join(stage, "price-measures.json"), JSON.stringify(catalog.priceMeasures || {}), { mode: 0o600 });
  // The old complete catalog is restored if the second rename fails.
  const backup = path.join(home, `.catalog-previous-${crypto.randomUUID()}`);
  let hadTarget = false;
  try { await fs.rename(target, backup); hadTarget = true; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  try { await fs.rename(stage, target); }
  catch (error) { if (hadTarget) await fs.rename(backup, target); throw error; }
  if (hadTarget) await fs.rm(backup, { recursive: true, force: true }).catch(error => console.warn(`Tidigare katalog finns kvar i ${backup}: ${error.message}`));
  console.log(`Katalog klar: ${manifest.recipes} recept, ${manifest.ingredients} ingredienser, ${manifest.imageFiles} originalfiler. Överförda bilder: ${downloaded}; återanvända referenser: ${reused}.`);
} catch (error) { await fs.rm(stage, { recursive: true, force: true }); throw error; }
