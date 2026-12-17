import { isPrivateIngredient } from "./catalog-privacy.js";
// Reviewed, source-guarded changes for a catalogue snapshot. Never infer product data.
export function applyEditorialReview(input, plan) {
  if (plan?.version !== 1 || !Array.isArray(input?.recipes) || !Array.isArray(input?.ingredientOptions))
    throw new Error("Ogiltig katalog eller granskningsplan.");
  const catalog = structuredClone(input), changes = [], changedRecipes = new Set();
  const matches = (object, fields) => Object.entries(fields).every(([key, value]) => object[key] === value);
  for (const [id, unit] of Object.entries(plan.defaultUnits)) {
    const item = catalog.ingredientOptions.find(i => String(i.id) === id);
    if (!item) throw new Error("Ingrediens saknas: " + id);
    if (item.defaultUnit === unit) continue;
    if (String(item.defaultUnit || "") !== "") throw new Error("Standardenhet har ändrats: " + id);
    item.defaultUnit = unit;
    changes.push({ ingredient: id, field: "defaultUnit", before: "", after: unit });
  }
  for (const entry of plan.recipes) {
    const recipe = catalog.recipes.find(r => r.id === entry.recipe);
    const lines = recipe?.ingredients.filter(l => String(l.ingredientId) === entry.ingredient) || [];
    if (lines.length !== 1) throw new Error("Ingrediensrad är inte entydig: " + entry.recipe + "/" + entry.ingredient);
    const line = lines[0];
    if (matches(line, entry.after)) continue;
    if (!matches(line, entry.before) || Object.keys(entry.after).some(key =>
      !(key in entry.before) && line[key] != null && line[key] !== ""))
      throw new Error("Ingrediensraden har ändrats: " + entry.recipe + "/" + entry.ingredient);
    Object.assign(line, entry.after);
    changedRecipes.add(recipe.id);
    changes.push({ recipe: recipe.id, ingredient: entry.ingredient, before: entry.before, after: entry.after });
  }
  for (const entry of plan.textChanges) {
    const recipe = catalog.recipes.find(r => r.id === entry.recipe);
    if (!recipe || !entry.from || !entry.to) throw new Error("Ogiltig textändring.");
    if (recipe.ingredients.some(line => isPrivateIngredient(line) || (line.alternatives || []).some(isPrivateIngredient)))
      throw new Error("Privat källtext kräver separat granskning: " + entry.recipe);
    for (const field of entry.fields) {
      const text = recipe[field];
      if (typeof text !== "string") throw new Error("Instruktion saknas: " + entry.recipe);
      const count = text.split(entry.from).length - 1;
      if (!count && text.includes(entry.to)) continue;
      if (count !== 1) throw new Error("Texten är inte entydig: " + entry.recipe + "/" + field);
      recipe[field] = text.replace(entry.from, entry.to);
      changedRecipes.add(recipe.id);
    }
  }
  return { catalog, changes, changedRecipes: [...changedRecipes] };
}

// Reapply reviewed changes before a DEV import or publication. Missing records
// may be absent from a partial catalogue. Changed source fields stop the import.
export function reconcileEditorialImport(input, plan) {
  const recipes = new Set((input.recipes || []).map(r => r.id));
  const ingredients = new Set((input.ingredientOptions || []).map(i => String(i.id)));
  // Older DEV exports may already contain the reviewed 28 g projection.
  // Accept only its documented source and exact original quantity.
  input = structuredClone(input);
  const normalized = [];
  const taco = input.recipes?.find(r => r.id === "M007")?.ingredients.find(l => String(l.ingredientId) === "14");
  const entry = plan.recipes.find(e => e.recipe === "M007" && e.ingredient === "14");
  if (taco && entry && taco.quantity === 28 && taco.unit === "g" &&
      taco.quantityReference?.source === "https://www.mathem.se/se/products/7637-santa-maria-taco-kryddmix-mild/" &&
      taco.scaling === "Proportionell" && taco.rounding === "Uppåt")
    { Object.assign(taco, entry.after); normalized.push("M007"); }
  const quesadilla = input.recipes?.find(r => r.id === "M056")?.ingredients.find(l => String(l.ingredientId) === "14");
  const spiceEntry = plan.recipes.find(e => e.recipe === "M056" && e.ingredient === "14");
  if (quesadilla && !quesadilla.packageReferenceId && spiceEntry && quesadilla.quantity === 8.4 && quesadilla.unit === "g" &&
      quesadilla.quantityReference?.source === "https://www.recepten.se/info/tacokrydda.html" &&
      quesadilla.scaling === "Proportionell")
    { Object.assign(quesadilla, spiceEntry.after); normalized.push("M056"); }
  const result = applyEditorialReview(input, {
    ...plan,
    defaultUnits: Object.fromEntries(Object.entries(plan.defaultUnits).filter(([id]) => ingredients.has(id))),
    recipes: plan.recipes.filter(e => recipes.has(e.recipe)),
    textChanges: plan.textChanges.filter(e => recipes.has(e.recipe)),
  });
  result.changedRecipes = [...new Set([...result.changedRecipes, ...normalized])];
  result.changes.push(...normalized.map(recipe => ({ recipe, field: "reviewedProjection" })));
  return result;
}
