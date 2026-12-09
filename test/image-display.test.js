import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  imageDisplayStore,
  normalizeDisplayFocus,
} from "../server/image-display.js";
import { maxWebImageZoom, webImageFields, webImageOptions } from "../shared/web-image.js";
import { recipeImageUrl } from "../src/recipe-display-image.js";
import { recipeForProfile } from "../shared/image-variants.js";

test("bildfokus sparas per recept och behåller övriga inställningar", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-focus-"));
  try {
    const store = imageDisplayStore(path.join(directory, "focus.json"));
    assert.deepEqual(store.read(), {});
    store.update("M013", { x: 42, y: 25, zoom: 1.35 });
    store.update("M007", { x: 60, y: 50, zoom: 1 });
    assert.deepEqual(store.read(), {
      M013: { x: 42, y: 25, zoom: 1.35 },
      M007: { x: 60, y: 50, zoom: 1 },
    });
  } finally {
    fs.rmSync(directory, { recursive: true });
  }
});

test("ogiltigt bildfokus avvisas innan det sparas", () => {
  assert.throws(() => normalizeDisplayFocus({ x: -1, y: 50, zoom: 1 }));
  assert.throws(() => normalizeDisplayFocus({ x: 50, y: 50, zoom: 3 }));
  assert.deepEqual(normalizeDisplayFocus({ x: 12.6, y: 34.4, zoom: 1.237 }), {
    x: 13,
    y: 34,
    zoom: 1.24,
  });
});

test("appens bildval bevarar äldre fokus, individuella bilder och fysisk kortproduktion", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-images-"));
  try {
    const file = path.join(directory, "focus.json");
    const store = imageDisplayStore(file);
    const recipe = { id: "M001", imageId: "photo-a", selectedImageVariantId: "a", imageCrop: { x: 5 },
      imageVariants: [{ id: "a", fileId: "photo-a" }, { id: "b", fileId: "photo-b" }, { id: "duplicate", fileId: "photo-a" }] };
    const legacy = { x: 42, y: 27, zoom: 1.25 };
    const second = { x: 70, y: 30, zoom: 1.5 };
    store.update(recipe.id, legacy);
    const before = fs.readFileSync(file, "utf8");
    const fields = webImageFields(recipe, store.read()[recipe.id]);
    const draft = structuredClone(fields.webImageSettings);
    draft["photo-a"] = { x: 10, y: 20, zoom: 2 };
    draft["photo-b"] = second;
    assert.equal(fs.readFileSync(file, "utf8"), before, "preview/cancel must not write");
    assert.equal(webImageOptions(recipe).length, 2, "same original must not be duplicated");
    store.updateSelection(recipe, { imageId: "photo-b", images: { "photo-b": second } });
    assert.deepEqual(store.read()[recipe.id].images["photo-a"], legacy);
    assert.deepEqual(webImageFields(recipe, store.read()[recipe.id]).webImageFocus, second);
    store.updateSelection(recipe, { imageId: "photo-a" });
    assert.deepEqual(webImageFields(recipe, store.read()[recipe.id]).webImageFocus, legacy);
    store.updateSelection(recipe, { imageId: "photo-b" });
    const updated = { ...recipe, ...webImageFields(recipe, store.read()[recipe.id]) };
    assert.equal(updated.imageId, recipe.imageId);
    assert.deepEqual(updated.imageCrop, recipe.imageCrop);
    assert.equal(recipeForProfile(updated, { id: "mpc-poker" }).imageId, "photo-a");
    assert.match(recipeImageUrl(updated), /image=photo-b/);
    assert.deepEqual(store.read()[recipe.id].images["photo-b"], second);
    const saved = fs.readFileSync(file, "utf8");
    assert.throws(() => store.updateSelection(recipe, { imageId: "foreign-image" }));
    assert.throws(() => store.updateSelection(recipe, { images: { "photo-b": { x: -1, y: 20, zoom: 1 } } }));
    assert.equal(fs.readFileSync(file, "utf8"), saved, "invalid batch must be atomic");
  } finally { fs.rmSync(directory, { recursive: true }); }
});

test("1:1-gränsen följer cover-skalan för båda bildformaten och tillåter inte uppförstoring", () => {
  assert.equal(maxWebImageZoom({ width: 1200, height: 600 }, { width: 800, height: 400 }), 1.5);
  assert.equal(maxWebImageZoom({ width: 1200, height: 600 }, { width: 400, height: 400 }), 1.5);
  assert.equal(maxWebImageZoom({ width: 300, height: 200 }, { width: 800, height: 400 }), 1);
  assert.equal(maxWebImageZoom(null, { width: 800, height: 400 }), 1);
});
