import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { chromium } from "playwright-core";
import { webImageOptions, webImageFields } from "../shared/web-image.js";

// Create the public calendar illustrations from the same photographs as the app.
// Only the finished illustrations are written to the repository.
const index = process.argv.indexOf("--published-dir");
const published = index < 0 ? "" : process.argv[index + 1];
if (!published || !path.isAbsolute(published)) throw new Error("Ange en absolut publicerad katalog med --published-dir.");
const catalog = JSON.parse(await fs.readFile(path.join(published, "catalog.json"), "utf8"));
let display = {};
try { display = JSON.parse(await fs.readFile(path.join(path.dirname(published), "image-display.json"), "utf8")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
const ids = ["M007", "M022", "M025", "M014", "M010", "M006", "M031"];
const names = {
  sv: ["Tacos", "Potatis- & purjolökssoppa", "Teriyakikyckling", "Lasagne", "Panerad fisk med mos", "Hemmagjord pizza", "Chili con carne"],
  es: ["Tacos", "Sopa de patata y puerro", "Pollo teriyaki", "Lasaña", "Pescado con puré", "Pizza casera", "Chili con carne"],
};
const escape = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const photos = await Promise.all(ids.map(async id => {
  const original = catalog.catalog.recipes.find(r => r.id === id);
  if (!original) throw new Error("Recept saknas: " + id);
  const recipe = { ...original, ...webImageFields(original, display[id]) };
  const option = webImageOptions(recipe).find(o => o.imageId === (recipe.webImageId || recipe.imageId));
  const variant = !option || option.imageId === recipe.imageId ? "base" : option.variantId;
  const entry = catalog.imageIndex[`${id}:${variant}`];
  if (!entry || !/^[a-f0-9]{64}$/.test(entry.filename)) throw new Error("Bild saknas: " + id);
  const bytes = await fs.readFile(path.join(published, "images", entry.filename));
  const photo = await sharp(bytes).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  const focus = recipe.webImageFocus || { x: 50, y: 20, zoom: 1 };
  return { url: "data:image/webp;base64," + photo.toString("base64"), focus };
}));
const font = async (family, weight) => {
  const file = `node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`;
  return (await fs.readFile(file)).toString("base64");
};
const fonts = `@font-face{font-family:DM;src:url(data:font/woff2;base64,${await font("dm-sans",700)})}
@font-face{font-family:Playfair;src:url(data:font/woff2;base64,${await font("playfair-display",700)})}`;
const user = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>';
const cart = '<svg viewBox="0 0 24 24"><path d="M2 3h3l3 13h11l3-10H6"/><circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/></svg>';
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
try {
  for (const language of ["sv", "es"]) for (const mobile of [false, true]) {
    const weekdays = language === "sv" ? ["ons","tors","fre","lör","sön","mån","tis"] : ["mié","jue","vie","sáb","dom","lun","mar"];
    const today = language === "sv" ? "Idag" : "Hoy";
    const cards = photos.map(({url,focus},i) => `<div class="day ${i === 0 ? "today" : ""}">
      <img src="${url}" style="object-position:${Number(focus.x)}% ${Number(focus.y)}%;transform:scale(${Number(focus.zoom) || 1});transform-origin:${Number(focus.x)}% ${Number(focus.y)}%">
      <div class="shade"></div><div class="date"><b>${16+i}</b> ${weekdays[i]}</div>
      ${i === 0 ? `<span class="today-label">${today}</span>` : ""}
      <div class="meal"><strong>${escape(names[language][i])}</strong><span>${user} 4 ${cart}</span></div></div>`).join("");
    const html = `<!doctype html><meta charset="utf-8"><style>${fonts}
      *{box-sizing:border-box}html,body{margin:0;background:#f4f1e9;color:#253729;font-family:DM,sans-serif;overflow:hidden}
      h3{font:700 15px Playfair,Georgia,serif;color:#35553c;margin:0 0 8px;padding:0 0 4px;border-bottom:1px solid #d5ddcf}
      .grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
      .day{position:relative;isolation:isolate;overflow:hidden;height:154px;border:1px solid #d9e0d4;border-radius:11px;color:white}
      .day img,.shade{position:absolute;inset:0;width:100%;height:100%;z-index:-1;object-fit:cover}
      .shade{background:linear-gradient(180deg,#102417ad 0%,#10241748 40%,#102417d6 100%)}
      .today{outline:3px solid #e77b25;outline-offset:-3px}
      .date{display:flex;align-items:baseline;gap:5px;padding:5px 9px;font-size:11px}
      .date b{font:700 27px/1 Playfair,Georgia,serif}
      .today-label{position:absolute;top:5px;right:6px;border-radius:20px;background:#b95313;padding:2px 7px;font-size:11px}
      .meal{position:absolute;bottom:0;left:0;right:0;display:flex;align-items:center;gap:3px;padding:5px 8px 8px;font-size:12px;line-height:1.18}
      .meal strong{flex:1;min-width:0;overflow-wrap:anywhere;text-shadow:0 1px 3px #102417}
      .meal span{display:flex;align-items:center;gap:2px;white-space:nowrap;font-size:11px}
      svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      @media(max-width:700px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.day{height:125px}}
      </style><h3>${language === "sv" ? "December 2026" : "diciembre de 2026"}</h3><div class="grid">${cards}</div>`;
    const page = await browser.newPage({ viewport: mobile ? {width:345,height:290} : {width:1028,height:191}, deviceScaleFactor:2 });
    await page.setContent(html);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); });
    const png = await page.screenshot();
    const out = `public/demo/planering-${mobile ? "mobil-" : ""}${language}.webp`;
    await sharp(png).extract({left:0,top:0,width:mobile?690:2055,height:mobile?580:382}).webp({quality:88}).toFile(out + ".tmp");
    await fs.rename(out + ".tmp", out);
    await page.close();
  }
} finally { await browser.close(); }
