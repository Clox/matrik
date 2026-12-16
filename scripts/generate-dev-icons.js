import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public/icon-512.png");
const target = path.join(root, "src/dev-assets");
await fs.mkdir(target, { recursive: true });

for (const size of [192, 512]) {
  const scale = size / 512;
  const badgeWidth = Math.round(154 * scale);
  const badgeHeight = Math.round(70 * scale);
  const badge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${badgeWidth}" height="${badgeHeight}" viewBox="0 0 154 70"><rect x="2" y="2" width="150" height="66" rx="18" fill="#c45420" stroke="#fffaf0" stroke-width="4"/><text x="77" y="47" text-anchor="middle" font-family="Arial,sans-serif" font-size="35" font-weight="800" letter-spacing="1" fill="#fffaf0">DEV</text></svg>`);
  await sharp(source)
    .resize(size, size)
    .composite([{ input: badge, left: Math.round(344 * scale), top: Math.round(17 * scale) }])
    .png()
    .toFile(path.join(target, `icon-${size}.png`));
}

for (const size of [192, 512]) {
  const scale = size / 512;
  const badgeWidth = Math.round(120 * scale);
  const badgeHeight = Math.round(54 * scale);
  const badge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${badgeWidth}" height="${badgeHeight}" viewBox="0 0 120 54"><rect x="2" y="2" width="116" height="50" rx="14" fill="#c45420" stroke="#fffaf0" stroke-width="4"/><text x="60" y="37" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="800" fill="#fffaf0">DEV</text></svg>`);
  await sharp(path.join(root, `public/icon-${size}-maskable.png`))
    .composite([{ input: badge, left: Math.round(356 * scale), top: Math.round(28 * scale) }])
    .png().toFile(path.join(target, `icon-${size}-maskable.png`));
}
const symbol = await sharp(path.join(root, "public/matrik-symbol.png")).resize(64, 64).png().toBuffer();
await fs.writeFile(path.join(target, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Matrik DEV"><rect width="64" height="64" rx="14" fill="#f4f1e9"/><image x="2" y="2" width="60" height="60" href="data:image/png;base64,${symbol.toString("base64")}"/><circle cx="53" cy="11" r="7" fill="#d47a3f" stroke="#f4f1e9" stroke-width="2"/></svg>\n`);
