// Culinary policies work in grams, millilitres or the unit family's count.
// A reference changes presentation only when its scope and market are known.
export function culinaryFor(line, recipe, profile, config, family) {
  const rules = config.culinary;
  if (!rules || rules.legacyProfiles?.includes(profile.id)) return null;
  const id = String(line.ingredientId || "");
  const item = rules.ingredients?.[id];
  if ((profile.id === "precision" || profile.step === 0) &&
      !(family === "volume" && item?.policy === "spicePrecise")) return null;
  const explicit = config.overrides?.[`${recipe.id}:${id}`];
  const matches = !explicit && item && (config.ingredients?.[id] === profile.id ||
    ((item.reference?.baseUnit === "g" || item.sensitiveInDessert) && family === "mass" && profile.id === "weight"));
  if (matches && item.reference?.unit === "paket" && family !== "mass") return null;
  let policy = (matches && item.policy) || rules.profilePolicies?.[profile.id];
  if (!policy) return null;
  const name = String(recipe.name || "").toLowerCase();
  const text = String(recipe.recipe || "").toLowerCase();
  const usage = line.quantityUsage || recipe.quantityUsage ||
    (String(recipe.id || "").startsWith("D") || recipe.type === "Dessert" ? "dessert" :
      /kaka|muffins|bakverk|smet|pannkak|våffl|paj|pizza/.test(name) ||
        /\b(?:knåda|jäsa|baka ut)\b/.test(text) ? "baking" :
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
  if (family === "mass" && id === "14" && !explicit && policy === "spice") policy = "weightPrecise";
  if (family === "volume" && id === "14" && !explicit && policy === "weightPrecise") policy = "spice";
  if (policy === "riceVolume" && family === "mass" && !reference) policy = "weightNormal";
  if (policy === "riceVolume" && family === "volume") policy = "dry";
  if (policy === "package" && !reference) policy = "weightNormal";
  if (!rules.policies?.[policy]) return null;
  return { policy, usage, version: rules.presentationVersion || 3,
    level: policy.endsWith("Precise") ? "high" : ["weightLoose", "fryingFat"].includes(policy) ? "permissive" : "normal",
    bands: rules.policies[policy], weightBands: rules.policies.weightNormal,
    naturalUnit: matches ? item.naturalUnit || null : null, reference: reference || null };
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
  if (culinary.version >= 4) {
    // Keep familiar measures intact before considering a coarser step.
    // Packaging describes presentation, so round the actual weight normally.
    if (culinary.policy === "package") {
      return roundByBand(base, culinary.weightBands, 1, "weightNormal");
    }
    return roundByBand(base, culinary.bands, factor, culinary.policy);
  }
  if (["weightLoose", "weightNormal", "weightPrecise"].includes(culinary.policy) &&
      value >= 20 && value < 1000 && Math.abs(value / 5 - Math.round(value / 5)) < 1e-9)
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

const nearInteger = n => Math.abs(n - Math.round(n)) < 1e-8;
function natural(value, policy) {
  if (["weightLoose", "weightNormal", "weightPrecise"].includes(policy))
    return value < 20 ? nearInteger(value) : nearInteger(value / 5);
  if (["egg", "eggPrecise"].includes(policy)) return nearInteger(value);
  if (["countHalf", "countProduce", "countWhole", "leaf"].includes(policy))
    return nearInteger(value * 2) && (policy !== "countWhole" || nearInteger(value));
  if (policy === "riceVolume") return nearInteger(value * 4);
  if (policy === "spicePrecise" && value < 5 && nearInteger(value / 0.625)) return true;
  if (value >= 500) return nearInteger(value / 50);
  if (value >= 100) return nearInteger(value / 25) || nearInteger(value / 10);
  if (value >= 50) return nearInteger(value / 25);
  if (value >= 15) return nearInteger(value / 3.75) && !nearInteger(value / 5) ||
    nearInteger(value / 7.5) || nearInteger(value / 15);
  return nearInteger(value / 2.5) || nearInteger(value);
}
function roundByBand(base, bands, factor, policy) {
  const value = base / factor;
  const band = bands?.find(b => b.below == null || value < b.below);
  const exact = { amount: base, rule: "exact", relative: 0, absolute: 0 };
  if (!band || natural(value, policy)) return exact;
  for (const step of band.steps) {
    const candidate = Math.round(value / step + 1e-10) * step;
    const diff = Math.abs(candidate - value);
    if (candidate > 0 && diff <= band.absolute + 1e-9 &&
        diff <= value * band.relative + 1e-9)
      return { amount: candidate * factor, rule: diff < 1e-9 ? "exact" : "rounded",
        step, relative: diff / value, absolute: diff * factor };
  }
  return exact;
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
  // A recipe reference does not identify the package a household buys.
  return null;
}
export function packageGrams(pkg, basis = "net") {
  return basis === "drained" ? (pkg?.drainedG || null) : (pkg?.netG || null);
}
