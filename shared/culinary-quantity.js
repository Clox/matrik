// Culinary policies work in grams, millilitres or the unit family's count.
// A reference changes presentation only when its scope and market are known.
export function culinaryFor(line, recipe, profile, config, family) {
  const rules = config.culinary;
  if (!rules || rules.legacyProfiles?.includes(profile.id) || profile.id === "precision" || profile.step === 0) return null;
  const id = String(line.ingredientId || "");
  const item = rules.ingredients?.[id];
  const explicit = config.overrides?.[`${recipe.id}:${id}`];
  const matches = !explicit && item && (config.ingredients?.[id] === profile.id ||
    ((item.reference?.baseUnit === "g" || item.sensitiveInDessert) && family === "mass" && profile.id === "weight"));
  if (matches && item.reference?.unit === "paket" && family !== "mass") return null;
  let policy = matches ? item.policy : rules.profilePolicies?.[profile.id];
  if (!policy) return null;
  const name = String(recipe.name || "").toLowerCase();
  const text = String(recipe.recipe || "").toLowerCase();
  const usage = line.quantityUsage || recipe.quantityUsage ||
    (String(recipe.id || "").startsWith("D") || recipe.type === "Dessert" ? "dessert" :
      /kaka|muffins|bröd|bakverk|smet/.test(name) ? "baking" :
        /stek|fräs|wok|fritera/.test(name + " " + text) ? "frying" : "normal");
  const override = rules.usageOverrides?.[`${recipe.id}:${id}`];
  policy = override || rules.usagePolicies?.[policy]?.[usage] || policy;
  let reference = matches ? item.reference : null;
  if (reference && (family !== "mass" || reference.baseUnit !== "g" ||
      (reference.market && reference.market !== rules.market) ||
      (reference.scope === "basmati" && !/basmati|jasmin/i.test(line.purchaseNote || ""))))
    reference = null;
  if (reference?.packageId) {
    const pkg = rules.packages.find(p => p.id === reference.packageId);
    if (!pkg || pkg.market !== rules.market || pkg.ingredientId !== id) reference = null;
    else reference = { ...reference, baseAmount: packageGrams(pkg, reference.basis) };
  }
  // A rice volume reference may be supplied by an approved ingredient conversion.
  // The documented factor is grams per decilitre for this ingredient.
  if (!reference && policy === "riceVolume" && family === "mass") {
    const conversion = (config.conversions || []).find(c => String(c.ingredientId) === id &&
      c.approved && c.source && c.from === "dl" && c.to === "g" && Number(c.factor) > 0);
    if (conversion) reference = { unit: "dl", baseUnit: "g", baseAmount: conversion.factor,
      source: conversion.source, kind: conversion.kind };
  }
  if (family === "mass" && !reference && ["dry", "spice", "liquid", "fryingFat", "riceVolume"].includes(policy))
    policy = "weightNormal";
  if (family === "mass" && !reference && ["dryPrecise", "spicePrecise", "fatPrecise"].includes(policy))
    policy = "weightPrecise";
  if (policy === "riceVolume" && family === "mass" && !reference) policy = "weightNormal";
  if (policy === "riceVolume" && family === "volume") policy = "dry";
  if (policy === "package" && !reference) policy = "weightNormal";
  if (!rules.policies?.[policy]) return null;
  return { policy, usage, level: policy.endsWith("Precise") ? "high" : ["weightLoose", "fryingFat"].includes(policy) ? "permissive" : "normal",
    bands: rules.policies[policy], naturalUnit: matches ? item.naturalUnit || null : null, reference: reference || null };
}

export function culinaryRound(base, culinary) {
  if (!(base > 0) || !culinary?.bands?.length) return { amount: base, rule: "exact" };
  const reference = culinary.reference;
  // Package policies use package counts. Rice retains its mass internally.
  const packageReference = reference?.unit === "paket";
  const factor = packageReference ? reference.baseAmount : reference?.unit === "dl" ? reference.baseAmount / 100 : 1;
  const value = base / factor;
  const band = culinary.bands.find(b => b.below == null || value < b.below);
  if (!band) return { amount: base, rule: "exact" };
  if (["weightNormal", "weightPrecise"].includes(culinary.policy) &&
      value >= 20 && value < 1000 && Math.abs(value / 5 - Math.round(value / 5)) < 1e-9)
    return { amount: base, rule: "exact", relative: 0, absolute: 0 };
  if (culinary.policy === "weightLoose" && value >= 1000 &&
      Math.abs(value / 50 - Math.round(value / 50)) < 1e-9)
    return { amount: base, rule: "exact", relative: 0, absolute: 0 };
  for (const step of band.steps) {
    const candidate = Math.round(value / step + 1e-10) * step;
    const diff = Math.abs(candidate - value);
    if (candidate > 0 && diff <= band.absolute + 1e-9 &&
        diff <= value * band.relative + 1e-9)
      return { amount: candidate * factor, rule: candidate === value ? "exact" : "rounded",
        step, relative: diff / value, absolute: diff * factor };
  }
  return { amount: base, rule: "exact", relative: 0, absolute: 0 };
}

// Commercial sizes belong to products and markets. A reference is never an
// assertion about the contents of an unidentified package.
export function commercialPackage(config, ingredientId, preference = {}) {
  const rules = config?.culinary;
  if (!rules) return null;
  const market = preference.market || rules.market;
  const candidates = (rules.packages || []).filter(p =>
    p.ingredientId === String(ingredientId) && p.market === market);
  if (preference.packageId || preference.productId)
    return candidates.find(p => preference.packageId ? p.id === preference.packageId :
      p.productId === preference.productId) || null;
  return candidates.find(p => p.kind === "reference") || null;
}
export function packageGrams(pkg, basis = "net") {
  return basis === "drained" ? (pkg?.drainedG || null) : (pkg?.netG || null);
}
