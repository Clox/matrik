import previousDefaults from "../data/quantity-v1-defaults.json" with { type: "json" };

// Keep saved administrator changes while adopting defaults for untouched fields.
export function upgradeQuantityConfig(saved, defaults) {
  if (!saved || saved.version !== 1) return saved;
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
  return result;
}
