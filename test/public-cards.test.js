import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { publicCardStore, publicCardEligible } from "../server/public-cards.js";

test("publika kort följer redaktionellt urval och aktuell katalog", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-public-cards-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const publishedDir = path.join(root, "published");
  await fs.mkdir(path.join(publishedDir, "images"), { recursive: true });
  const image = "a".repeat(64);
  await sharp({ create: { width: 400, height: 600, channels: 3, background: "#aabb88" } })
    .png().toFile(path.join(publishedDir, "images", image));
  const recipe = { id: "M777", name: "Provgryta", shortName: "Provgryta", status: "Aktiv",
    type: "Maträtt", servings: 4, activeTime: 20, totalTime: 45, imageId: "image",
    cardRecipe: "Koka potatisen.", ingredients: [{ name: "Potatis", quantity: 800, unit: "g", scaling: "Proportionell" }] };
  const draft = { ...recipe, id: "M778", status: "Utkast" };
  const source = { catalog: { recipes: [recipe, draft] }, imageIndex: { "M777:base": { filename: image } } };
  const publish = () => fs.writeFile(path.join(publishedDir, "catalog.json"), JSON.stringify(source));
  await publish();
  const store = publicCardStore({ publishedDir, selectionFile: path.join(root, "selection.json"), cacheDir: path.join(root, "cache") });
  assert.equal(publicCardEligible(draft), false);
  assert.deepEqual((await store.currentManifest()).cards, []);
  await assert.rejects(store.setSelected("M778", true), { status: 422 });
  await assert.rejects(store.setSelected("../M777", true), { status: 422 });
  assert.deepEqual(await store.setSelected("M777", true), ["M777"]);
  const first = (await store.currentManifest()).cards[0];
  assert.ok(await store.asset(first.front));
  assert.equal(await store.asset("../catalog.json"), null);
  assert.equal((await store.rebuild()).generated, 0);
  recipe.shortName = "Ny gryta";
  await publish();
  assert.deepEqual((await store.currentManifest()).cards, []);
  assert.equal(await store.asset(first.front), null);
  assert.ok((await store.rebuild()).generated > 0);
  const updated = (await store.currentManifest()).cards[0];
  assert.notEqual(updated.front, first.front);
  recipe.status = "Utkast";
  await publish();
  await store.rebuild();
  assert.deepEqual((await store.currentManifest()).cards, []);
  assert.equal(await store.asset(updated.front), null);
  assert.deepEqual(await store.setSelected("M777", false), []);
});
