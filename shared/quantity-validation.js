import { quantityRoles } from "./practical-quantity.js";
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
    c.version !== 4 ||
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
  const model = c.practicalModel;
  if (!object(model) || model.version !== 5 || !object(model.roles) ||
      !object(model.grids) || !object(model.ingredientRoles) || !object(model.roleOverrides) ||
      !object(model.ratioGroups) || ![model.errorWeight, model.countErrorWeight,
        model.exactCost, model.ratioWeight].every(finite)) {
    errors.push("Ogiltig rangordningsmodell.");
  } else {
    for (const role of quantityRoles) {
      const r = model.roles[role];
      if (!object(r) || !finite(r.relative) || r.relative > 1 || !object(r.absolute) ||
          !["mass","volume","count"].every(f => finite(r.absolute[f])) ||
          ["overRelative","underRelative","tinyRelative"].some(k => r[k] != null && (!finite(r[k]) || r[k] > 1)) ||
          (r.tinyBelow != null && !finite(r.tinyBelow)) ||
          (r.candidateStepAbove != null && (!object(r.candidateStepAbove) || Object.entries(r.candidateStepAbove).some(
            ([family, step]) => !["mass","volume","count"].includes(family) || !finite(step)))) ||
          (r.candidateStep != null && (!object(r.candidateStep) || Object.entries(r.candidateStep).some(
            ([family, step]) => !["mass","volume","count"].includes(family) || !finite(step) || step <= 0))) ||
          ["overAbsolute","underAbsolute"].some(k => r[k] != null && (!object(r[k]) ||
            !["mass","volume","count"].every(f => finite(r[k][f])))))
        errors.push(`Ogiltig roll: ${role}`);
    }
    for (const family of ["mass","volume","count"])
      if (!Array.isArray(model.grids[family]) || !model.grids[family].length ||
          model.grids[family].some(g => !Array.isArray(g) || ![2,3].includes(g.length) ||
            !finite(g[0]) || g[0] <= 0 || !finite(g[1]) || (g.length === 3 && (!finite(g[2]) || g[2] <= 0))))
        errors.push(`Ogiltiga köksmått: ${family}`);
    for (const [id, role] of Object.entries(model.ingredientRoles))
      if (!/^\d+$/.test(id) || !quantityRoles.includes(role)) errors.push(`Ogiltig ingrediensroll: ${id}`);
    for (const [id, r] of Object.entries(model.roleOverrides))
      if (!/^[MD]\d+:\d+$/.test(id) || !object(r) || !quantityRoles.includes(r.role) ||
          !String(r.reason || "").trim()) errors.push(`Ogiltigt rollundantag: ${id}`);
    for (const [id, groups] of Object.entries(model.ratioGroups))
      if (!/^[MD]\d+$/.test(id) || !Array.isArray(groups) || groups.some(g =>
          !object(g) || !Array.isArray(g.ids) || g.ids.length !== 2 ||
          g.ids[0] === g.ids[1] || !g.ids.every(x => /^\d+$/.test(String(x))) ||
          !finite(g.tolerance) || g.tolerance > 1 || !String(g.label || "").trim()))
        errors.push(`Ogiltigt proportionssamband: ${id}`);
  }
  const culinary = c.culinary;
  if (!object(culinary) || !object(culinary.policies) || !object(culinary.ingredients) ||
      !object(culinary.profilePolicies) || !object(culinary.usagePolicies) ||
      !object(culinary.usageOverrides) || !Array.isArray(culinary.packages) ||
      typeof culinary.market !== "string") errors.push("Ogiltiga köksregler.");
  else {
    for (const [id, bands] of Object.entries(culinary.policies)) {
      let last = 0;
      if (!Array.isArray(bands) || !bands.length || bands.some((b, i) => {
        if (!object(b) || !Array.isArray(b.steps) || !b.steps.length ||
            !b.steps.every(n => finite(n) && n > 0) || !finite(b.relative) || b.relative > 1 ||
            !finite(b.absolute) || (b.below == null ? i !== bands.length - 1 : !finite(b.below) || b.below <= last)) return true;
        if (b.below != null) last = b.below;
        return false;
      }) || bands.at(-1)?.below != null) errors.push(`Ogiltig köksregel: ${id}`);
    }
    const hasPolicy = p => typeof p === "string" && Array.isArray(culinary.policies[p]);
    for (const [id, item] of Object.entries(culinary.ingredients))
      if (!/^\d+$/.test(id) || !object(item) || (item.policy != null && !hasPolicy(item.policy)))
        errors.push(`Ogiltig köksprofil: ${id}`);
    for (const p of [...Object.values(culinary.profilePolicies), ...Object.values(culinary.usageOverrides),
      ...Object.values(culinary.usagePolicies).flatMap(x => Object.values(x || {}))])
      if (!hasPolicy(p)) errors.push("Okänd köksregel.");
    const packageIds = new Set();
    for (const p of culinary.packages) {
      if (!object(p) || !p.id || packageIds.has(p.id) || !/^\d+$/.test(p.ingredientId) ||
          !p.market || !["reference", "product"].includes(p.kind) || !finite(p.netG) || p.netG <= 0 ||
          (p.drainedG != null && (!finite(p.drainedG) || p.drainedG <= 0 || p.drainedG > p.netG)) || !p.source)
        errors.push("Ogiltig förpackningsuppgift.");
      packageIds.add(p?.id);
    }
    for (const item of Object.values(culinary.ingredients))
      if (item.reference?.packageId && !packageIds.has(item.reference.packageId)) errors.push("Förpackningsreferens saknas.");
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
