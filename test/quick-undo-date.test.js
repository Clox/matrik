import assert from "node:assert/strict";
import test from "node:test";
import { shiftDate } from "../shared/meal-plan.js";
import { quickUndoReturnDate } from "../src/quick-undo-date.js";

test("undo returns to the registered day after automatic advancement", () => {
  const registration = { date: "2026-12-10", autoAdvancedTo: "2026-12-11", navigationVersion: 4 };
  assert.equal(quickUndoReturnDate(registration, "2026-12-11", 4), "2026-12-10");
});

test("undo preserves a date chosen by the user, even after returning to the advanced date", () => {
  const registration = { date: "2026-12-10", autoAdvancedTo: "2026-12-11", navigationVersion: 4 };
  assert.equal(quickUndoReturnDate(registration, "2026-12-12", 5), null);
  assert.equal(quickUndoReturnDate(registration, "2026-12-11", 6), null);
});

test("undo preserves the date when automatic advancement was disabled", () => {
  const registration = { date: "2026-12-10", autoAdvancedTo: null, navigationVersion: 4 };
  assert.equal(quickUndoReturnDate(registration, "2026-12-10", 4), null);
});

test("automatic advancement and undo cross month and year boundaries", () => {
  for (const date of ["2026-12-31", "2027-01-31"]) {
    const advanced = shiftDate(date, 1);
    assert.equal(quickUndoReturnDate({ date, autoAdvancedTo: advanced, navigationVersion: 4 }, advanced, 4), date);
  }
});
