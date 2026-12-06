import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const dist = path.resolve("dist");
const assetDir = path.join(dist, "assets");
const assets = [
  "/",
  "/manifest.webmanifest",
  "/brand-mark.svg",
  "/favicon.svg",
];
if (fs.existsSync(assetDir))
  assets.push(...fs.readdirSync(assetDir).map((name) => `/assets/${name}`));
const build = crypto
  .createHash("sha256")
  .update(JSON.stringify(assets))
  .update(fs.readFileSync(path.join(dist, "index.html")))
  .digest("hex")
  .slice(0, 12);
const source = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
fs.writeFileSync(
  path.join(dist, "sw.js"),
  source
    .replace("__MATRIK_BUILD__", build)
    .replace("__MATRIK_ASSETS__", JSON.stringify(assets)),
);
