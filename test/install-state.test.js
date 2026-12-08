import test from "node:test";
import assert from "node:assert/strict";
import { canRecommendInstall, deferRecommendation, recordInstallVisit } from "../src/install-state.js";

test("installationsrekommendation räknar separata besök och respekterar användarens val", () => {
  const savedWindow = globalThis.window;
  const savedStorage = globalThis.localStorage;
  const entries = new Map();
  globalThis.localStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
  let standalone = false;
  globalThis.window = { matchMedia: () => ({ matches: standalone }), navigator: {} };
  const hour = 60 * 60 * 1000;
  const start = 2_000_000_000_000;
  try {
    assert.equal(recordInstallVisit(start), 1);
    assert.equal(recordInstallVisit(start + hour), 1);
    assert.equal(recordInstallVisit(start + 4 * hour), 2);
    assert.equal(canRecommendInstall(start + 4 * hour), false);
    assert.equal(recordInstallVisit(start + 8 * hour), 3);
    assert.equal(canRecommendInstall(start + 8 * hour), true);
    deferRecommendation(false, start + 8 * hour);
    assert.equal(canRecommendInstall(start + 8 * hour + 29 * 24 * hour), false);
    assert.equal(canRecommendInstall(start + 8 * hour + 30 * 24 * hour), true);
    standalone = true;
    assert.equal(canRecommendInstall(start + 8 * hour + 30 * 24 * hour), false);
    standalone = false;
    deferRecommendation(true, start + 8 * hour);
    assert.equal(canRecommendInstall(start + 100 * 24 * hour), false);
  } finally {
    globalThis.window = savedWindow;
    globalThis.localStorage = savedStorage;
  }
});
