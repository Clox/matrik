// AI-generated fictional food photography, used only while capturing the demo.
import sharp from "sharp";
import path from "node:path";
const positions = {
  M007: 0, M022: 1, M025: 2, M014: 3, M010: 4, M006: 5,
  M031: 6, M039: 7, M005: 8,
};
const cache = new Map();
export async function demoFoodArt(id) {
  const tile = positions[id] ?? 0;
  if (!cache.has(tile)) {
    const size = 418;
    cache.set(tile, sharp(path.resolve("scripts/demo-assets/maltider-ai.webp"))
      .extract({ left: (tile % 3) * size + 2, top: Math.floor(tile / 3) * size + 2, width: size - 4, height: size - 4 })
      .webp({ quality: 87 }).toBuffer());
  }
  return cache.get(tile);
}
