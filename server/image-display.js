import fs from "node:fs";
import path from "node:path";
import { webImageOptions, webImageState } from "../shared/web-image.js";

const defaultFile = path.resolve(process.env.MATRIK_IMAGE_DISPLAY_FILE || ".local/image-display.json");

export function normalizeDisplayFocus(value) {
  if (!value || typeof value !== "object") throw new Error("Bildfokus saknas.");
  const x = Number(value.x);
  const y = Number(value.y);
  const zoom = Number(value.zoom);
  if (
    ![x, y, zoom].every(Number.isFinite) ||
    x < 0 ||
    x > 100 ||
    y < 0 ||
    y > 100 ||
    zoom < 1 ||
    zoom > 2.5
  )
    throw new Error("Bildfokus måste ha position 0–100 och zoom 1–2,5.");
  return {
    x: Math.round(x),
    y: Math.round(y),
    zoom: Math.round(zoom * 100) / 100,
  };
}

export function imageDisplayStore(file = defaultFile) {
  const read = () => {
    if (!fs.existsSync(file)) return {};
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error("Bildinställningarna är ogiltiga.");
    return data;
  };
  const write = (next, recipeId) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(temporary, file);
    return next[recipeId];
  };
  const update = (recipeId, focus) => write({ ...read(), [recipeId]: normalizeDisplayFocus(focus) }, recipeId);
  const updateSelection = (recipe, input) => {
    const data = read();
    const previous = webImageState(recipe, data[recipe.id]);
    const allowed = new Set(webImageOptions(recipe).map((item) => item.imageId));
    const imageId = input.imageId ?? previous.selectedImageId;
    if (!allowed.has(imageId)) throw new Error("Bilden tillhör inte receptet.");
    if (input.images !== undefined && (!input.images || typeof input.images !== "object" || Array.isArray(input.images)))
      throw new Error("Bildinställningarna är ogiltiga.");
    const images = { ...previous.images };
    for (const [id, focus] of Object.entries(input.images || {})) {
      if (!allowed.has(id)) throw new Error("Bilden tillhör inte receptet.");
      images[id] = normalizeDisplayFocus(focus);
    }
    if (input.focus !== undefined) images[imageId] = normalizeDisplayFocus(input.focus);
    return write({ ...data, [recipe.id]: { version: 2, selectedImageId: imageId, images } }, recipe.id);
  };
  return { read, update, updateSelection };
}
