import test from "node:test";
import assert from "node:assert/strict";
import { defaultRecipePreferences, validRecipePreferencesPatch } from "../shared/recipe-preferences.js";

test("receptinställningar tillåter endast kända språk och visningslägen", () => {
  assert.equal(defaultRecipePreferences.recipeLanguage, null);
  assert.equal(defaultRecipePreferences.desktopView, "cards");
  assert.equal(defaultRecipePreferences.mobileView, "cards");
  assert.ok(validRecipePreferencesPatch({ recipeLanguage: "es", quickEnabled: true, quickLanguages: ["sv", "es"], mobileView: "list" }));
  assert.ok(validRecipePreferencesPatch({ recipeLanguage: null }));
  for (const patch of [{}, [], null, { recipeLanguage: "xx" }, { quickLanguages: ["sv", "sv"] },
    { quickEnabled: "true" }, { desktopView: "grid" }, { accountId: "other" }])
    assert.equal(validRecipePreferencesPatch(patch), false);
});
