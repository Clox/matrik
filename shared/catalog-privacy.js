import culinaryRules from "../data/culinary-quantity.json" with { type: "json" };

// Published recipes may contain legacy household-specific lines. Keep the
// source intact and expose only a reviewed public projection.
const publicText = {
  M007: {
    name: "Tacos", shortName: "Tacos",
    recipe: "Tina majsen om du använder fryst majs. Hacka gurka, paprika och rödlök och lägg allt i skålar. Stek köttfärsen och blanda ner tacokryddan. Smaka av. Värm tortillabröden. Ställ fram gräddfil, riven ost, tacosås och tacochips. Var och en bygger sin taco efter smak.",
    cardRecipe: "Tina majsen om den är fryst. Hacka gurka, paprika och rödlök och lägg i skålar. Stek köttfärsen genomstekt och rör ner tacokryddan. Smaka av. Värm tortillabröden. Ställ fram majs, grönsaker, gräddfil, riven ost, tacosås och tacochips. Fyll bröden efter smak.",
  },
};
export const PUBLIC_CATALOG_VERSION = 2;
function projectLegacyQuantities(recipe) {
  const references = culinaryRules.legacyReferences || {};
  return { ...recipe, ingredients: (recipe.ingredients || []).map(original => {
    if (recipe.id === "M007" && original.ingredientId === "15" &&
        original.note === "standard för familjen") original = { ...original, note: "" };
    const line = { ...original, alternatives: (original.alternatives || []).map(alt => {
      const replacement = culinaryRules.legacyPreparations?.[`${recipe.id}:${alt.ingredientId}`];
      return replacement && alt.preparation === replacement.from ? { ...alt, preparation: replacement.to } : alt;
    }) };
    const ref = references[`${recipe.id}:${line.ingredientId}`];
    const unresolved = culinaryRules.unresolvedLegacy?.[`${recipe.id}:${line.ingredientId}`];
    if (unresolved && line.unit === unresolved.unit && Number(line.quantity) === unresolved.quantity)
      return { ...line, packageSizeUnknown: true };
    if (!ref || line.unit !== ref.fromUnit || Number(line.quantity) !== ref.fromAmount || isPrivateIngredient(line))
      return line;
    return { ...line, quantity: ref.amount, unit: ref.unit, scaling: "Proportionell",
      quantityBasis: ref.basis || "net", quantityReference: { source: ref.source, estimated: ref.estimated, noteEs: ref.noteEs },
      purchaseNote: "", note: ref.note || "" };
  }) };
}
export function isPrivateIngredient(line) {
  return /personspecifik/i.test(String(line?.scaling || "")) ||
    ["household", "private"].includes(line?.visibility) || line?.scope === "household";
}
export function publicRecipe(recipe) {
  recipe = projectLegacyQuantities(recipe);
  if (!(recipe.ingredients || []).some(l => isPrivateIngredient(l) || (l.alternatives || []).some(isPrivateIngredient))) return recipe;
  const text = publicText[recipe.id];
  // Unreviewed recipes fail closed for free text and other editorial fields.
  const safe = Object.fromEntries(["id", "servings", "type", "category", "status",
    "activeTime", "totalTime", "imageId", "imageVariants", "imageCrop", "imageCropTarot",
    "imageWidth", "imageHeight", "selectedImageVariantId", "selectedImageVariantIdTarot",
    "webImageId", "webImageFocus", "webImageSettings", "revision"].filter(k => k in recipe)
    .map(k => [k, recipe[k]]));
  return { ...safe, name: text?.name || recipe.id, shortName: text?.shortName || recipe.id,
    recipe: text?.recipe || "", cardRecipe: text?.cardRecipe || "", description: "",
    preparations: [], hasPreparations: false, tags: [],
    ingredients: recipe.ingredients.filter(line => !isPrivateIngredient(line)).map(line =>
      ({ ...line, alternatives: (line.alternatives || []).filter(a => !isPrivateIngredient(a)) })) };
}
export function publicCatalog(catalog) {
  const privateIds = new Set(), publicIds = new Set();
  for (const recipe of catalog.recipes || []) for (const line of recipe.ingredients || []) {
    const target = isPrivateIngredient(line) ? privateIds : publicIds;
    if (line.ingredientId) target.add(line.ingredientId);
    for (const alt of line.alternatives || []) if (alt.ingredientId) (isPrivateIngredient(alt) ? privateIds : target).add(alt.ingredientId);
  }
  const hidden = id => privateIds.has(id) && !publicIds.has(id);
  const filterPrices = values => Object.fromEntries(Object.entries(values || {}).filter(([id]) => !hidden(id)));
  return { ...catalog, recipes: (catalog.recipes || []).map(publicRecipe),
    ingredientOptions: (catalog.ingredientOptions || []).filter(i => !hidden(i.id)),
    prices: filterPrices(catalog.prices), priceMeasures: filterPrices(catalog.priceMeasures) };
}
// The caller must obtain the plan through the household authorization boundary.
export function householdRecipes(recipes, plan) {
  const privateLines = plan?.privateIngredients || {};
  if (!Object.keys(privateLines).length) return recipes;
  return recipes.map(recipe => ({ ...recipe, ingredients: [...recipe.ingredients,
    ...(privateLines[recipe.id] || []).map(line => ({ ...line, ingredientId: `private:${line.id}`,
      scaling: "Personspecifik", quantityMode: "Exakt", purchaseMode: "Beräkna",
      required: true, canExclude: false, alternatives: [], cardVisibility: "Dölj" }))] }));
}

// A public editor cannot delete or overwrite the legacy private source.
// Text changes on such recipes require a separate reviewed migration.
export function preservePrivateRecipe(current, input) {
  const hidden = (current.ingredients || []).filter(isPrivateIngredient);
  const privateAlternatives = (current.ingredients || []).some(l => (l.alternatives || []).some(isPrivateIngredient));
  if (!hidden.length && !privateAlternatives) return input;
  const projected = publicRecipe(current);
  for (const key of ["recipe", "cardRecipe", "name", "shortName"])
    if (String(input[key] || "") !== String(projected[key] || ""))
      throw Object.assign(new Error("Recepttexten innehåller äldre privata uppgifter och kräver en separat granskning."), { status: 409 });
  return { ...input, recipe: current.recipe, cardRecipe: current.cardRecipe,
    name: current.name, shortName: current.shortName, tags: current.tags,
    preparations: current.preparations,
    ingredients: [...(input.ingredients || []).filter(line => !isPrivateIngredient(line)).map(line => {
      const original = current.ingredients.find(l => l.ingredientId === line.ingredientId);
      return { ...line, alternatives: [...(line.alternatives || []).filter(a => !isPrivateIngredient(a)),
        ...(original?.alternatives || []).filter(isPrivateIngredient)] };
    }), ...hidden] };
}
