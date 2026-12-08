import test from "node:test";
import assert from "node:assert/strict";
import { calendarDays } from "../shared/calendar-window.js";
import { shiftDate } from "../shared/meal-plan.js";

test("kalendern visar 30 sammanhängande dagar över månad och år", () => {
  for (const [first, last] of [
    ["2026-12-28", "2027-01-26"],
    ["2027-02-01", "2027-03-02"],
    ["2028-02-15", "2028-03-15"],
    ["2027-06-15", "2027-07-14"],
  ]) {
    const days = calendarDays(first, 30);
    assert.equal(days.length, 30);
    assert.equal(days[0], first);
    assert.equal(days.at(-1), last);
    assert.equal(new Set(days).size, 30);
  }
});

test("upprepade utökningar bevarar befintliga datum utan överlapp", () => {
  let first = "2026-12-28";
  let count = 30;
  const initial = calendarDays(first, count);
  for (let index = 0; index < 3; index++) {
    first = shiftDate(first, -30);
    count += 30;
    const days = calendarDays(first, count);
    assert.deepEqual(
      days.slice(30),
      calendarDays(shiftDate(first, 30), count - 30),
    );
    assert.equal(new Set(days).size, days.length);
  }
  count += 60;
  const extended = calendarDays(first, count);
  assert.deepEqual(extended.slice(90, 120), initial);
  assert.equal(new Set(extended).size, extended.length);
  assert.deepEqual(calendarDays("2026-12-28", 30), initial);
});
