import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { checkCatalog } from "../shared/recipe-quality.js";
import { publicCatalog } from "../shared/catalog-privacy.js";

const file = process.env.MATRIK_QUALITY_CATALOG;
test("privat katalog passerar kvalitetskontrollen", { skip: !file }, async () => {
  const input = JSON.parse(await fs.readFile(file, "utf8"));
  const report = checkCatalog(publicCatalog(input.catalog || input));
  const errors = [...report.ingredients, ...report.recipes].filter(i => i.severity === "error");
  // Avoid printing private recipe names or quantities in shared test logs.
  assert.equal(report.configErrors.length + errors.length, 0,
    "Katalogen har kvalitetsfel. Kör quality:check lokalt för detaljer.");
});
