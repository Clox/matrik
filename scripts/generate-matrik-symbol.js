import fs from "node:fs/promises";
import sharp from "sharp";

// Extract the plate directly from the original login logo. Its alpha channel,
// pixels and proportions are preserved. The extra space only centers the crop.
const original = "assets/branding/matrik-logo-source.png";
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
const extracted = await sharp(data, { raw: { width, height, channels: 4 } })
  .extend({ left: 17, right: 18, top: 0, bottom: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png().toBuffer();
// Reinforce the existing plate rim and its shadow only in the standalone
// resource. The official full logo and the M inside the plate stay unchanged.
const shadow = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="735" height="735">
  <defs><filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter></defs>
  <ellipse cx="367" cy="374" rx="340" ry="346" fill="#334338" opacity=".48" filter="url(#blur)"/>
</svg>`);
const rim = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="735" height="735">
  <ellipse cx="365" cy="363" rx="337" ry="344" fill="none" stroke="#647267" stroke-width="5" opacity=".28"/>
</svg>`);
const enhanced = await sharp(shadow).composite([{ input: extracted }, { input: rim }])
  .ensureAlpha().raw().toBuffer();
const originalSymbol = await sharp(extracted).ensureAlpha().raw().toBuffer();
for (let y = 0; y < 735; y++) for (let x = 0; x < 735; x++) {
  if (((x - 365) / 337) ** 2 + ((y - 363) / 344) ** 2 < .80) {
    const i = (y * 735 + x) * 4;
    originalSymbol.copy(enhanced, i, i, i + 4);
  }
}
const symbol = await sharp(enhanced, { raw: { width: 735, height: 735, channels: 4 } }).png().toBuffer();
await fs.writeFile("public/matrik-symbol.png", symbol);

// Set the spacing once from the master, before rendering either wordmark.
// The cut runs through the gap after the i and ends above the gold knife.
const { data: logo, info: raw } = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const forkLeft = 1710, shift = 24;
for (let y = 96; y < 600; y++) {
  const start = (y * raw.width + forkLeft) * 4;
  const end = (y + 1) * raw.width * 4;
  logo.copyWithin(start - shift * 4, start, end);
  logo.fill(0, end - shift * 4, end);
}
await sharp(logo, { raw }).png().toFile("public/matrik-logo.png");

// The bottom of the a overlaps the plate crop and extends under the t's
// crossbar. Follow the gaps between glyphs to preserve the plate and t.
for (let y = 0; y < raw.height; y++) {
  const bowl = y >= 435 && y < 600;
  for (let x = bowl ? 690 : 700; x < raw.width; x++) {
    const i = (y * raw.width + x) * 4;
    const [r, g, b, a] = logo.subarray(i, i + 4);
    const green = g - Math.max(r, b);
    if (!a || green <= 0) continue;
    // Alpha already carries the coverage of the a's antialiased edge.
    const inA = y >= 210 && y < 600 && x < (bowl ? 1050 : 1010);
    const weight = inA ? 1 : Math.max(0, Math.min(1, (green - 3) / 18));
    const shade = g / 255;
    const warm = [247 + 8 * shade, 242 + 8 * shade, 226 + 10 * shade];
    for (let c = 0; c < 3; c++) logo[i + c] = Math.round(logo[i + c] * (1 - weight) + warm[c] * weight);
  }
}
await sharp(logo, { raw }).png().toFile("public/matrik-logo-dark.png");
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
