import test from "node:test";
import assert from "node:assert/strict";
import {
  readApiResponse,
  validateMealPlanUpdate,
} from "../src/api-response.js";

test("HTML och felaktigt JSON från API blir begripligt fel utan rå HTML", async () => {
  for (const response of [
    new Response("<html>login</html>", {
      status: 502,
      headers: { "content-type": "text/html" },
    }),
    new Response("<html>bad</html>", {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
    new Response(JSON.stringify({ error: "<h1>bad</h1>" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    }),
  ]) {
    await assert.rejects(
      readApiResponse(response, "/api/meal-plan"),
      (error) =>
        !error.message.includes("<") && !error.message.includes("login"),
    );
  }
});

test("giltigt API-fel behåller status och användbar text", async () => {
  const response = new Response(
    JSON.stringify({ error: "Listan har ändrats." }),
    {
      status: 409,
      headers: { "content-type": "application/json; charset=utf-8" },
    },
  );
  await assert.rejects(
    readApiResponse(response),
    (error) => error.status === 409 && error.message === "Listan har ändrats.",
  );
});

test("inköp kvitteras först när servern skickar en ny planrevision", () => {
  assert.throws(
    () => validateMealPlanUpdate({ revision: 4, entries: [] }, 4),
    /bekräftade inte/,
  );
  assert.throws(
    () => validateMealPlanUpdate({ revision: 5 }, 4),
    /bekräftade inte/,
  );
  assert.equal(
    validateMealPlanUpdate({ revision: 5, entries: [] }, 4).revision,
    5,
  );
});
