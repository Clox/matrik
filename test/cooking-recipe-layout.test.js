import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let vite;
let CookingRecipe;

before(async () => {
  vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  globalThis.localStorage = { getItem: () => null };
  ({ default: CookingRecipe } = await vite.ssrLoadModule(
    "/src/CookingRecipe.jsx",
  ));
  const { setHouseholdContext } = await vite.ssrLoadModule("/src/household-context.js");
  setHouseholdContext("account-test", "household-test");
});

after(async () => {
  await vite?.close();
  delete globalThis.localStorage;
});

test("receptets titel och genvägar ligger utanför bilden, medan tillagningen är synlig", () => {
  const markup = renderToStaticMarkup(
    React.createElement(CookingRecipe, {
      recipe: {
        id: "M002",
        name: "Stekt fläskkarré med klyftpotatis",
        servings: 4,
        ingredients: [],
        recipe: "Tillaga rätten.",
      },
      json: async () => ({}),
      onBack: () => {},
      onPlan: () => {},
      onAdmin: () => {},
    }),
  );
  const heroEnd = markup.indexOf("</header>");
  assert.ok(heroEnd > 0);
  assert.ok(markup.indexOf("Stekt fläskkarré", heroEnd) > heroEnd);
  assert.match(markup, /Anteckningar/);
  assert.match(markup, /Tillbaka/);
  assert.match(markup, /lucide-arrow-left/);
  assert.doesNotMatch(markup, /← Till recept/);
  assert.match(markup, /Inga omdömen ännu/);
  assert.match(markup, /Tillaga rätten\./);
  assert.doesNotMatch(markup, /Egna anteckningar/);
});
