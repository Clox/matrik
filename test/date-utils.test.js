import test from "node:test";
import assert from "node:assert/strict";
import { validIsoDate } from "../src/date-utils.js";

test("ISO-datumfältet accepterar skottår och avvisar ogiltiga månadsgränser", () => {
  assert.equal(validIsoDate("2028-02-29"), true);
  assert.equal(validIsoDate("2027-02-29"), false);
  assert.equal(validIsoDate("2026-04-31"), false);
  assert.equal(validIsoDate("2026-12-31"), true);
  assert.equal(validIsoDate("12/31/2026"), false);
});
