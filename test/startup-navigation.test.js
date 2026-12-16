import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");

test("startvyn har kritisk styling före modulernas laddning", async () => {
  const html = await read("index.html");
  assert.match(html, /background: #f4f1e9/);
  assert.match(html, /#startup-fallback img/);
  assert.ok(html.indexOf("<style>") < html.indexOf('type="module"'));
  assert.match(html, /Cargando Matrik/);
  assert.match(html, /name="theme-color" content="#36503c"/);
});

test("informationssidorna kan användas fristående och delar navigering med appen", async () => {
  for (const page of ["om", "integritet", "es/om", "es/integritet"]) {
    const html = await read("public/" + page + "/index.html");
    assert.match(html, /src="\/public-navigation.js"/);
    assert.doesNotMatch(html, /\/src\/main|\/api\/status/);
  }
  const shell = await read("src/PublicNavigation.jsx");
  assert.match(shell, /hidden=\{Boolean\(page\)\}/);
  assert.match(shell, /history\.go\(-current\.depth\)/);
  assert.match(shell, /event\.origin !== location\.origin/);
  assert.match(shell, /event\.source !== frame\.current\?\.contentWindow/);
});
