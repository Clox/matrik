import { PUBLIC_CATALOG_VERSION } from "../shared/catalog-privacy.js";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ABOUT_CARD_IDS, publicCardEligible } from "../shared/public-card-choices.js";
import { generateWebCards } from "./card-web.js";

const validId = id => typeof id === "string" && /^[MD]\d{3,5}$/.test(id);
export { publicCardEligible };

export function publicCardStore({
  publishedDir = path.resolve(process.env.MATRIK_PUBLISHED_DIR || ".local/published"),
  selectionFile = path.resolve(process.env.MATRIK_PUBLIC_CARD_SELECTION_FILE ||
    path.join(path.dirname(publishedDir), "public-card-selection.json")),
  cacheDir = path.join(path.dirname(publishedDir), "card-web-cache"),
} = {}) {
  const manifestFile = path.join(cacheDir, "manifest.json");
  const catalogFile = path.join(publishedDir, "catalog.json");
  let pending = Promise.resolve();
  const serial = work => {
    const next = pending.then(work);
    pending = next.catch(() => {});
    return next;
  };
  const readJson = async (file, fallback) => {
    try { return JSON.parse(await fs.readFile(file, "utf8")); }
    catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
  };
  const atomic = async (file, value) => {
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = file + "." + crypto.randomUUID() + ".tmp";
    await fs.writeFile(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
    await fs.rename(temp, file);
  };
  const selection = async () => {
    const saved = await readJson(selectionFile, null);
    // Older selections predate the two explicitly requested About examples.
    const source = saved?.version === 2 ? null : await readJson(catalogFile, null);
    const defaults = ABOUT_CARD_IDS.filter(id => publicCardEligible(source?.catalog?.recipes?.find(r => r.id === id)));
    const value = saved === null ? defaults : Array.isArray(saved)
      ? [...new Set([...saved, ...defaults])] : saved?.version === 2 ? saved.ids : null;
    if (!Array.isArray(value) || value.some(id => !validId(id)) || new Set(value).size !== value.length)
      throw new Error("Ogiltigt urval av publika kort.");
    return value;
  };
  const stamp = async () => {
    const stat = await fs.stat(catalogFile, { bigint: true });
    const ids = await selection();
    return JSON.stringify([stat.mtimeNs.toString(), stat.size.toString(), ids, PUBLIC_CATALOG_VERSION]);
  };
  const refresh = async () => {
    const ids = await selection();
    if (!ids.length) {
      await atomic(manifestFile, { cards: [] });
      return { cards: 0, generated: 0 };
    }
    const before = await stamp();
    const source = await readJson(catalogFile, null);
    const eligible = ids.filter(id => publicCardEligible(source?.catalog?.recipes?.find(r => r.id === id)));
    if (!eligible.length) {
      await atomic(manifestFile, { cards: [] });
      return { cards: 0, generated: 0 };
    }
    const { manifest, generated } = await generateWebCards({
      publishedDir, outputDir: cacheDir, ids: eligible, writeManifest: false,
    });
    if (before !== await stamp()) throw new Error("Katalogen eller urvalet ändrades under genereringen.");
    await atomic(manifestFile, { ...manifest, sourceStamp: before });
    return { cards: eligible.length, generated };
  };
  const rebuild = () => serial(async () => {
    try { return await refresh(); }
    catch (error) {
      await atomic(manifestFile, { cards: [] });
      throw error;
    }
  });
  const setSelected = (id, selected) => serial(async () => {
    if (!validId(id) || typeof selected !== "boolean") throw Object.assign(new Error("Ogiltigt kortval."), { status: 422 });
    const source = await readJson(catalogFile, null);
    if (selected && !publicCardEligible(source?.catalog?.recipes?.find(r => r.id === id)))
      throw Object.assign(new Error("Endast aktiva recept och de två godkända exemplen kan väljas."), { status: 422 });
    const ids = new Set(await selection());
    if (selected) ids.add(id); else ids.delete(id);
    await atomic(selectionFile, { version: 2, ids: [...ids].sort() });
    try { await refresh(); }
    catch (error) { await atomic(manifestFile, { cards: [] }); throw error; }
    return selection();
  });
  const currentManifest = async () => {
    const manifest = await readJson(manifestFile, null);
    if (!manifest?.sourceStamp) return { cards: [] };
    try { if (manifest.sourceStamp !== await stamp()) return { cards: [] }; }
    catch (error) { if (error.code === "ENOENT") return { cards: [] }; throw error; }
    return manifest;
  };
  const asset = async filename => {
    if (!/^[a-f0-9]{64}\.webp$/.test(filename)) return null;
    const manifest = await currentManifest();
    if (!manifest.cards.some(card => card.front === filename || card.back === filename)) return null;
    return path.join(cacheDir, filename);
  };
  return { selection, setSelected, rebuild, currentManifest, asset };
}

export const publicCards = publicCardStore();
