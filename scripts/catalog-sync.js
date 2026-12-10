import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

const home = path.resolve(process.env.MATRIK_DEV_HOME || path.join(os.homedir(), ".matrik-development"));
const target = path.join(home, "published");
const source = process.argv[2];
if (!source) throw new Error("Använd: npm run catalog:import -- SÖKVÄG eller npm run catalog:update -- https://matrik.se");
if (!path.isAbsolute(source) && !/^https:\/\//.test(source)) throw new Error("Katalogkällan måste vara en absolut sökväg eller HTTPS-adress.");
if (path.resolve(source) === target) throw new Error("Källan får inte vara samma katalog som målet.");
const remote = /^https:\/\//.test(source);
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const safeName = name => /^[a-f0-9]{64}$/.test(name);
const previous = await fs.readFile(path.join(target, "catalog.json"), "utf8").then(JSON.parse).catch(() => null);
const previousManifest = await fs.readFile(path.join(target, "manifest.json"), "utf8").then(JSON.parse).catch(() => null);
if (previous && previousManifest && sha(Buffer.from(JSON.stringify(previous.catalog))) !== previousManifest.catalogSha256)
  throw new Error("Den lokala katalogen har ändrats sedan senaste importen. Bevara ändringarna innan uppdatering.");
let incoming;
if (remote) {
  const url = new URL("/api/catalog", source);
  const headers = { accept: "application/json" };
  if (process.env.MATRIK_CATALOG_COOKIE) headers.cookie = process.env.MATRIK_CATALOG_COOKIE;
  const result = await fetch(url, { signal: AbortSignal.timeout(30000), headers });
  if (!result.ok) throw new Error(`Katalog-API svarade ${result.status}.`);
  incoming = { catalog: await result.json(), imageIndex: null, publishedAt: new Date().toISOString() };
} else incoming = JSON.parse(await fs.readFile(path.join(source, "catalog.json"), "utf8"));
const catalog = incoming.catalog;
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
const stage = path.join(home, `.catalog-stage-${crypto.randomUUID()}`);
await fs.mkdir(path.join(stage, "images"), { recursive: true, mode: 0o700 });
const index = {};
const checksums = {};
let downloaded = 0, reused = 0;
try {
  for (const key of imageKeys) {
    const [recipeId, variantId] = key.split(":");
    if (key.split(":").length !== 2 || !ids.has(recipeId) || !/^[\w-]{1,120}$/.test(variantId)) throw new Error(`Ogiltig bildnyckel: ${key}`);
    let bytes, mimeType, etag;
    const old = previous?.imageIndex?.[key];
    if (remote) {
      const url = new URL(`/api/recipes/${encodeURIComponent(recipeId)}/images/${encodeURIComponent(variantId)}`, source);
      const headers = old?.sourceEtag ? { "if-none-match": old.sourceEtag } : {};
      if (process.env.MATRIK_CATALOG_COOKIE) headers.cookie = process.env.MATRIK_CATALOG_COOKIE;
      const response = await fetch(url, { signal: AbortSignal.timeout(60000), headers });
      if (response.status === 304 && old && safeName(old.filename)) {
        const oldBytes = await fs.readFile(path.join(target, "images", old.filename));
        if (sha(oldBytes) !== old.filename) throw new Error(`Tidigare bild har ändrats: ${key}`);
        bytes = oldBytes; mimeType = old.mimeType; etag = old.sourceEtag;
        reused++;
      } else {
        if (!response.ok) throw new Error(`Bilden ${key} svarade ${response.status}.`);
        bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 100_000_000) throw new Error(`Ogiltig bildstorlek: ${key}`);
        mimeType = response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
        etag = response.headers.get("etag") || null;
        downloaded++;
      }
    } else {
      const entry = incoming.imageIndex[key];
      if (!entry || !safeName(entry.filename)) throw new Error(`Ogiltig bildfil: ${key}`);
      bytes = await fs.readFile(path.join(source, "images", entry.filename));
      mimeType = entry.mimeType;
      etag = entry.sourceEtag || (entry.etag ? `"${entry.etag}"` : null);
    }
    const digest = sha(bytes);
    const destination = path.join(stage, "images", digest);
    try { await fs.access(destination); }
    catch {
      const oldFile = path.join(target, "images", digest);
      try { await fs.link(oldFile, destination); reused++; }
      catch { await fs.writeFile(destination, bytes, { flag: "wx", mode: 0o600 }); if (!remote) downloaded++; }
    }
    index[key] = { filename: digest, mimeType, etag: digest, sourceEtag: etag };
    checksums[digest] = digest;
  }
  const output = { catalog, imageIndex: index, publishedAt: incoming.publishedAt || new Date().toISOString() };
  const manifest = { formatVersion: 1, source, importedAt: new Date().toISOString(), catalogSha256: sha(Buffer.from(JSON.stringify(catalog))),
    recipes: catalog.recipes.length, ingredients: catalog.ingredientOptions.length,
    imageReferences: imageKeys.length, imageFiles: Object.keys(checksums).length, images: checksums,
    missingEditorialData: ["råa Sheet-rader och formler", "tryckprofiler och kortbeskärningar", "Drive-original utanför publicerad katalog"] };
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
