import { reconcileEditorialImport } from "../shared/editorial-review.js";
import editorialPlan from "../data/editorial-v5-review.json" with { type: "json" };
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { authClient, findImageFile, imageBytes, loadCatalog, withRevisions } from "./google.js";
import { imageDisplayStore } from "./image-display.js";
import { webImageFields } from "../shared/web-image.js";
import { readPriceMeasures, readPrices } from "./prices.js";
import { publicCards } from "./public-cards.js";
import { checkChangedCatalog } from "../shared/recipe-quality.js";
import { publicCatalog } from "../shared/catalog-privacy.js";
import { readQuantityConfig } from "./quantity-config.js";

const root = path.resolve(process.env.MATRIK_PUBLISHED_DIR || ".local/published");
const catalogFile = path.join(root, "catalog.json");
const imageDir = path.join(root, "images");
const display = imageDisplayStore(process.env.MATRIK_IMAGE_DISPLAY_FILE || undefined);

export async function readPublishedCatalog() {
  try { return JSON.parse(await fs.readFile(catalogFile, "utf8")); }
  catch (error) {
    if (error.code === "ENOENT") throw Object.assign(new Error("Publicerad receptkatalog saknas. En systemadministratör måste synkronisera redaktionella data."), { status: 503 });
    throw error;
  }
}

export async function publishCatalog({ imageRecipeIds = null } = {}) {
  const auth = authClient();
  const loaded = await loadCatalog(auth);
  const source = withRevisions(process.env.MATRIK_ENVIRONMENT === "development"
    ? reconcileEditorialImport(loaded, editorialPlan).catalog : loaded);
  const { config } = await readQuantityConfig();
  const prior = await readPublishedCatalog().catch(error => {
    if (error.status === 503) return null;
    throw error;
  });
  const prices = readPrices(), priceMeasures = readPriceMeasures();
  const visible = publicCatalog({ ...source, prices, priceMeasures });
  const issues = checkChangedCatalog(visible, prior?.catalog, config);
  const errors = issues.filter(i => i.severity === "error");
  if (errors.length) throw Object.assign(new Error(
    "Katalogen behöver rättas före publicering. " + errors.slice(0, 5).map(i => i.message).join(" ")
  ), { status: 422 });
  const previous = imageRecipeIds === null ? null : await readPublishedCatalog().catch(() => null);
  const imageIndex = previous ? { ...previous.imageIndex } : {};
  await fs.mkdir(imageDir, { recursive: true, mode: 0o700 });
  const putImage = async (key, recipe) => {
    const file = await findImageFile(auth, recipe);
    if (!file) return;
    const filename = crypto.createHash("sha256").update(`${file.id}:${file.modifiedTime || ""}`).digest("hex");
    const target = path.join(imageDir, filename);
    try { await fs.access(target); }
    catch {
      const bytes = await imageBytes(auth, file.id);
      const temp = `${target}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temp, bytes, { mode: 0o600 });
      await fs.rename(temp, target);
    }
    imageIndex[key] = { filename, mimeType: file.mimeType, etag: filename };
  };
  for (const recipe of source.recipes) {
    if (imageRecipeIds && !imageRecipeIds.includes(recipe.id)) continue;
    for (const key of Object.keys(imageIndex))
      if (key.startsWith(`${recipe.id}:`)) delete imageIndex[key];
    await putImage(`${recipe.id}:base`, recipe);
    for (const variant of recipe.imageVariants || [])
      await putImage(`${recipe.id}:${variant.id}`, { imageId: variant.fileId });
  }
  const focus = display.read();
  const catalog = {
    recipes: source.recipes.map((recipe) => ({ ...recipe, ...webImageFields(recipe, focus[recipe.id]) })),
    ingredientOptions: source.ingredientOptions,
    prices, priceMeasures,
    preparationOptions: source.preparationOptions, schema: source.schema,
  };
  const output = { catalog, imageIndex, publishedAt: new Date().toISOString() };
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const temp = `${catalogFile}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(output), { mode: 0o600 });
  await fs.rename(temp, catalogFile);
  let webCards;
  try { webCards = await publicCards.rebuild(); }
  catch (error) {
    console.error("Webbkort kunde inte uppdateras efter katalogpublicering:", error.message);
    webCards = { warning: "Webbkorten kunde inte genereras. Försök publicera igen." };
  }
  return { publishedAt: output.publishedAt, recipes: catalog.recipes.length, images: Object.keys(imageIndex).length,
    qualityWarnings: issues.filter(i => i.severity === "warning").length, webCards };
}

export async function publishedImage(recipeId, variantId = "base") {
  const published = await readPublishedCatalog();
  const entry = published.imageIndex[`${recipeId}:${variantId}`];
  if (!entry) return null;
  const file = path.join(imageDir, entry.filename);
  return { bytes: await fs.readFile(file), mimeType:entry.mimeType, etag:entry.etag };
}
