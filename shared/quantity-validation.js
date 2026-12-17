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
    c.version !== 1 ||
    !object(c.profiles) ||
    !object(c.ingredients) ||
    !object(c.overrides) ||
    !Array.isArray(c.conversions) ||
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
  for (const [id, p] of Object.entries({ ...c.ingredients, ...c.overrides }))
    if (!/^(\d+|[MD]\d+:\d+)$/.test(id) || !c.profiles[p])
      errors.push(`Ogiltig tilldelning: ${id}`);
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
