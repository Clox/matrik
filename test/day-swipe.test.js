import test from "node:test";
import assert from "node:assert/strict";
import { swipeDayOffset } from "../src/day-swipe.js";

test("horisontella svep byter dag men korta och vertikala gester gör det inte", () => {
  const start = { x: 180, y: 200 };
  assert.equal(swipeDayOffset(start, { x: 80, y: 205 }, 250), 1);
  assert.equal(swipeDayOffset(start, { x: 280, y: 195 }, 250), -1);
  assert.equal(swipeDayOffset(start, { x: 110, y: 200 }, 250), 0);
  assert.equal(swipeDayOffset(start, { x: 100, y: 290 }, 250), 0);
  assert.equal(swipeDayOffset(start, { x: 80, y: 205 }, 900), 0);
  assert.equal(swipeDayOffset(start, { x: 80, y: 205 }, 250, true), 0);
});
