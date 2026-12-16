import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";

test("den officiella logotypen har transparent omgivning och en detaljrik tallrik", async () => {
  const png = await readFile(new URL("../public/matrik-logo.png", import.meta.url));
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = (x, y) => data[(y * info.width + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(info.width - 1, info.height - 1), 0);
  let white = 0, shaded = 0, opaque = 0, samples = 0;
  for (let y = 55; y < 670; y++) for (let x = 50; x < 650; x++) {
    if (((x - 350) / 300) ** 2 + ((y - 362) / 310) ** 2 > 1) continue;
    const i = (y * info.width + x) * 4;
    const [r, g, b, a] = data.subarray(i, i + 4);
    samples++;
    if (a >= 250) opaque++;
    if (r >= 248 && g >= 248 && b >= 248) white++;
    if (r > 180 && r < 245 && Math.abs(r - g) < 8 && Math.abs(r - b) < 8) shaded++;
  }
  assert.ok(opaque / samples > .99, "Tallrikens mitt ska vara ogenomskinlig");
  assert.ok(white > 100 && shaded > 100, "Tallrikens högdagrar och skuggning ska finnas kvar");
});

test("mörk logotyp behåller originalets alfa, tallrik och guldfärgade kniv", async () => {
  const read = name => sharp(new URL("../public/" + name, import.meta.url).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const light = await read("matrik-logo.png");
  const dark = await read("matrik-logo-dark.png");
  assert.deepEqual(dark.info, light.info);
  let changed = 0, plateDifferences = 0, alphaDifferences = 0, goldDifferences = 0;
  for (let y = 0; y < light.info.height; y++) for (let x = 0; x < light.info.width; x++) {
    const i = (y * light.info.width + x) * 4;
    if (light.data[i + 3] !== dark.data[i + 3]) alphaDifferences++;
    const different = light.data[i] !== dark.data[i] || light.data[i + 1] !== dark.data[i + 1] || light.data[i + 2] !== dark.data[i + 2];
    if (!different) continue;
    changed++;
    if (x < 700) plateDifferences++;
    if (light.data[i] > light.data[i + 1] + 30 && light.data[i + 1] > light.data[i + 2] + 30) goldDifferences++;
  }
  assert.ok(changed > 10000);
  assert.equal(plateDifferences, 0);
  assert.equal(alphaDifferences, 0);
  assert.equal(goldDifferences, 0);
});
