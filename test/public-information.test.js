import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

test("public information pages are standalone in both languages", async () => {
  for (const [file, language, title] of [
    ["om", "sv", "Om Matrik"], ["integritet", "sv", "Integritetspolicy"],
    ["es/om", "es", "Sobre Matrik"], ["es/integritet", "es", "Política de privacidad"],
  ]) {
    const html = await fs.readFile(new URL(`../public/${file}/index.html`, import.meta.url), "utf8");
    assert.ok(html.includes(`lang="${language}"`));
    assert.ok(html.includes(`<title>${title}`));
    assert.doesNotMatch(html, /\/src\/main|\/api\/status|\/auth\/login/);
    assert.match(html, /<nav[^>]*>\s*<a href=/);
    if (file === "om" || file === "es/om") {
      assert.match(html, /data-card-stack/);
      assert.match(html, /class="feature-card"/);
      assert.match(html, /\/information\.css/);
    }
  }
});

test("public navigation never returns the app shell on failure or offline", async () => {
  const source = (await fs.readFile(new URL("../public/sw.js", import.meta.url), "utf8"))
    .replace("__MATRIK_BUILD__", "test").replace("__MATRIK_ASSETS__", "[]");
  let handler, offline = false, missing = false;
  const stored = new Map([["https://matrik.test/", new Response("app shell")]]);
  const cache = { match: async key => stored.get(key.url)?.clone(),
    put: async (key, response) => stored.set(key.url, response) };
  vm.runInNewContext(source, {
    self: { location: { origin: "https://matrik.test" }, addEventListener: (name, fn) => { if (name === "fetch") handler = fn; } },
    caches: { open: async () => cache }, Request, Response, URL,
    fetch: async () => { if (offline) throw Error("offline"); return new Response(missing ? "missing" : "public page", { status: missing ? 404 : 200 }); },
  });
  async function navigate(path) {
    let result;
    handler({ request: new Request("https://matrik.test" + path), respondWith: value => { result = value; } });
    return result;
  }
  assert.equal(await (await navigate("/om/")).text(), "public page");
  offline = true;
  assert.equal(await (await navigate("/om/")).text(), "public page");
  assert.equal((await navigate("/es/integritet/")).status, 503);
  offline = false; missing = true;
  assert.equal((await navigate("/integritet/")).status, 404);
});

test("Om-sidan använder rätt tillbakaikon och separata inventeringsbilder", async () => {
  for (const [dir, lang] of [["om", "sv"], ["es/om", "es"]]) {
    const html = await fs.readFile(new URL(`../public/${dir}/index.html`, import.meta.url), "utf8");
    assert.match(html, /class="public-return"[^>]*><svg/);
    assert.doesNotMatch(html, /AI-genererade|generaron con IA/);
    assert.ok(html.includes(`data-desktop-image="/demo/inventering-${lang}.webp"`));
    assert.ok(html.includes(`data-mobile-image="/demo/inventering-mobil-${lang}.webp"`));
  }
});
