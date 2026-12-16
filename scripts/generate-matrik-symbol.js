import fs from "node:fs/promises";
import sharp from "sharp";

// Extract the plate directly from the original login logo. Its alpha channel,
// pixels and proportions are preserved. The extra space only centers the crop.
const original = "public/matrik-logo.png";
// Isolate the connected plate from the lettering and underline. Preserve the
// source RGBA pixels, including the antialiased edge around the plate.
const width = 700, height = 735;
const { data, info } = await sharp(original).extract({ left: 0, top: 0, width, height })
  .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.channels !== 4) throw new Error("Logotypen måste ha en alfakanal.");
const mask = new Uint8Array(width * height);
const queue = new Int32Array(width * height);
let start = 0, end = 0;
const add = index => {
  const x = index % width, y = Math.floor(index / width);
  const onPlate = ((x - 350) / 350) ** 2 + ((y - 365) / 370) ** 2 <= 1;
  if (onPlate && !mask[index] && data[index * 4 + 3] > 8) {
    mask[index] = 1;
    queue[end++] = index;
  }
};
add(350 * width + 350);
while (start < end) {
  const index = queue[start++], x = index % width, y = Math.floor(index / width);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < width && ny >= 0 && ny < height) add(ny * width + nx);
  }
}
// Include the faint antialiasing just outside the connected region.
for (let pass = 0; pass < 3; pass++) {
  const expanded = mask.slice();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = y * width + x;
    if (!mask[index]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) expanded[ny * width + nx] = 1;
    }
  }
  mask.set(expanded);
}
for (let i = 0; i < mask.length; i++) if (!mask[i]) data[i * 4 + 3] = 0;
const symbol = await sharp(data, { raw: { width, height, channels: 4 } })
  .extend({ left: 17, right: 18, top: 0, bottom: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png().toBuffer();
await fs.writeFile("public/matrik-symbol.png", symbol);
for (const [file, size, rasterSize] of [["brand-mark.svg", 128, 256], ["favicon.svg", 64, 64]]) {
  const raster = await sharp(symbol).resize(rasterSize, rasterSize).png().toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Matrik"><image width="${size}" height="${size}" href="data:image/png;base64,${raster.toString("base64")}"/></svg>\n`;
  await fs.writeFile("public/" + file, svg);
}

// Maskable icons keep the entire plate inside the central 80% safe circle.
for (const size of [192, 512]) {
  for (const [suffix, fraction] of [["", 0.94], ["-maskable", 0.76]]) {
    const inner = Math.round(size * fraction);
    const plate = await sharp(symbol).resize(inner, inner).png().toBuffer();
    const offset = Math.floor((size - inner) / 2);
    await sharp({ create: { width: size, height: size, channels: 4, background: "#f4f1e9" } })
      .composite([{ input: plate, left: offset, top: offset }])
      .png().toFile(`public/icon-${size}${suffix}.png`);
  }
}
