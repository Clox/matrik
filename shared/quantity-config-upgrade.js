import v2 from "../data/quantity-v2-profiles.json" with { type: "json" };
import previousDefaults from "../data/quantity-v1-defaults.json" with { type: "json" };

// Keep saved administrator changes while adopting defaults for untouched fields.
export function upgradeQuantityConfig(saved, defaults) {
  if (!saved || ![1, 2].includes(saved.version)) return saved;
  const applyCulinary = result => {
    result.version = 3;
    result.culinary = structuredClone(defaults.culinary);
    result.culinary.legacyProfiles = Object.keys(result.profiles || {}).filter(id =>
      v2.profiles[id] && (JSON.stringify(result.profiles[id]) !== JSON.stringify(v2.profiles[id]) ||
        JSON.stringify(result.roundingBands?.[id]) !== JSON.stringify(v2.roundingBands?.[id])));
    return result;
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
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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
  return applyCulinary(result);
}
