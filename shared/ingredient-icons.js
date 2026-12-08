import iconCatalog from "./ingredient-icons.json" with { type: "json" };

export function ingredientIconId(ingredientId) {
  return iconCatalog.ingredients[String(ingredientId)]?.icon || "generic";
}

export function ingredientIconUrl(ingredientId) {
  return iconCatalog.assets[ingredientIconId(ingredientId)];
}
