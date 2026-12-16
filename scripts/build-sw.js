import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const dist = path.resolve("dist");
const assetDir = path.join(dist, "assets");
const assets = [
  "/",
  "/om/", "/integritet/", "/es/om/", "/es/integritet/",
  "/manifest.webmanifest",
  "/brand-mark.svg", "/brand-mark.svg?v=3",
  "/favicon.svg", "/favicon.svg?v=3", "/matrik-logo.png?v=3",
  "/matrik-symbol.png?v=3", "/matrik-logo-dark.png?v=3", "/public-navigation.js", "/languages.js", "/language-picker.js", "/language-picker.css",
  "/icon-192.png", "/icon-512.png", "/icon-192-maskable.png", "/icon-512-maskable.png",
  "/icon-192.png?v=3", "/icon-512.png?v=3", "/icon-192-maskable.png?v=3", "/icon-512-maskable.png?v=3",
  "/information.css", "/card-stack.js",
];
const ingredientDir = path.join(dist, "ingredient-icons");
if (fs.existsSync(ingredientDir))
  assets.push(...fs.readdirSync(ingredientDir).filter((name) => name.endsWith(".svg")).map((name) => `/ingredient-icons/${name}`));
if (fs.existsSync(assetDir))
  assets.push(...fs.readdirSync(assetDir).map((name) => `/assets/${name}`));
const build = crypto
  .createHash("sha256")
  .update(JSON.stringify(assets))
  .update(fs.readFileSync(path.join(dist, "index.html")))
  .update(fs.readFileSync(path.join(dist, "matrik-logo.png")))
  .update(fs.readFileSync(path.join(dist, "matrik-logo-dark.png")))
  .update(fs.readFileSync(path.join(dist, "brand-mark.svg")))
  .update(fs.readFileSync(path.join(dist, "favicon.svg")))
  .update(fs.readFileSync(path.join(dist, "icon-512.png")))
  .digest("hex")
  .slice(0, 12);
const source = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
fs.writeFileSync(
  path.join(dist, "sw.js"),
  source
    .replace("__MATRIK_BUILD__", build)
    .replace("__MATRIK_ASSETS__", JSON.stringify(assets)),
);
