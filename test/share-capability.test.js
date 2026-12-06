import test from "node:test";
import assert from "node:assert/strict";
import { supportsTextShare } from "../src/share-capability.js";

test("huvudåtgärden använder plattformens faktiska textdelning", () => {
  assert.equal(supportsTextShare({}, "Lista"), false);
  assert.equal(supportsTextShare({ share() {} }, "Lista"), true);
  let examined;
  const platform = {
    share() {},
    canShare(data) {
      examined = data;
      return true;
    },
  };
  assert.equal(supportsTextShare(platform, "Ris: 300 g"), true);
  assert.deepEqual(examined, { text: "Ris: 300 g" });
  assert.equal(
    supportsTextShare({ ...platform, canShare: () => false }, "Lista"),
    false,
  );
  assert.equal(
    supportsTextShare(
      {
        ...platform,
        canShare: () => {
          throw Error();
        },
      },
      "Lista",
    ),
    false,
  );
});
