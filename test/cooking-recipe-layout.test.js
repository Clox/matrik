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

test("receptspråk använder egna översättningar och visar svensk reservtext", async () => {
  const { recipeName, catalogText, hasMissingRecipeTranslation, displayMeasure } =
    await vite.ssrLoadModule("/src/catalog-language.js");
  assert.equal(recipeName({ id: "M001", name: "Mustig köttgryta" }, false, "sv"), "Mustig köttgryta");
  assert.match(recipeName({ id: "M001", name: "Mustig köttgryta" }, false, "es"), /cerdo/);
  const missing = { id: "M99999", name: "Ny rätt", recipe: "Ny instruktion", ingredients: [] };
  assert.equal(recipeName(missing, false, "es"), "Ny rätt");
  assert.equal(catalogText(missing.recipe, "es"), "Ny instruktion");
  assert.equal(hasMissingRecipeTranslation(missing, "es"), true);
  assert.equal(hasMissingRecipeTranslation(missing, "sv"), false);
  assert.deepEqual(displayMeasure("0,75", "dl", "es"), { amount: "75", unit: "ml" });
});
