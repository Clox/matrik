import test from "node:test";
import assert from "node:assert/strict";
import { saveCatalogSnapshot } from "../src/offline-data.js";

test("bekräftat bildval uppdaterar katalogcachen utan att ändra privata planer eller appskal", async () => {
  const saved = globalThis.caches;
  const writes = [];
  globalThis.caches = {
    keys: async () => ["matrik-data-v1", "matrik-data-v2", "matrik-shell-test", "unrelated"],
    open: async (name) => ({ put: async (url, response) => writes.push({ name, url, data: await response.json() }) }),
  };
  try {
    const data = { recipes: [{ id: "M001", webImageId: "photo-b", webImageFocus: { x: 70, y: 30, zoom: 1.4 } }] };
    await saveCatalogSnapshot(data);
    assert.deepEqual(writes.map((item) => item.name), ["matrik-data-v1", "matrik-data-v2"]);
    assert.ok(writes.every((item) => item.url === "/api/catalog"));
    assert.deepEqual(writes[0].data, data);
  } finally { if (saved === undefined) delete globalThis.caches; else globalThis.caches = saved; }
});
