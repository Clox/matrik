import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import catalog from "../shared/ingredient-icons.json" with { type: "json" };
import { ingredientIconId, ingredientIconUrl } from "../shared/ingredient-icons.js";

const iconDir = path.resolve("public/ingredient-icons");
test("alla publicerade ingrediens-ID:n har en säker lokal illustration", () => {
  const ids = Array.from({ length: 190 }, (_, index) => String(index + 1));
  assert.deepEqual(Object.keys(catalog.ingredients).sort(), [...ids].sort());
  for (const id of ids) {
    const { icon, kind } = catalog.ingredients[id];
    assert.ok(["specific", "category", "generic"].includes(kind));
    const url = catalog.assets[icon];
    assert.match(url, /^\/ingredient-icons\/[a-z-]+\.svg$/);
    const svg = fs.readFileSync(path.join(iconDir, path.basename(url)), "utf8");
    assert.match(svg, /<svg\b/);
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|\bon\w+\s*=|(?:xlink:)?href\s*=\s*["']https?:/i);
  }
  assert.equal(catalog.assets.generic, "/ingredient-icons/generic.svg");
  assert.equal(ingredientIconId("unknown"), "generic");
  assert.equal(ingredientIconUrl("unknown"), catalog.assets.generic);
  assert.equal(ingredientIconUrl(3), ingredientIconUrl("3"));
});
