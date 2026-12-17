import {
  calculateQuantity,
  convertQuantity,
  formatQuantity,
  cleanQuantity,
} from "./quantity-engine.js";

// A step has translated text with named placeholders and shared references.
export function renderQuantitySteps(
  recipe,
  steps,
  servings,
  language,
  format = (n, u) => `${formatQuantity(n, language)} ${u}`,
) {
  if (!Array.isArray(steps)) return null;
  const used = new Map(),
    rendered = [];
  for (const step of steps) {
    const texts = step.text || {},
      text = texts[language] || texts.sv;
    if (typeof text !== "string") throw new Error("Instruktionstext saknas.");
    const refs = step.refs || {},
      values = {};
    for (const [token, ref] of Object.entries(refs)) {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(token) ||
        !text.includes(`{${token}}`)
      )
        throw new Error("Ogiltig mängdreferens.");
      const matches = recipe.ingredients.filter(
        (line) => String(line.ingredientId) === String(ref.ingredientId),
      );
      if (matches.length !== 1)
        throw new Error("Ingrediensreferensen måste vara entydig.");
      const line = matches[0],
        q = calculateQuantity(
          line,
          servings,
          recipe.servings,
          recipe,
        ).practical;
      const previous = used.get(ref.ingredientId) || 0;
      let amount,
        unit = line.unit,
        consumes = false;
      if (ref.mode === "whole") amount = q;
      else if (ref.mode === "share") {
        if (!(Number(ref.share) > 0 && Number(ref.share) <= 1))
          throw new Error("Ogiltig andel.");
        amount = cleanQuantity(q * Number(ref.share));
        consumes = true;
      } else if (ref.mode === "part") {
        const base = convertQuantity(ref.amount, ref.unit, line.unit);
        if (base == null || !(base > 0) || !(Number(line.quantity) > 0))
          throw new Error("Ogiltig delmängd.");
        amount = cleanQuantity((q * base) / Number(line.quantity));
        consumes = true;
      } else if (ref.mode === "remainder") {
        amount = cleanQuantity(Math.max(0, q - previous));
        consumes = true;
      } else if (ref.mode === "fixed") {
        amount = Number(ref.amount);
        unit = ref.unit;
        if (!(amount > 0) || !unit) throw new Error("Ogiltig fast mängd.");
      } else throw new Error("Okänt referensläge.");
      if (consumes) {
        if (previous + amount > q + 1e-8)
          throw new Error("Delmängderna överstiger ingrediensmängden.");
        used.set(ref.ingredientId, cleanQuantity(previous + amount));
      }
      values[token] = format(amount, unit, ref);
    }
    const placeholders = [...text.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)];
    if (placeholders.some((m) => !(m[1] in values)))
      throw new Error("Mängdreferens saknas.");
    rendered.push(
      text.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (_, key) => values[key]),
    );
  }
  return rendered;
}
export function validateInstructionSets(recipe, sets) {
  for (const [version, steps] of Object.entries(sets || {})) {
    if (
      !["full", "short"].includes(version) ||
      !Array.isArray(steps) ||
      (steps[0]?.source &&
        steps[0].source !==
          (version === "full" ? recipe.recipe : recipe.cardRecipe))
    )
      throw new Error("Instruktionstexten har ändrats.");
    for (const language of ["sv", "es"])
      renderQuantitySteps(recipe, steps, recipe.servings, language);
  }
}

export function structuredStepsFor(recipe, version, config) {
  const steps = config?.instructions?.[recipe.id]?.[version];
  const source = version === "full" ? recipe.recipe : recipe.cardRecipe;
  return Array.isArray(steps) &&
    (!steps[0]?.source || steps[0].source === source)
    ? steps
    : null;
}
