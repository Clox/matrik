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
