import test from "node:test";
import assert from "node:assert/strict";
import { savedInventoryEnd, inventoryWindow, withinInventoryWindow } from "../shared/inventory-period.js";

test("inventeringsperioden börjar idag och är inkluderande över månads- och årsskiften", () => {
  const today = "2026-12-29";
  const end = savedInventoryEnd(today, "seven");
  assert.equal(end, "2027-01-04");
  const window = inventoryWindow(today, end);
  assert.deepEqual(window, { from: today, to: "2027-01-04" });
  assert.equal(withinInventoryWindow({ date: today }, window), true);
  assert.equal(withinInventoryWindow({ date: end }, window), true);
  assert.equal(withinInventoryWindow({ date: "2027-01-05" }, window), false);
});

test("alla kommande omfattar även månader långt framåt och ogiltiga slutdatum nekas", () => {
  const today = "2026-12-08";
  const window = inventoryWindow(today, savedInventoryEnd(today, "all"));
  assert.equal(withinInventoryWindow({ date: "2027-08-15" }, window), true);
  assert.equal(withinInventoryWindow({ date: "2026-12-07" }, window), false);
  assert.equal(inventoryWindow(today, "2026-12-07"), null);
  assert.equal(inventoryWindow(today, "2027-02-29"), null);
  assert.equal(savedInventoryEnd(today, "custom:2026-12-12"), "2026-12-12");
  assert.equal(savedInventoryEnd(today, "custom:2026-12-07"), "2026-12-14");
});
