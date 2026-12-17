import test from "node:test";
import assert from "node:assert/strict";
import { calendarColumns, calendarMonths } from "../shared/calendar-layout.js";
import { calendarDays } from "../shared/calendar-window.js";

test("kalenderns bredd växlar mellan sex och sju kolumner", () => {
  assert.equal(calendarColumns(639), 5);
  assert.equal(calendarColumns(640), 6);
  assert.equal(calendarColumns(747), 6);
  assert.equal(calendarColumns(748), 7);
  assert.equal(calendarColumns(2000), 7);
  assert.equal(calendarColumns(100), 2);
});

test("sju kolumner placerar datum på rätt veckodag över årsskiftet", () => {
  const days = calendarDays("2026-12-17", 25);
  const months = calendarMonths(days, 7);
  assert.equal(months[0].offset, 3);
  assert.equal(months[1].offset, 4);
  assert.deepEqual(months.flatMap(m => m.days), days);
  const leap = calendarMonths(calendarDays("2028-02-28", 4), 7);
  assert.equal(leap[0].days.at(-1), "2028-02-29");
  assert.equal(leap[1].offset, 2);
});

test("färre kolumner visar löpande dagar utan utfyllnad", () => {
  const months = calendarMonths(calendarDays("2026-12-17", 30), 6);
  assert.ok(months.every(m => m.offset === 0));
});
