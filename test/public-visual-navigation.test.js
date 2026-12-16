import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import sharp from "sharp";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");

test("symbolen behåller originalets pixlar och har separata maskbara ikoner", async () => {
  const logo = new URL("../public/matrik-logo.png", import.meta.url).pathname;
  const symbol = new URL("../public/matrik-symbol.png", import.meta.url).pathname;
  const original = await sharp(logo).extract({ left: 200, top: 200, width: 300, height: 300 }).ensureAlpha().raw().toBuffer();
  const extracted = await sharp(symbol).extract({ left: 217, top: 200, width: 300, height: 300 }).ensureAlpha().raw().toBuffer();
  assert.ok(extracted.equals(original), "Tallrikens mitt ska bevara originalpixlarna");
  const manifest = JSON.parse(await read("public/manifest.webmanifest"));
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(item => item.sizes === `${size}x${size}` && item.purpose === "maskable");
    assert.ok(icon);
    const metadata = await sharp(new URL("../public" + icon.src, import.meta.url).pathname).metadata();
    assert.equal(metadata.width, size);
    assert.equal(metadata.height, size);
  }
});

test("publika sidor delar språkväljare och återgång i båda språken", async () => {
  for (const page of ["om", "es/om", "integritet", "es/integritet"]) {
    const html = await read(`public/${page}/index.html`);
    assert.match(html, /<matrik-language-picker language="(?:sv|es)" data-page="(?:om|integritet)"/);
    assert.match(html, /class="public-return" href="\/"/);
    assert.match(html, /class="brand" href="\/"/);
    assert.doesNotMatch(html, /\/src\/main|\/api\/status/);
  }
  for (const page of ["om", "es/om"]) {
    const html = await read(`public/${page}/index.html`);
    assert.doesNotMatch(html, /class="button-row"|syntetiskt hushåll|fotografías de comida generadas por IA/);
    assert.deepEqual([...html.matchAll(/class="feature-mark" aria-hidden="true">(\d+)</g)].map(m => m[1]), ["1","2","3","4","5","6"]);
  }
});

test("registrering visar e-post först i en tillgänglig utfällning", async () => {
  const auth = await read("src/AuthPanel.jsx");
  const section = auth.slice(auth.indexOf('if (view === "register") return'), auth.indexOf('  return <section className="auth-panel">'));
  assert.match(section, /Skapa ditt konto/);
  assert.match(section, /Välj hur du vill registrera dig\./);
  assert.match(section, /googleOption/);
  assert.match(section, /aria-expanded=\{registerExpanded\}/);
  assert.match(section, /inert=\{!registerExpanded\}/);
  assert.match(section, /minLength=\{12\}/);
  assert.match(section, /Har du redan ett konto\?/);
  const es = JSON.parse(await read("data/i18n/ui-es.json"));
  for (const key of ["Skapa ditt konto", "Välj hur du vill registrera dig.", "Registrera dig med e-post", "Har du redan ett konto?"]) assert.ok(es[key]);
});
