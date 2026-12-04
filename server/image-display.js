import fs from "node:fs";
import path from "node:path";

const defaultFile = path.resolve(".local/image-display.json");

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
  const update = (recipeId, focus) => {
    const next = { ...read(), [recipeId]: normalizeDisplayFocus(focus) };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(temporary, file);
    return next[recipeId];
  };
  return { read, update };
}
