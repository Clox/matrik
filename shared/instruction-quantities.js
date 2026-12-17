import {
  calculateQuantity,
  convertQuantity,
  formatQuantity,
  kitchenNumber,
  cleanQuantity,
  formatKitchenQuantity,
  profileFor,
  practicalPart,
} from "./quantity-engine.js";
import catalogCopy from "../data/i18n/catalog-es.json" with { type: "json" };

// A step has translated text with named placeholders and shared references.
export function renderQuantitySteps(
  recipe,
  steps,
  servings,
  language,
  format = (n, u, ref, line) => ref.bare ? formatQuantity(n, language) :
    formatKitchenQuantity(n, u, line ? profileFor(line, recipe) : null, language),
) {
  if (!Array.isArray(steps)) return null;
  const used = new Map(), shares = new Map(),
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
      if (ref.mode === "mixture") {
        const key = `mixture:${ref.mixture}`;
        const previous = used.get(key) || 0;
        if (!ref.mixture || !Array.isArray(ref.ingredientIds) ||
            !ref.ingredientIds.every(id => recipe.ingredients.some(line => String(line.ingredientId) === String(id))) ||
            !(ref.share > 0 && previous + ref.share <= 1 + 1e-8))
          throw new Error("Ogiltig blandningsandel.");
        const labels = language === "es"
          ? ["la mitad de", "el resto de"] : ["hälften av", "resten av"];
        if (ref.share !== 0.5) throw new Error("Blandningsandelen saknar språkform.");
        const label = ref.label?.[language];
        if (!label) throw new Error("Blandningens namn saknas.");
        values[token] = language === "es"
          ? previous ? `el resto de ${label}` : `la mitad de ${label}`
          : previous ? `resten av ${label}` : `hälften av ${label}`;
        used.set(key, previous + ref.share);
        continue;
      }
      const independent = ["fixed", "scaled"].includes(ref.mode) && !ref.ingredientId;
      const primary = recipe.ingredients.filter(line => String(line.ingredientId) === String(ref.ingredientId));
      const matches = independent
        ? [{ quantity: ref.amount, unit: ref.unit, scaling: "Proportionell" }]
        : primary.length ? primary : recipe.ingredients.flatMap(line => line.alternatives || [])
          .filter(line => String(line.ingredientId) === String(ref.ingredientId));
      if (matches.length !== 1) throw new Error("Ingrediensreferensen måste vara entydig.");
      const line = matches[0],
        q = calculateQuantity(line, servings, recipe.servings, recipe).practical;
      const previous = used.get(ref.ingredientId) || 0;
      let amount,
        unit = line.unit,
        consumes = false;
      if (ref.mode === "whole") amount = q;
      else if (ref.mode === "share") {
        if (!(Number(ref.share) > 0 && Number(ref.share) <= 1))
          throw new Error("Ogiltig andel.");
        const share = (shares.get(ref.ingredientId) || 0) + Number(ref.share);
        if (share > 1 + 1e-8) throw new Error("Delmängderna överstiger ingrediensmängden.");
        shares.set(ref.ingredientId, share);
        const cumulative = share >= 1 - 1e-8 ? q :
          practicalPart(q, share, line.unit, profileFor(line, recipe));
        amount = cleanQuantity(Math.max(0, cumulative - previous));
        consumes = true;
      } else if (ref.mode === "part") {
        const base = convertQuantity(ref.amount, ref.unit, line.unit);
        if (base == null || !(base > 0) || !(Number(line.quantity) > 0))
          throw new Error("Ogiltig delmängd.");
        const share = (shares.get(ref.ingredientId) || 0) + base / Number(line.quantity);
        if (share > 1 + 1e-8) throw new Error("Delmängderna överstiger ingrediensmängden.");
        shares.set(ref.ingredientId, share);
        const cumulative = share >= 1 - 1e-8 ? q :
          practicalPart(q, share, line.unit, profileFor(line, recipe));
        amount = cleanQuantity(Math.max(0, cumulative - previous));
        consumes = true;
      } else if (ref.mode === "remainder") {
        amount = cleanQuantity(Math.max(0, q - previous));
        consumes = true;
      } else if (ref.mode === "scaled") {
        if (!independent || !(Number(ref.amount) > 0) || !ref.unit) throw new Error("Ogiltig skalad mängd.");
        amount = q;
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
      const named = ref.named?.[language];
      let value = named
        ? `${kitchenNumber(amount, language)} ${named[amount <= 1 ? 0 : 1]}`
        : format(amount, unit, ref, matches[0]);
      if (ref.suffix?.[language]) value += ` ${language === "es" && !ref.bare ? "de " : ""}${ref.suffix[language]}`;
      values[token] = value;
    }
    const placeholders = [...text.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)];
    if (placeholders.some((m) => !(m[1] in values)))
      throw new Error("Mängdreferens saknas.");
    let output = text.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (_, key) => values[key]);
    const intro = step.yieldIntro;
    if (intro?.source?.[language] && output.startsWith(intro.source[language]))
      output = intro.template[language].replace("{n}", formatQuantity(servings * intro.perServing, language)) +
        output.slice(intro.source[language].length);
    // Older introductions describe the original batch and the ingredient
    // table. The quantities below already follow the selected servings.
    output = output.replace(/^Grundrecept för (?:4|fyra) portioner\. Vid 6 eller 8 portioner: [^\n.]+\.\s*/i, "")
      .replace(/^(?:Receta básica para 4 porciones|La receta básica para cuatro porciones)\. Para 6 u 8 porciones: [^\n.]+\.\s*/i, "")
      .replace(/^Grundrecept för (?:4|fyra) portioner\.\s*/i, "")
      .replace(/^(?:Receta básica para 4 porciones|Receta básica para cuatro porciones)\.\s*/i, "");
    output = output.replace(/(?:Vid|För) 6 eller 8 portioner/g, servings > 4 ? `Vid ${servings} portioner` : "Vid en större sats")
      .replace(/Para 6 (?:u|o) 8 porciones/g, servings > 4 ? `Para ${servings} porciones` : "Para una cantidad mayor");
    if (language === "es" && recipe.ingredients.some(l => l.ingredientId === "112") &&
        !recipe.ingredients.some(l => l.ingredientId === "185"))
      output = output.replaceAll("azúcar pulverizada", "azúcar granulado");
    for (const [from, to] of step.replacements?.[language] || [])
      output = output.replaceAll(from, to);
    rendered.push(output);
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

