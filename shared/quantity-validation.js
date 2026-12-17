import {
  unitMeasure,
  defaultQuantityConfig,
  calculateQuantity,
} from "./quantity-engine.js";
const object = (x) => x && typeof x === "object" && !Array.isArray(x);
const finite = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
export function validateQuantityConfig(c) {
  const errors = [];
  if (
    !object(c) ||
    c.version !== 2 ||
    !object(c.profiles) ||
    !object(c.ingredients) ||
    !object(c.overrides) ||
    !Array.isArray(c.conversions) ||
    (c.annotations != null && !object(c.annotations)) ||
    !object(c.instructions)
  )
    return ["Ogiltig konfiguration."];
  if (
    !["exact", "weight", "liquid", "precision", "whole"].every(
      (id) => c.profiles[id],
    )
  )
    errors.push("Obligatoriska standardprofiler saknas.");
  for (const [id, p] of Object.entries(c.profiles)) {
    if (
      !/^[a-z][a-z0-9_-]{0,40}$/.test(id) ||
      !object(p) ||
      ![
        "any",
        "mass",
        "volume",
        "count",
        "slice",
        "clove",
        "can",
        "bag",
        "packet",
        "bottle",
        "carton",
        "kit",
      ].includes(p.family) ||
      !["nearest", "up", "down"].includes(p.direction) ||
      ![p.step, p.minimum, p.tolerance, p.purchaseStep].every(finite) ||
      p.tolerance > 1 ||
      (p.alwaysRound != null && typeof p.alwaysRound !== "boolean") ||
      !Array.isArray(p.allowedUnits) ||
      !Array.isArray(p.preferred) ||
      [...p.allowedUnits, ...p.preferred].some(
        (u) =>
          !unitMeasure(u) ||
          (p.family !== "any" && unitMeasure(u).family !== p.family),
      ) ||
      (p.family !== "any" && unitMeasure(p.baseUnit)?.family !== p.family)
    )
      errors.push(`Ogiltig profil: ${id}`);
  }
  if (c.roundingBands != null) {
    if (!object(c.roundingBands)) errors.push("Ogiltiga avrundningsintervall.");
    else for (const [id, bands] of Object.entries(c.roundingBands)) {
      let last = 0;
      if (!c.profiles[id] || !Array.isArray(bands) || !bands.length ||
          bands.some((b, index) => {
            if (!object(b) || !finite(b.step) || b.step <= 0 ||
                !finite(b.deviation) || b.deviation > 1 ||
                (b.below == null ? index !== bands.length - 1 : !finite(b.below) || b.below <= last))
              return true;
            if (b.below != null) last = b.below;
            return false;
          }) || bands.at(-1)?.below != null)
        errors.push(`Ogiltiga avrundningsintervall: ${id}`);
    }
  }
  for (const [id, p] of Object.entries({ ...c.ingredients, ...c.overrides }))
    if (!/^(\d+|[MD]\d+:\d+)$/.test(id) || !c.profiles[p])
      errors.push(`Ogiltig tilldelning: ${id}`);
  if (c.ingredientReviews != null) {
    if (!object(c.ingredientReviews)) errors.push("Ogiltigt ingrediensregister.");
    else for (const [id, review] of Object.entries(c.ingredientReviews)) {
      if (!/^\d+$/.test(id) || !object(review) ||
          (review.unitProfiles != null && (!object(review.unitProfiles) ||
            Object.entries(review.unitProfiles).some(([unit, profile]) =>
              !unitMeasure(unit) || !c.profiles[profile] ||
              !["any", unitMeasure(unit).family].includes(c.profiles[profile]?.family)))))
        errors.push(`Ogiltig enhetsprofil: ${id}`);
    }
  }
  const pairs = new Set();
  for (const x of c.conversions) {
    if (!object(x)) {
      errors.push("Ogiltig omräkning.");
      continue;
    }
    const key = `${x.ingredientId}|${x.from}`;
    if (
      !/^\d+$/.test(String(x.ingredientId)) ||
      !unitMeasure(x.from) ||
      !unitMeasure(x.to) ||
      !finite(x.factor) ||
      x.factor <= 0 ||
      !String(x.source || "").trim() ||
      !["exact", "estimated"].includes(x.kind) ||
      typeof x.approved !== "boolean" ||
      (x.uncertainty != null &&
        (!finite(x.uncertainty) || x.uncertainty > 1)) ||
      pairs.has(key)
    )
      errors.push(`Ogiltig omräkning: ${key}`);
    pairs.add(key);
  }
  return errors;
}
export function simulateQuantity(
  line,
  servings,
  baseServings,
  home = 0,
  recipe = {},
  config = undefined,
) {
  const result = calculateQuantity(
    line,
    servings,
    baseServings,
    recipe,
    config,
  );
  const remaining = Math.max(0, result.practical - Number(home || 0));
  return { ...result, inventory: result.practical, remaining };
}
export { defaultQuantityConfig };
