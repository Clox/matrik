import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";

test("inloggningslogotypen har en ogenomskinlig vit tallrik med skuggning och transparent omgivning", async () => {
  const png = await readFile(new URL("../public/matrik-logo.png", import.meta.url));
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const alpha = (x, y) => data[(y * width + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(width - 1, height - 1), 0);

  // Sample just inside the rim so that the antialiased edge may stay translucent.
  let white = 0;
  let shaded = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width * 0.32; x++) {
      const dx = (x * 960 / width - 155) / 145;
      const dy = (y * 330 / height - 158) / 149;
      if (dx * dx + dy * dy > 1) continue;
      assert.equal(alpha(x, y), 255, `Genomskinligt porslin vid (${x}, ${y})`);
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r === 255 && g === 255 && b === 255) white++;
      if (r > 180 && r < 235 && Math.abs(r - g) < 8 && Math.abs(r - b) < 8) shaded++;
    }
  }
  assert.ok(white > 100, "Tallriken behöver rent vita högdagrar");
  assert.ok(shaded > 100, "Brättets skuggning saknas");
});