// Source fingerprints protect offsets when an editor changes either translation.
export function instructionFingerprint(text) {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(text || ""))
    hash = Math.imul(hash ^ byte, 16777619) >>> 0;
  return hash.toString(16);
}

export function annotationSteps(recipe, version, annotation) {
  if (!annotation || !Array.isArray(annotation.spans)) return null;
  const sv = version === "full" ? recipe.recipe : recipe.cardRecipe;
  const es = catalogCopy[sv];
  if (!sv || !es || instructionFingerprint(sv) !== annotation.hash?.sv ||
      instructionFingerprint(es) !== annotation.hash?.es) return null;
  const refs = {}, texts = { sv, es };
  for (const lang of ["sv", "es"]) {
    let end = 0, text = "";
    const ordered = annotation.spans.map((span, i) => ({ span, token: `q${i}` }))
      .sort((a,b) => a.span[lang][0] - b.span[lang][0]);
    for (const { span, token } of ordered) {
      const [start, stop] = span[lang] || [];
      if (!Number.isInteger(start) || !Number.isInteger(stop) || start < end ||
          stop <= start || stop > texts[lang].length) return null;
      text += texts[lang].slice(end, start) + `{${token}}`;
      end = stop;
      // Some legacy spans include the noun along with the measure. Preserve
      // it when replacing the span with a scaled quantity.
      if (lang === "sv") {
        const original = sv.slice(start, stop);
        const translated = es.slice(...span.es);
        const water = /pastavatten/i.test(original) ? { sv: "pastavatten", es: "agua de la pasta" } :
          /kranvatten/i.test(original) ? { sv: "kranvatten", es: "agua del grifo" } :
          /vatten/i.test(original) ? { sv: "vatten", es: "agua" } : null;
        refs[token] = water && /agua/i.test(translated) && !span.ref.suffix
          ? { ...span.ref, suffix: water } : span.ref;
      }
    }
    texts[lang] = text + texts[lang].slice(end);
  }
  const headings = {
    sv: "Mängder som nämns i texten gäller fyra portioner. För sex eller åtta portioner följs ingredienstabellen.",
    es: "Las cantidades que se indican en el texto corresponden a cuatro porciones. Para seis u ocho porciones, sigue la tabla de ingredientes."
  };
  if (texts.sv.startsWith(headings.sv) && texts.es.startsWith(headings.es)) {
    texts.sv = texts.sv.slice(headings.sv.length);
    texts.es = texts.es.slice(headings.es.length);
  }
  return [{ text: texts, refs, yieldIntro: annotation.yieldIntro, replacements: annotation.replacements,
    partial: annotation.complete !== true, source: sv }];
}

export function structuredStepsFor(recipe, version, config) {
  const annotated = annotationSteps(recipe, version, config?.annotations?.[recipe.id]?.[version]);
  if (annotated) return annotated;
  const steps = config?.instructions?.[recipe.id]?.[version];
  const source = version === "full" ? recipe.recipe : recipe.cardRecipe;
  return Array.isArray(steps) && (!steps[0]?.source || steps[0].source === source) ? steps : null;
}

export function validateAnnotations(catalog, annotations) {
  for (const [id, versions] of Object.entries(annotations || {})) {
    const recipe = catalog.recipes.find(r => r.id === id);
    if (!recipe) throw new Error(`Recept saknas: ${id}`);
    for (const [version, annotation] of Object.entries(versions)) {
      if (!["full", "short"].includes(version)) throw new Error("Ogiltig receptversion.");
      const steps = annotationSteps(recipe, version, annotation);
      if (!steps) throw new Error(`Instruktionen har ändrats: ${id} ${version}`);
      for (let portions = 1; portions <= 12; portions++)
        for (const language of ["sv", "es"])
          renderQuantitySteps(recipe, steps, portions, language);
    }
  }
}
