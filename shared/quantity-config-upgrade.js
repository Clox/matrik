import v2 from "../data/quantity-v2-profiles.json" with { type: "json" };
import previousDefaults from "../data/quantity-v1-defaults.json" with { type: "json" };
import previousCulinaryPolicies from "../data/quantity-v3-culinary-policies.json" with { type: "json" };

// Keep saved administrator changes while adopting defaults for untouched fields.
export function upgradeQuantityConfig(saved, defaults) {
  const result = upgradeLegacyQuantityConfig(saved, defaults);
  if (!result || result.version !== 4 || ![1, 2].includes(result.qualityStandardRevision)) return result;
  const upgraded = structuredClone(result);
  const salt = upgraded.practicalModel?.roles?.salt;
  // Adopt the new directional allowance only for the untouched V5 default.
  if (salt && salt.relative === 0.05 && salt.absolute?.volume === 0.25 &&
      salt.overRelative === 0.03 && !salt.overAbsolute) {
    salt.absolute.volume = defaults.practicalModel.roles.salt.absolute.volume;
    salt.overAbsolute = structuredClone(defaults.practicalModel.roles.salt.overAbsolute);
    salt.candidateStep = structuredClone(defaults.practicalModel.roles.salt.candidateStep);
    salt.candidateStepAbove = structuredClone(defaults.practicalModel.roles.salt.candidateStepAbove);
  }
  if (result.qualityStandardRevision === 2 && salt?.overRelative === 0.03 &&
      salt.overAbsolute?.volume === 0.25 && salt.relative === 0.05) {
    salt.overRelative = defaults.practicalModel.roles.salt.overRelative;
    salt.overAbsolute.volume = defaults.practicalModel.roles.salt.overAbsolute.volume;
  }
  for (const pkg of defaults.culinary?.packages || []) {
    const savedPackage = upgraded.culinary?.packages?.find(p => p.id === pkg.id);
    if (pkg.kind === "product" && !savedPackage) upgraded.culinary?.packages?.push(structuredClone(pkg));
    else if (savedPackage && savedPackage.source === pkg.source && savedPackage.netG === pkg.netG) {
      for (const field of ["componentsG", "pricedBasis"])
        if (savedPackage[field] == null && pkg[field] != null) savedPackage[field] = structuredClone(pkg[field]);
    }
  }
  upgraded.qualityStandardRevision = defaults.qualityStandardRevision;
  return upgraded;
}
function upgradeLegacyQuantityConfig(saved, defaults) {
  if (saved?.version === 4 && saved.qualityStandardRevision && !saved.practicalModel) {
    return { ...structuredClone(saved), practicalModel: structuredClone(defaults.practicalModel) };
  }
  if (saved?.version === 4 && !saved.qualityStandardRevision) {
    const result = structuredClone(saved);
    result.qualityStandardRevision = defaults.qualityStandardRevision;
    result.practicalModel = structuredClone(defaults.practicalModel);
    const conversion = defaults.conversions.find(c => c.ingredientId === "14" && c.from === "g");
    if (conversion && !result.conversions.some(c => c.ingredientId === "14" && c.from === "g"))
      result.conversions.push(structuredClone(conversion));
    return result;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const upgradeCulinary = old => {
    const result = structuredClone(old);
    result.version = 4;
    result.practicalModel = structuredClone(defaults.practicalModel);
    result.qualityStandardRevision = defaults.qualityStandardRevision;
    const rules = result.culinary;
    if (!rules) return result;
    // Adopt new defaults only for policies that the administrator left unchanged.
    for (const [id, policy] of Object.entries(defaults.culinary.policies))
      if (same(rules.policies?.[id], previousCulinaryPolicies[id]))
        rules.policies[id] = structuredClone(policy);
    for (const [id, policy] of Object.entries(defaults.culinary.profilePolicies))
      if (!(id in rules.profilePolicies)) rules.profilePolicies[id] = policy;
    if (rules.usagePolicies?.egg?.dessert === "egg")
      rules.usagePolicies.egg.dessert = defaults.culinary.usagePolicies.egg.dessert;
    if (rules.ingredients?.["14"]?.policy === "spice" &&
        rules.ingredients["14"].naturalUnit === "msk")
      rules.ingredients["14"] = { ...rules.ingredients["14"], policy: "weightPrecise", naturalUnit: "g" };
    if (rules.ingredients?.["111"]?.naturalUnit === "paket")
      rules.ingredients["111"].naturalUnit = "g";
    if (!rules.unresolvedLegacy) rules.unresolvedLegacy = structuredClone(defaults.culinary.unresolvedLegacy);
    for (const [id, ref] of Object.entries(defaults.culinary.legacyReferences || {})) {
      const old = rules.legacyReferences?.[id];
      if (!old || (id === "M007:14" && old.fromUnit === "påse" && old.amount === 50 && old.unit === "ml"))
        rules.legacyReferences = { ...rules.legacyReferences, [id]: structuredClone(ref) };
    }
    for (const pkg of defaults.culinary.packages)
      if (!rules.packages.some(p => p.id === pkg.id)) rules.packages.push(structuredClone(pkg));
    if (rules.presentationVersion == null) rules.presentationVersion = 4;
    return result;
  };
  if (saved?.version === 3) return upgradeCulinary(saved);
  if (!saved || ![1, 2].includes(saved.version)) return saved;
  const applyCulinary = result => {
    result.version = 3;
    result.culinary = structuredClone(defaults.culinary);
    result.culinary.legacyProfiles = Object.keys(result.profiles || {}).filter(id =>
      v2.profiles[id] && (JSON.stringify(result.profiles[id]) !== JSON.stringify(v2.profiles[id]) ||
        JSON.stringify(result.roundingBands?.[id]) !== JSON.stringify(v2.roundingBands?.[id])));
    return upgradeCulinary(result);
  };
  if (saved.version === 2) {
    const result = applyCulinary(structuredClone(saved));
    for (const id of ["17", "18", "30", "92", "105"])
      if (result.ingredients?.[id] === "exact") result.ingredients[id] = defaults.ingredients[id];
    const previousHashes = {"full": {"sv": "ff701860", "es": "5ed9c9eb"}, "short": {"sv": "a1363e8a", "es": "cf951f8"}};
    for (const [version, hash] of Object.entries(previousHashes))
      if (JSON.stringify(result.annotations?.M007?.[version]?.hash) === JSON.stringify(hash))
        result.annotations.M007[version] = structuredClone(defaults.annotations.M007[version]);
    return result;
  }
  const result = structuredClone(defaults);
  for (const [id, profile] of Object.entries(saved.profiles || {})) {
    if (!previousDefaults.profiles[id]) result.profiles[id] = structuredClone(profile);
    else for (const [key, value] of Object.entries(profile))
      if (!same(value, previousDefaults.profiles[id][key]))
        result.profiles[id][key] = structuredClone(value);
  }
  for (const id of new Set([...Object.keys(previousDefaults.ingredients), ...Object.keys(saved.ingredients || {})])) {
    if (!same(saved.ingredients?.[id], previousDefaults.ingredients[id])) {
      if (saved.ingredients?.[id] == null) delete result.ingredients[id];
      else result.ingredients[id] = saved.ingredients[id];
    }
  }
  result.overrides = structuredClone(saved.overrides || {});
  result.instructions = structuredClone(saved.instructions || {});
  for (const id of Object.keys(result.annotations || {})) {
    if (!same(saved.instructions?.[id], previousDefaults.instructions?.[id]))
      delete result.annotations[id];
  }
  if (saved.annotations) result.annotations = { ...result.annotations, ...structuredClone(saved.annotations) };
  const customConversions = saved.conversions || [];
  result.conversions = [...result.conversions.filter(c => !customConversions.some(x =>
    x.ingredientId === c.ingredientId && x.from === c.from)), ...structuredClone(customConversions)];
  return upgradeCulinary(applyCulinary(result));
}
