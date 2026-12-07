import test from "node:test";
import assert from "node:assert/strict";
import { suggestedGoogleName } from "../server/google.js";

test("Google föreslår endast förnamn vid kontoregistrering", () => {
  assert.equal(suggestedGoogleName({ given_name: "Mirelle", name: "Mirelle Exempel" }), "Mirelle");
  assert.equal(suggestedGoogleName({ name: "Oscar Exempel" }), "Oscar");
  assert.equal(suggestedGoogleName({ given_name: " Anna Maria ", name: "Annat Namn" }), "Anna");
  assert.equal(suggestedGoogleName({}), "");
});
