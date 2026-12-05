import test from "node:test";
import assert from "node:assert/strict";
import {
  beginSync,
  clearSyncError,
  retrySync,
  subscribeSync,
} from "../src/sync-state.js";

test("synkronisering skiljer på pågående arbete, fel och säkert återförsök", () => {
  const states = [];
  const unsubscribe = subscribeSync((state) => states.push(state));
  const first = beginSync();
  const second = beginSync(() => {
    const retried = beginSync();
    retried();
    clearSyncError();
  });
  assert.equal(states.at(-1).pending, 2);
  first();
  second(new Error("Nätverksfel"));
  assert.equal(states.at(-1).pending, 0);
  assert.equal(states.at(-1).error, "Nätverksfel");
  assert.equal(states.at(-1).retryable, true);
  retrySync();
  assert.equal(states.at(-1).pending, 0);
  assert.equal(states.at(-1).error, "");
  assert.equal(states.at(-1).retryable, false);
  unsubscribe();
});
