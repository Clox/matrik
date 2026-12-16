import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";

// Input is captured by capture-demo-screenshots.js, at 2x device scale.
for (const language of ["sv", "es"]) {
  const input = path.resolve(".local", "demo-" + language);
  const calendar = path.join(input, "planering.png");
  const shopping = path.join(input, "inkopslista-mobil.png");
  const shoppingDimensions = await sharp(shopping).metadata();
  if (shoppingDimensions.width !== 780 || shoppingDimensions.height !== 1688)
    throw new Error("Inköpsbilden måste vara en synlig mobilskärm.");
  const dimensions = await sharp(calendar).metadata();
  if (dimensions.width !== 2880 || dimensions.height !== 1800)
    throw new Error("Kalenderbildens mått stämmer inte med fångstprofilen.");
  await fs.mkdir("public/demo", { recursive: true });
  await sharp(calendar).extract({ left: 680, top: 608, width: 2055, height: 382 })
    .webp({ quality: 85 }).toFile(`public/demo/planering-${language}.webp`);
  await sharp(path.join(input, "planering-mobil.png"))
    .extract({ left: 45, top: 650, width: 690, height: 580 })
    .webp({ quality: 85 }).toFile(`public/demo/planering-mobil-${language}.webp`);
  const inventory = path.join(input, "inventering.png");
  const inventoryDimensions = await sharp(inventory).metadata();
  if (inventoryDimensions.width !== 2880 || inventoryDimensions.height !== 1800)
    throw new Error("Inventeringsbildens mått stämmer inte med fångstprofilen.");
  await sharp(inventory).extract({ left: 840, top: 420, width: 1880, height: 1000 })
    .webp({ quality: 85 }).toFile(`public/demo/inventering-${language}.webp`);
  await sharp(path.join(input, "inventering-mobil.png"))
    .extract({ left: 16, top: 510, width: 748, height: 1020 })
    .webp({ quality: 85 }).toFile(`public/demo/inventering-mobil-${language}.webp`);
  await sharp(shopping).webp({ quality: 84 }).toFile(`public/demo/inkop-mobil-${language}.webp`);
}
