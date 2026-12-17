import { publicRecipe } from "../shared/catalog-privacy.js";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { renderCard } from "../shared/cards.js";
import { DEFAULT_PRINT_PROFILE, resolvePrintProfile } from "../shared/print-profile.js";
import { recipeForProfile } from "../shared/image-variants.js";

const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const WEB_RENDER_VERSION = "trim-webp-v1";

// The print SVG includes bleed. Change its viewport to the finished card area.
export function trimmedCardSvg(recipe, side, profile = DEFAULT_PRINT_PROFILE) {
  const p = resolvePrintProfile(profile);
  const inset = p.bleedMm * 10;
  return renderCard(recipe, side, { printProfile: profile, frontStyle: "panel" })
    .replace(/width="[^"]+mm" height="[^"]+mm" viewBox="[^"]+"/,
      `width="${Math.round(p.trimWidthMm * 10)}px" height="${Math.round(p.trimHeightMm * 10)}px" viewBox="${inset} ${inset} ${p.trimWidthMm * 10} ${p.trimHeightMm * 10}"`);
}

// Only explicit IDs are read. The caller chooses whether this is a private preview
// or an approved release candidate. No network access or request-time rendering.
export async function generateWebCards({ publishedDir, outputDir, ids, profile = DEFAULT_PRINT_PROFILE, requireActive = false, writeManifest = true }) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      ids.some(id => !/^[MD]\d{3,5}$/.test(id))) throw new Error("Ange unika giltiga kort-ID:n.");
  const source = JSON.parse(await fs.readFile(path.join(publishedDir, "catalog.json"), "utf8"));
  const p = resolvePrintProfile(profile);
  await fs.mkdir(outputDir, { recursive: true, mode: 0o700 });
  const cards = [];
  let generated = 0;
  for (const id of ids) {
    const original = source.catalog.recipes.find(recipe => recipe.id === id);
    if (!original || String(original.status).toLowerCase() === "arkiverad") throw new Error(`Kort saknas eller är arkiverat: ${id}`);
    if (requireActive && String(original.status).trim().toLowerCase() !== "aktiv")
      throw new Error(`Kortet måste vara aktivt före publiceringsgranskning: ${id}`);
    const recipe = recipeForProfile(publicRecipe(original), profile);
    const variant = recipe.imageId === original.imageId ? "base" : recipe.selectedImageVariantId;
    const image = source.imageIndex[`${id}:${variant}`];
    if (!image || !/^[a-f0-9]{64}$/.test(image.filename)) throw new Error(`Matbild saknas: ${id}`);
    const bytes = await fs.readFile(path.join(publishedDir, "images", image.filename));
    const metadata = await sharp(bytes).metadata();
    const format = metadata.format === "jpeg" ? "jpeg" : metadata.format;
    if (!["jpeg", "png", "webp"].includes(format)) throw new Error(`Bildformat stöds inte: ${id}`);
    const card = { ...recipe, imageWidth: metadata.width, imageHeight: metadata.height,
      imageDataUrl: `data:image/${format};base64,${bytes.toString("base64")}` };
    const entry = { id, name: original.shortName || original.name };
    for (const side of ["front", "back"]) {
      const svg = trimmedCardSvg(card, side, profile);
      const width = Math.round(p.trimWidthMm * 10);
      const height = Math.round(p.trimHeightMm * 10);
      const hash = digest(JSON.stringify([WEB_RENDER_VERSION, sharp.versions, width, height, 85, svg]));
      const filename = `${hash}.webp`;
      const target = path.join(outputDir, filename);
      try { await fs.access(target); } catch {
        const rendered = await sharp(Buffer.from(svg)).resize(width, height).webp({ quality: 85 }).toBuffer();
        const temporary = `${target}.${crypto.randomUUID()}.tmp`;
        await fs.writeFile(temporary, rendered, { mode: 0o600 });
        await fs.rename(temporary, target);
        generated++;
      }
      entry[side] = filename;
    }
    cards.push(entry);
  }
  const manifest = { version: 1, profile: p.id, width: Math.round(p.trimWidthMm * 10), height: Math.round(p.trimHeightMm * 10), cards };
  if (!writeManifest) return { manifest, generated };
  const temp = path.join(outputDir, `manifest.${crypto.randomUUID()}.tmp`);
  await fs.writeFile(temp, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  await fs.rename(temp, path.join(outputDir, "manifest.json"));
  return { manifest, generated };
}
