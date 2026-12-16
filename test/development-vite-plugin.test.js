import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { devManifest, devServiceWorker, transformDevelopmentHtml, transformDevelopmentPublicHtml } from "../scripts/development-vite-plugin.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("DEV has its own installable PWA identity and icons", () => {
  const manifest = devManifest();
  assert.equal(manifest.name, "Matrik DEV");
  assert.equal(manifest.short_name, "Matrik DEV");
  assert.equal(manifest.id, "/");
  assert.deepEqual(manifest.related_applications, [
    { platform: "webapp", url: "/__matrik_dev__/manifest.webmanifest", id: "/" },
  ]);
  assert.equal(
    devManifest("https://lenovard.tailc13527.ts.net:8444").related_applications[0].id,
    "https://lenovard.tailc13527.ts.net:8444/",
  );
  assert.deepEqual(manifest.icons.map(icon => icon.src), [
    "/__matrik_dev__/icon-192.png?v=3",
    "/__matrik_dev__/icon-512.png?v=3",
    "/__matrik_dev__/icon-192-maskable.png?v=3",
    "/__matrik_dev__/icon-512-maskable.png?v=3",
  ]);
  for (const size of [192, 512])
    assert.ok(fs.statSync(path.join(root, `src/dev-assets/icon-${size}.png`)).size > 1000);
});

test("DEV html and service worker are marked and namespaced separately", () => {
  const html = transformDevelopmentHtml(fs.readFileSync(path.join(root, "index.html"), "utf8"));
  const worker = devServiceWorker();
  assert.match(html, /<title>Matrik DEV<\/title>/);
  assert.doesNotMatch(html, /matrik-dev-banner/);
  assert.match(html, /#9b4a1b/);
  assert.match(html, /__matrik_dev__\/manifest\.webmanifest/);
  assert.match(html, /__matrik_dev__\/favicon\.svg/);
  assert.doesNotMatch(worker, /__MATRIK_(?:BUILD|ASSETS)__/);
  assert.match(worker, /matrik-dev-shell-/);
  assert.match(worker, /matrik-dev-data-v1/);
  assert.match(worker, /matrik-dev-images-v1/);
  assert.match(worker, /request\.destination === "script"/);
  assert.doesNotMatch(worker, /matrik-shell-/);
});

test("DEV:s publika sidor behåller rätt systemfärg", () => {
  const html = fs.readFileSync(path.join(root, "public/om/index.html"), "utf8");
  assert.match(transformDevelopmentPublicHtml(html), /name="theme-color" content="#9b4a1b"/);
  assert.match(html, /name="theme-color" content="#36503c"/);
});
