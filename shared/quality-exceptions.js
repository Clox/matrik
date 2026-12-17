// Portable fingerprints identify the content and rules reviewed. They are
// change detectors, not signatures or authorization credentials.
export const exceptionCodes = new Set(["profile-implicit", "precision", "awkward", "package-unknown",
  "translation", "base-measure", "role-context", "proportion", "scale-step", "instruction-text", "price-missing", "conversion-unapproved", "scaled-awkward"]);
const stable = value => Array.isArray(value) ? value.map(stable) :
  value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort()
    .filter(k => value[k] !== undefined).map(k => [k, stable(value[k])])) : value;
const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj?.[k]]));
export function qualityFingerprint(kind, record, config) {
  const ids = new Set(kind === "recipe" ? (record.ingredients || []).flatMap(l =>
    [l.ingredientId, ...(l.alternatives || []).map(a => a?.ingredientId)]).filter(Boolean).map(String) : [String(record.id)]);
  const select = obj => Object.fromEntries(Object.entries(obj || {}).filter(([id]) => ids.has(id)));
  const lines = (record.ingredients || []).map(l => ({
    ...pick(l, ["ingredientId","name","quantity","unit","scaling","rounding","required","quantityMode","quantityUsage","quantityRole",
      "purchaseMode","packageSize","purchaseUnit","purchaseNote","note","quantityBasis","quantityReference"]),
    quantity: l.quantity === "" || l.quantity == null ? "" : Number(String(l.quantity).replace(",", ".")),
    alternatives: (l.alternatives || []).map(a => typeof a === "object" ? pick(a,
      ["ingredientId","name","quantity","unit","scaling","rounding","preparation","packageSize"]) : a),
  }));
  const content = kind === "recipe"
    ? { ...pick(record, ["id","name","shortName","type","recipe","cardRecipe","translations","quantityUsage"]), servings: Number(record.servings), lines }
    : pick(record, ["id","name","defaultUnit","packageSize","purchaseUnit","purchaseNote","nameEs"]);
  const rules = { version: config?.version, qualityStandardRevision: config?.qualityStandardRevision,
    practicalModel: config?.practicalModel, profiles: config?.profiles, ingredients: select(config?.ingredients),
    culinary: config?.culinary, conversions: (config?.conversions || []).filter(c => ids.has(String(c.ingredientId))),
    overrides: Object.fromEntries(Object.entries(config?.overrides || {}).filter(([k]) => k.startsWith(record.id + ":"))),
    instructions: config?.instructions?.[record.id], annotations: config?.annotations?.[record.id] };
  const bytes = new TextEncoder().encode(JSON.stringify(stable({ kind, content, rules })));
  let hash = 14695981039346656037n;
  for (const byte of bytes) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
  return hash.toString(16).padStart(16, "0");
}
export function parseQualityExceptions(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [{ invalid: true }]; }
  catch { return [{ invalid: true }]; }
}
export function validException(e) {
  return !!e && exceptionCodes.has(e.code) && typeof e.reason === "string" && e.reason.trim().length >= 10 &&
    typeof e.detail === "string" && !!e.detail.trim() &&
    typeof e.fingerprint === "string" && /^[a-f0-9]{16}$/.test(e.fingerprint) &&
    typeof e.reviewedBy === "string" && !!e.reviewedBy && Number.isFinite(Date.parse(e.reviewedAt));
}
export function exceptionDraft(issue, reason, kind, record, config) {
  if (!exceptionCodes.has(issue.code) || issue.severity !== "warning" || reason.trim().length < 10)
    throw new Error("Varningen kräver en motivering på minst tio tecken.");
  return { code: issue.code, ingredientId: issue.ingredientId || "", detail: issue.message, reason: reason.trim(),
    fingerprint: qualityFingerprint(kind, record, config), reviewedBy: "pending", reviewedAt: new Date().toISOString() };
}
export function prepareExceptions(entries, previous, kind, record, config, reviewer) {
  if (!Array.isArray(entries)) throw new Error("Kvalitetsundantag måste vara en lista.");
  const fingerprint = qualityFingerprint(kind, record, config);
  const seen = new Set();
  return entries.map(e => {
    if (!validException(e)) throw new Error("Ogiltigt kvalitetsundantag.");
    const key = e.code + "|" + (e.ingredientId || "") + "|" + e.detail;
    if (seen.has(key)) throw new Error("Dubblerat kvalitetsundantag.");
    seen.add(key);
    if ((previous || []).some(p => JSON.stringify(p) === JSON.stringify(e))) return e;
    if (e.fingerprint !== fingerprint) throw new Error("Undantaget behöver granskas på nytt.");
    return { ...e, reason: e.reason.trim(), reviewedBy: reviewer, reviewedAt: new Date().toISOString() };
  });
}
export function applyException(issue, entries, fingerprint) {
  if (issue.severity !== "warning" || !exceptionCodes.has(issue.code)) return issue;
  const match = (entries || []).find(e => validException(e) && e.code === issue.code && e.detail === issue.message &&
    String(e.ingredientId || "") === String(issue.ingredientId || ""));
  if (!match) return issue;
  return match.fingerprint === fingerprint
    ? { ...issue, severity: "exception", reason: match.reason, reviewedAt: match.reviewedAt, reviewedBy: match.reviewedBy }
    : { ...issue, staleException: true };
}
