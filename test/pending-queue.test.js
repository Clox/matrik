import test from "node:test";
import assert from "node:assert/strict";
import { newestPendingQueue } from "../src/pending-queue.js";

test("en nyare lokal kö överlever om IndexedDB-skrivningen inte hann klart", () => {
  const first = { updatedAt: 100, actions: [{ operationId: "first" }] };
  const latest = {
    updatedAt: 101,
    actions: [...first.actions, { operationId: "second" }],
  };
  assert.equal(newestPendingQueue(first, latest), latest);
  assert.equal(newestPendingQueue(null, latest), latest);
  assert.equal(newestPendingQueue(latest, first), latest);
  assert.equal(newestPendingQueue(latest, null), latest);
  assert.equal(newestPendingQueue(latest, { updatedAt: 102 }), latest);
});
