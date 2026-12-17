import test from "node:test";
import assert from "node:assert/strict";
import { checkRecipe, checkIngredient, checkCatalog, checkChangedCatalog } from "../shared/recipe-quality.js";
import { exceptionDraft, prepareExceptions, parseQualityExceptions } from "../shared/quality-exceptions.js";
import { defaultQuantityConfig } from "../shared/quantity-engine.js";
import { makeCatalog } from "../shared/schema.js";

const recipe = () => ({ id: "M999", name: "Soppa", servings: 4, recipe: "Koka.", cardRecipe: "Koka.",
  translations: { es: { name: "Sopa", recipe: "Cuece.", cardRecipe: "Cuece." } },
  ingredients: [{ ingredientId: "3", name: "Lök", quantity: 2, unit: "st", scaling: "Proportionell" }] });
test("fel i enhet och mängd skiljs från redaktionella varningar", () => {
  const r = recipe();
  assert.deepEqual(checkRecipe(r), []);
  r.ingredients[0].unit = "skvätt";
  r.ingredients[0].quantity = -1;
  assert.ok(checkRecipe(r).some(i => i.code === "unit" && i.severity === "error"));
  assert.ok(checkRecipe(r).some(i => i.code === "amount"));
});
test("dokumenterat undantag gäller bara rätt varning och ingrediens", () => {
  const r = recipe();
  r.ingredients[0].unit = "påse";
  const warning = checkRecipe(r).find(i => i.code === "package-unknown");
  r.qualityExceptions = prepareExceptions([exceptionDraft(warning, "Förpackningens storlek varierar.",
    "recipe", r, defaultQuantityConfig)], [], "recipe", r, defaultQuantityConfig, "test-reviewer");
  r.qualityExceptions = parseQualityExceptions(JSON.stringify(r.qualityExceptions));
  assert.ok(checkRecipe(r).some(i => i.code === "package-unknown" && i.severity === "exception"));
  r.ingredients[0].unit = "okänd";
  assert.ok(checkRecipe(r).some(i => i.code === "unit" && i.severity === "error"));
  r.ingredients[0].unit = "påse";
  r.servings = 6;
  assert.ok(checkRecipe(r).some(i => i.code === "package-unknown" && i.staleException));
  assert.throws(() => prepareExceptions([{ ...r.qualityExceptions[0], code: "unit" }], [],
    "recipe", r, defaultQuantityConfig, "test-reviewer"));
});
test("ingrediensundantag följer innehåll och regler", () => {
  const item = { id: "999", name: "Ny råvara", defaultUnit: "g" };
  const warning = checkIngredient(item).find(i => i.code === "profile-implicit");
  item.qualityExceptions = prepareExceptions([exceptionDraft(warning, "Tillfällig profil granskas manuellt.",
    "ingredient", item, defaultQuantityConfig)], [], "ingredient", item, defaultQuantityConfig, "test-reviewer");
  assert.ok(checkIngredient(item).some(i => i.severity === "exception"));
  assert.ok(checkIngredient({ ...item, defaultUnit: "kg" }).some(i => i.staleException));
  const config = structuredClone(defaultQuantityConfig);
  config.profiles.weight.tolerance += 0.001;
  assert.ok(checkIngredient(item, config).some(i => i.staleException));
});
test("Sheet-kolumnen bevarar ingrediensundantag efter omläsning", () => {
  const rows = { dishes: [["Rätt-ID", "Namn", "Har förberedelser"]], links: [["Rätt-ID", "Ingrediens-ID"]], tags: [],
    preparations: [["Förberedelse-ID", "Rätt-ID", "Typ", "Ledtid (min)", "Tidpunktstyp",
      "Instruktion", "Villkor", "Prioritet", "Aktiv", "Anteckning"]],
    ingredients: [["Ingrediens-ID", "Namn", "Standard-enhet", "Kvalitetsundantag"], ["999", "Ny råvara", "g", ""]] };
  const item = makeCatalog(rows).ingredientOptions[0];
  const warning = checkIngredient(item).find(i => i.code === "profile-implicit");
  const entries = prepareExceptions([exceptionDraft(warning, "Profilen granskas vid nästa revision.",
    "ingredient", item, defaultQuantityConfig)], [], "ingredient", item, defaultQuantityConfig, "test-reviewer");
  rows.ingredients[1][3] = JSON.stringify(entries);
  const reloaded = makeCatalog(rows).ingredientOptions[0];
  assert.ok(checkIngredient(reloaded).some(i => i.code === "profile-implicit" && i.severity === "exception"));
});
test("ett undantag täcker endast den granskade varningen", () => {
  const r = recipe();
  delete r.translations;
  r.recipe = "Koka 2 dl vatten.";
  const warning = checkRecipe(r).find(i => i.code === "translation");
  r.qualityExceptions = prepareExceptions([exceptionDraft(warning, "Namnet inväntar språkgranskning.",
    "recipe", r, defaultQuantityConfig)], [], "recipe", r, defaultQuantityConfig, "test-reviewer");
  assert.ok(checkRecipe(r).some(i => i.code === "translation" && i.severity === "exception"));
  assert.ok(checkRecipe(r).some(i => i.code === "translation" && i.severity === "warning"));
});
test("översättning, precision och förpackning granskas", () => {
  const r = recipe();
  delete r.translations;
  Object.assign(r.ingredients[0], { unit: "burk", quantity: 1.23456, packageSize: "stor" });
  const codes = checkRecipe(r).map(i => i.code);
  for (const code of ["translation", "precision", "package-unknown"]) assert.ok(codes.includes(code));
  assert.ok(checkIngredient({ id: "999", name: "Ny", defaultUnit: "g" }).some(i => i.code === "profile-implicit"));
  assert.deepEqual(checkCatalog({ recipes: [], ingredientOptions: [] }).configErrors, []);
});
test("publicering granskar ändrade poster och lämnar historiska poster till kataloggranskning", () => {
  const old = { ...recipe(), revision: "a" };
  const invalid = { ...old, ingredients: [{ ...old.ingredients[0], unit: "okänd" }] };
  const previous = { recipes: [old], ingredientOptions: [] };
  assert.deepEqual(checkChangedCatalog({ recipes: [invalid], ingredientOptions: [] }, previous), []);
  const changed = { ...invalid, revision: "b" };
  assert.ok(checkChangedCatalog({ recipes: [changed], ingredientOptions: [] }, previous)
    .some(i => i.code === "unit" && i.severity === "error"));
  assert.ok(checkCatalog({ recipes: [invalid], ingredientOptions: [] }).recipes.some(i => i.code === "unit"));
});
