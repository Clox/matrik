import test from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, displayDate, isoWeek, mondayIndex, monthWeeks, parseDate, todayKey } from "../src/date-calendar.js";
import { validIsoDate } from "../src/date-utils.js";

test("ISO-veckor följer torsdagens vecka och år vid årsskiften", () => {
  for (const [date, year, week] of [
    ["2015-12-31", 2015, 53], ["2016-01-01", 2015, 53], ["2016-01-04", 2016, 1],
    ["2019-12-30", 2020, 1], ["2021-01-03", 2020, 53], ["2021-01-04", 2021, 1],
    ["2026-12-31", 2026, 53], ["2027-01-04", 2027, 1],
  ]) assert.deepEqual(isoWeek(date), { year, week }, date);
});
test("månadsrutnätet placerar varje datum i rätt veckorad", () => {
  const weeks = monthWeeks("2021-02-01");
  assert.equal(weeks.length, 4);
  assert.equal(weeks[0].days[0], "2021-02-01");
  assert.equal(weeks.at(-1).days[6], "2021-02-28");
  const january = monthWeeks("2021-01-01");
  assert.deepEqual({ year: january[0].year, week: january[0].week }, { year: 2020, week: 53 });
  assert.equal(january[0].days[4], "2021-01-01");
  for (const row of january) for (const [i, date] of row.days.entries()) if (date) assert.equal(mondayIndex(date), i);
});
test("datum och månader hanterar skottår, årsgränser och månadsslut", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2027-12-31", 2), "2028-02-29");
  assert.equal(addDays("0001-01-01", -1), "0001-01-01");
  assert.equal(addDays("9999-12-31", 1), "9999-12-31");
  assert.equal(validIsoDate("0099-02-28"), true);
  assert.equal(validIsoDate("1900-02-29"), false);
  assert.equal(validIsoDate("2000-02-29"), true);
});
test("svenska och spanska datum kan skrivas och återställas", () => {
  assert.equal(displayDate("2028-02-29", "sv"), "2028-02-29");
  assert.equal(displayDate("2028-02-29", "es"), "29/02/2028");
  assert.equal(parseDate("29/02/2028", "es"), "2028-02-29");
  assert.equal(parseDate("29/02/2027", "es"), null);
  assert.equal(parseDate("2026-13-01", "sv"), null);
  assert.equal(todayKey(new Date(2026, 11, 17, 12)), "2026-12-17");
});
