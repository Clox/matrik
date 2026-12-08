// Audit the published catalog against committed Spanish translations.
import fs from "node:fs";
import path from "node:path";

const catalogFile = process.argv[2] || ".local/published/catalog.json";
const catalog = JSON.parse(fs.readFileSync(catalogFile, "utf8")).catalog;
const read = (file) => JSON.parse(fs.readFileSync(path.resolve("data/i18n", file), "utf8"));
const titles = read("recipe-titles-es.json");
const ingredients = read("ingredients-es.json");
const copy = read("catalog-es.json");
const recipes = catalog.recipes || [];
const ingredientOptions = catalog.ingredientOptions || [];
const missingNames = recipes.filter((recipe) => !titles[recipe.id]?.[0] || !titles[recipe.id]?.[1]).map((recipe) => recipe.id);
const missingIngredients = ingredientOptions.filter((item) => !ingredients[item.id]).map((item) => item.id);
const missingLong = recipes.filter((recipe) => recipe.recipe && !copy[recipe.recipe]).map((recipe) => recipe.id);
const missingShort = recipes.filter((recipe) => recipe.cardRecipe && !copy[recipe.cardRecipe]).map((recipe) => recipe.id);
const sourceDetails = [...new Set(recipes.flatMap((recipe) => [
  ...(recipe.preparations || []).map((item) => item.instruction),
  ...(recipe.ingredients || []).flatMap((line) => [line.note, line.preparation, line.purchaseNote,
    ...(line.alternatives || []).flatMap((item) => [item.note, item.preparation, item.purchaseNote])]),
]).filter(Boolean))];
const missingDetails = sourceDetails.filter((source) => !copy[source]);
console.log(`Published catalog: ${recipes.length} recipes, ${ingredientOptions.length} ingredients`);
console.log(`Missing Spanish titles: ${missingNames.length}; ingredient names: ${missingIngredients.length}`);
console.log(`Missing Spanish long instructions: ${missingLong.length}; short instructions: ${missingShort.length}`);
console.log(`Missing Spanish preparation and ingredient notes: ${missingDetails.length}/${sourceDetails.length}`);
if (missingNames.length || missingIngredients.length || missingLong.length || missingShort.length || missingDetails.length) {
  console.log(JSON.stringify({ missingNames, missingIngredients, missingLong, missingShort, missingDetails }, null, 2));
  process.exitCode = 1;
}
