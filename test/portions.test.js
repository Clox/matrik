import test from "node:test";
import assert from "node:assert/strict";
import { validServings } from "../shared/portions.js";

test("portioner accepterar enbart hela tal 1–100 vid sparande", () => {
  for (const value of ["1", "12", "100"]) assert.equal(validServings(value), true);
  for (const value of ["", "0", "-1", "1.5", "1,5", "1e2", "abc", "101", "1000", " 5 "])
    assert.equal(validServings(value), false, value);
});
