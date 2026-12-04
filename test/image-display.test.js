import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  imageDisplayStore,
  normalizeDisplayFocus,
} from "../server/image-display.js";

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
