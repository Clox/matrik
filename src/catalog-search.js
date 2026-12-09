import recipeTitles from "../data/i18n/recipe-titles-es.json" with { type: "json" };
import ingredientNames from "../data/i18n/ingredients-es.json" with { type: "json" };
import aliases from "../data/i18n/search-aliases-es.json" with { type: "json" };

// Accent folding retains ñ: n and ñ distinguish different Spanish words.
export function normalizeSearch(value) {
  return String(value ?? "").toLocaleLowerCase("es").replace(/ñ/g, "\u0000")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0000/g, "ñ").trim();
}

function matches(terms, query) {
  const needle = normalizeSearch(query);
  return !needle || terms.some((term) => normalizeSearch(term).includes(needle));
}

export function ingredientSearchTerms(item) {
  const id = String(item?.ingredientId ?? item?.id ?? "");
  return [id, item?.name, ingredientNames[id], ...(aliases.ingredients[id] || [])];
}

export function ingredientMatchesSearch(item, query) {
  return matches(ingredientSearchTerms(item), query);
}

export function recipeSearchResult(recipe, query) {
  const needle = normalizeSearch(query);
  if (!needle) return { recipe, reason: "name" };
  const direct = [recipe.id, recipe.id?.slice(1), recipe.name, recipe.shortName,
    ...(recipeTitles[recipe.id] || []), ...(aliases.recipes[recipe.id] || [])];
  if (matches(direct, needle)) return { recipe, reason: "name" };
  const ingredient = (recipe.ingredients || []).flatMap((line) => [line, ...(line.alternatives || [])])
    .find((line) => ingredientMatchesSearch(line, needle));
  return ingredient ? { recipe, reason: "ingredient", ingredient } : null;
}

export function rankRecipeMatches(recipes, query) {
  const found = recipes.map((recipe) => recipeSearchResult(recipe, query)).filter(Boolean);
  return found.sort((a, b) => (a.reason === "ingredient") - (b.reason === "ingredient"));
}
