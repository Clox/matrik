import { grammaticalUnit } from "./ingredient-label.js";
import culinaryDefaults from "../data/culinary-quantity.json" with { type: "json" };
import practicalModel from "../data/quantity-v5.json" with { type: "json" };
import { roleFor, rankQuantity, proportionGroups, coordinateQuantities } from "./practical-quantity.js";
import { culinaryFor, culinaryRound, packageGrams } from "./culinary-quantity.js";
import ingredientReviews from "../data/quantity-ingredients.json" with { type: "json" };
import annotationDefaults from "../data/quantity-annotations.json" with { type: "json" };
import instructionDefaults from "../data/quantity-instructions.json" with { type: "json" };
// Decimal input is converted to rational numbers before scaling and conversion.
const gcd = (a, b) => (b ? gcd(b, a % b) : a < 0n ? -a : a);
function fraction(n, d = 1n) {
  if (!d) throw new RangeError("Nollnämnare");
  const g = gcd(n, d);
  return [n / g, d / g];
}
function decimal(value) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(
    String(value ?? "")
      .trim()
      .replace(",", "."),
  );
  if (!match || !(match[2] || match[3]) || Math.abs(Number(match[4] || 0)) > 20)
    return null;
  const digits = (match[2] || "0") + (match[3] || "");
  if (digits.length > 40) return null;
  const power = (match[3] || "").length - Number(match[4] || 0);
  const n = BigInt(digits) * (match[1] === "-" ? -1n : 1n);
  return power >= 0
    ? fraction(n, 10n ** BigInt(power))
    : fraction(n * 10n ** BigInt(-power));
}
const mul = (a, b) => fraction(a[0] * b[0], a[1] * b[1]);
const div = (a, b) => fraction(a[0] * b[1], a[1] * b[0]);
const val = (a) => Number(a[0]) / Number(a[1]);
export const cleanQuantity = (n) =>
  Number.isFinite(n) ? Number(n.toPrecision(14)) : 0;
const definitions = {
  g: ["mass", 1],
  kg: ["mass", 1000],
  ml: ["volume", 1],
  cl: ["volume", 10],
  dl: ["volume", 100],
  l: ["volume", 1000],
  krm: ["volume", 1],
  tsk: ["volume", 5],
  msk: ["volume", 15],
  st: ["count", 1],
  styck: ["count", 1],
  stycken: ["count", 1],
  skiva: ["slice", 1],
  skivor: ["slice", 1],
  klyfta: ["clove", 1],
  klyftor: ["clove", 1],
  burk: ["can", 1],
  burkar: ["can", 1],
  påse: ["bag", 1],
  påsar: ["bag", 1],
  paket: ["packet", 1],
  flaska: ["bottle", 1],
  flaskor: ["bottle", 1],
  kartong: ["carton", 1],
  kartonger: ["carton", 1],
  kit: ["kit", 1],
};
export function unitMeasure(unit) {
  const key = String(unit || "")
      .trim()
      .toLowerCase(),
    entry = definitions[key];
  return entry ? { family: entry[0], factor: entry[1] } : null;
}
export function measure(unit) {
  const key = String(unit || "")
    .trim()
    .toLowerCase();
  return unitMeasure(key) || { family: `unit:${key}`, factor: 1 };
}
export function quantityInBase(amount, unit) {
  const a = decimal(amount);
  return a ? val(mul(a, decimal(measure(unit).factor))) : 0;
}
export function convertQuantity(amount, from, to, conversion = null) {
  const a = decimal(amount),
    f = measure(from),
    t = measure(to);
  if (!a) return null;
  if (f.family === t.family)
    return cleanQuantity(
      val(div(mul(a, decimal(f.factor)), decimal(t.factor))),
    );
  if (!conversion?.source || !(Number(conversion.factor) > 0)) return null;
  const fromMeasure = measure(conversion.from),
    toMeasure = measure(conversion.to);
  if (f.family === fromMeasure.family && t.family === toMeasure.family)
    return cleanQuantity(
      (((Number(amount) * f.factor) / fromMeasure.factor) *
        Number(conversion.factor) *
        toMeasure.factor) /
        t.factor,
    );
  if (f.family === toMeasure.family && t.family === fromMeasure.family)
    return cleanQuantity(
      (((Number(amount) * f.factor) /
        toMeasure.factor /
        Number(conversion.factor)) *
        fromMeasure.factor) /
        t.factor,
    );
  return null;
}
// Steps are expressed in the profile's base unit. Tolerance is relative.
export const defaultQuantityConfig = {
  version: 4,
  qualityStandardRevision: 1,
  practicalModel,
  culinary: culinaryDefaults,
  profiles: {
    exact: {
      family: "any",
      baseUnit: "",
      allowedUnits: [],
      preferred: [],
      step: 0,
      direction: "nearest",
      minimum: 0,
      tolerance: 0,
      purchaseStep: 0,
    },
    half: {
      family: "count",
      baseUnit: "st",
      allowedUnits: ["st"],
      preferred: ["st"],
      step: 0.5,
      direction: "nearest",
      minimum: 0.5,
      tolerance: 0.15,
      purchaseStep: 1,
    },
    quarter: {
      family: "count",
      baseUnit: "st",
      allowedUnits: ["st"],
      preferred: ["st"],
      step: 0.25,
      direction: "nearest",
      minimum: 0.25,
      tolerance: 0.12,
      purchaseStep: 1,
    },
    whole: {
      family: "count",
      baseUnit: "st",
      allowedUnits: ["st"],
      preferred: ["st"],
      step: 1,
      direction: "nearest",
      minimum: 1,
      tolerance: 0.3,
      purchaseStep: 1,
    },
    egg: {
      family: "count",
      baseUnit: "st",
      allowedUnits: ["st"],
      preferred: ["st"],
      step: 0.5,
      direction: "nearest",
      minimum: 0.5,
      tolerance: 0.05,
      purchaseStep: 1,
    },
    weight: {
      family: "mass",
      baseUnit: "g",
      allowedUnits: ["g", "kg"],
      preferred: ["g", "kg"],
      step: 5,
      direction: "nearest",
      minimum: 1,
      tolerance: 0.02,
      purchaseStep: 0,
    },
    liquid: {
      family: "volume",
      baseUnit: "ml",
      allowedUnits: ["ml", "cl", "dl", "l", "tsk", "msk", "krm"],
      preferred: ["ml", "dl", "l"],
      step: 5,
      direction: "nearest",
      minimum: 1,
      tolerance: 0.025,
      purchaseStep: 0,
    },
    oil: {
      family: "volume",
      baseUnit: "ml",
      allowedUnits: ["ml", "cl", "dl", "l", "tsk", "msk", "krm"],
      preferred: ["ml", "dl", "l"],
      step: 25,
      direction: "nearest",
      minimum: 1,
      tolerance: 0.02,
      purchaseStep: 0,
    },
    spice: {
      family: "volume",
      baseUnit: "ml",
      allowedUnits: ["ml", "cl", "dl", "l", "tsk", "msk", "krm"],
      preferred: ["krm", "tsk", "msk"],
      step: 1.25,
      direction: "nearest",
      minimum: 0,
      tolerance: 0.1,
      purchaseStep: 0,
    },
    precision: {
      family: "any",
      baseUnit: "",
      allowedUnits: [],
      preferred: [],
      step: 0,
      direction: "nearest",
      minimum: 0,
      tolerance: 0,
      purchaseStep: 0,
    },
    clove: { family: "clove", baseUnit: "klyftor", allowedUnits: ["klyfta", "klyftor"], preferred: ["klyftor"], step: 0.5, direction: "nearest", minimum: 0.25, tolerance: 0.25, purchaseStep: 1 },
    slice_whole: { family: "slice", baseUnit: "skivor", allowedUnits: ["skiva", "skivor"], preferred: ["skivor"], step: 1, direction: "nearest", minimum: 1, tolerance: 0.3, purchaseStep: 1 },
    slice: { family: "slice", baseUnit: "skivor", allowedUnits: ["skiva", "skivor"], preferred: ["skivor"], step: 0.5, direction: "nearest", minimum: 0.5, tolerance: 0.25, purchaseStep: 1 },
  },
  // Upper bounds and steps are expressed in the profile's base unit.
  roundingBands: {
    whole: [{ step: 1, deviation: 0.35 }],
    half: [{ below: 0.75, step: 0.25, deviation: 0.2 }, { step: 0.5, deviation: 0.25 }],
    quarter: [{ below: 1, step: 0.25, deviation: 0.2 }, { step: 0.25, deviation: 0.15 }],
    egg: [{ below: 1.5, step: 0.5, deviation: 0.2 }, { step: 1, deviation: 0.25 }],
    weight: [{ below: 20, step: 1, deviation: 0.08 }, { below: 1000, step: 5, deviation: 0.04 }, { below: 2000, step: 50, deviation: 0.04 }, { step: 100, deviation: 0.04 }],
    liquid: [{ below: 5, step: 0.5, deviation: 0.08 }, { below: 30, step: 2.5, deviation: 0.08 }, { below: 100, step: 5, deviation: 0.06 }, { below: 500, step: 10, deviation: 0.04 }, { step: 50, deviation: 0.04 }],
    oil: [{ below: 5, step: 0.5, deviation: 0.08 }, { below: 15, step: 1.25, deviation: 0.1 }, { below: 100, step: 5, deviation: 0.08 }, { below: 250, step: 25, deviation: 0.08 }, { step: 50, deviation: 0.08 }],
    spice: [{ below: 1, step: 0.25, deviation: 0.1 }, { below: 5, step: 1, deviation: 0.12 }, { below: 15, step: 2.5, deviation: 0.15 }, { below: 60, step: 5, deviation: 0.12 }, { step: 15, deviation: 0.12 }],
  },
  // These profiles preserve the distinct families of cloves and slices.
  ingredients: Object.fromEntries(Object.entries(ingredientReviews).map(([id, review]) => [id, review.profile])),
  ingredientReviews,
  overrides: {},
  conversions: [{
    ingredientId: "14", from: "g", to: "msk", factor: 1 / 8.4,
    kind: "estimated", approved: true, source: "https://www.recepten.se/info/tacokrydda.html",
  }, {
    ingredientId: "47", from: "dl", to: "g", factor: 95,
    kind: "estimated", approved: true,
    source: "https://www.arla.se/artiklar/smor-innehall-anvandning/",
  }],
  instructions: instructionDefaults,
  annotations: annotationDefaults,
};
let activeConfig = defaultQuantityConfig;
export function setQuantityConfig(config) {
  activeConfig = config || defaultQuantityConfig;
}
export function quantityConfig() {
  return activeConfig;
}
export function profileFor(line, recipe = {}, config = activeConfig) {
  const id = String(line.ingredientId || "");
  const override = config.overrides?.[`${recipe.id}:${id}`];
  let name = override || config.ingredientReviews?.[id]?.unitProfiles?.[String(line.unit).toLowerCase()] || config.ingredients?.[id];
  const unit = measure(line.unit);
  const finish = (key, extra = {}) => {
    const profile = { id: key, ...config.profiles[key], ...extra };
    const culinary = culinaryFor(line, recipe, profile, config, unit.family);
    return culinary ? { ...profile, culinary: { ...culinary, modelVersion: config.practicalModel?.version || 4 } } : profile;
  };
  if (name && config.profiles[name] &&
      (config.profiles[name].family === "any" ||
       (config.profiles[name].family === unit.family &&
        (!config.profiles[name].allowedUnits.length || config.profiles[name].allowedUnits.includes(String(line.unit).toLowerCase())))))
    return finish(name);
  if (/hela/i.test(String(line.scaling || "")) &&
      (!line.unit || ["count", "slice", "clove"].includes(unit.family) ||
       (!line.ingredientId && ["can", "bag", "packet", "bottle", "carton", "kit"].includes(unit.family))))
    return finish("whole", { family: unit.family });
  name = unit.family === "mass" ? "weight" : unit.family === "volume" ? "liquid" : "exact";
  return finish(name);
}
function calculateIndependentQuantity(
  line,
  servings,
  baseServings = 4,
  recipe = {},
  config = activeConfig,
) {
  const base = decimal(line.quantity),
    count = decimal(servings),
    reference = decimal(baseServings);
  if (
    !base ||
    base[0] < 0n ||
    !count ||
    count[0] < 0n ||
    !reference ||
    reference[0] <= 0n
  )
    return {
      base: 0,
      exact: 0,
      practical: 0,
      normalized: 0,
      approximate: false,
      profile: "exact",
    };
  const profile = profileFor(line, recipe, config), unit = measure(line.unit);
  const model = config.practicalModel;
  const role = roleFor(line, recipe, profile.culinary?.policy, model);
  const fixed = /fast|person/i.test(String(line.scaling || "")) || role.role === "fixed";
  const exact = val(fixed ? base : div(mul(base, count), reference));
  let practical = exact;
  let decision = null;
  // Preserve deliberate base quantities. Legacy projected estimates may be
  // simplified, since the source describes a package rather than a measured dose.
  const preserve = Number(servings) === Number(baseServings) &&
    !(line.quantityReference?.estimated && unit.family === "volume" && profile.culinary?.policy === "liquid") &&
    profile.culinary?.policy !== "riceVolume";
  if (!fixed && !preserve && exact > 0 && /hela/i.test(String(line.scaling || "")) &&
      (["can","bag","packet","bottle","carton","kit"].includes(unit.family) || !line.unit)) {
    practical = Math.ceil(exact - 1e-10);
  } else if (!fixed && !preserve && exact > 0 && (profile.culinary || ["declared", "override"].includes(role.source)) && model?.version === 5) {
    const riceFactor = profile.culinary?.policy === "riceVolume" && profile.culinary.reference?.unit === "dl"
      ? profile.culinary.reference.baseAmount / 100 : null;
    const factor = riceFactor || 1;
    decision = rankQuantity(exact * unit.factor / factor, riceFactor ? "volume" : unit.family, role.role, model);
    if (riceFactor) {
      decision = { ...decision, amount: decision.amount * factor,
        candidates: decision.candidates.map(c => ({ ...c, value: c.value * factor })) };
    }
    practical = decision.amount / unit.factor;
  } else if (!fixed && exact > 0 && profile.culinary && model?.version !== 5) {
    decision = culinaryRound(exact * unit.factor, profile.culinary);
    practical = decision.amount / unit.factor;
  } else if (!fixed && Number(servings) !== Number(baseServings) && exact > 0 && profile.step > 0) {
    const normalized = exact * unit.factor;
    const bands = config.roundingBands?.[profile.id];
    const band = bands?.find(b => b.below == null || normalized < b.below);
    const step = band?.step || profile.step;
    const deviation = band?.deviation ?? profile.tolerance;
    const candidate = (profile.direction === "up" ? Math.ceil(normalized / step - 1e-10) :
      profile.direction === "down" ? Math.floor(normalized / step + 1e-10) : Math.round(normalized / step)) * step;
    if (candidate > 0 && candidate >= profile.minimum &&
        (profile.alwaysRound === true || Math.abs(candidate - normalized) / normalized <= deviation + 1e-10))
      practical = candidate / unit.factor;
  }
  practical = cleanQuantity(practical);
  return {
    base: val(base),
    exact: cleanQuantity(exact),
    practical,
    normalized: quantityInBase(practical, line.unit),
    approximate: Math.abs(practical - exact) > Math.max(1e-12, exact * 1e-10),
    profile: profile.id,
    precisionLevel: profile.culinary?.level || (profile.id === "precision" ? "high" : null),
    usage: profile.culinary?.usage || null,
    role: fixed ? "fixed" : role.role,
    roleSource: role.source,
    estimated: Boolean(profile.culinary?.reference),
    decision,
    rule: fixed ? "fixed" : practical !== cleanQuantity(exact) ? "rounded" :
      Number(servings) === Number(baseServings) ? "original" : "exact",
  };
}
// Coordinate important ratios from the same unrounded base recipe. Each group
// is evaluated against independent candidates, so repeated scaling never compounds.
export function calculateQuantity(line, servings, baseServings = 4, recipe = {}, config = activeConfig) {
  const result = calculateIndependentQuantity(line, servings, baseServings, recipe, config);
  if (!result.decision?.candidates || !Array.isArray(recipe?.ingredients) || !config.practicalModel) return result;
  const allGroups = proportionGroups(recipe, config.practicalModel);
  const id = String(line.ingredientId || "");
  const ids = new Set([id]), groups = [];
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const group of allGroups) {
      if (groups.includes(group) || !Array.isArray(group.ids) || group.ids.length !== 2 ||
          !group.ids.some(x => ids.has(String(x)))) continue;
      const normalized = { ...group, ids: group.ids.map(String) };
      groups.push(group);
      for (const key of normalized.ids) if (!ids.has(key)) { ids.add(key); expanded = true; }
    }
  }
  if (!groups.length) return result;
  const rows = {};
  for (const key of ids) {
    const matches = recipe.ingredients.filter(l => String(l.ingredientId) === key);
    if (matches.length !== 1) return result;
    const item = key === id ? result : calculateIndependentQuantity(matches[0], servings, baseServings, recipe, config);
    const factor = measure(matches[0].unit).factor;
    rows[key] = { exact: item.exact * factor, practical: item.practical * factor,
      candidates: item.decision?.candidates };
  }
  const normalizedGroups = groups.map(g => ({ ...g, ids: g.ids.map(String) }))
    .filter(g => g.ids.every(k => rows[k]?.exact > 0));
  const joint = coordinateQuantities(rows, normalizedGroups, config.practicalModel);
  if (!joint?.choices[id]) return result;
  const value = joint.choices[id].value, amount = cleanQuantity(value / measure(line.unit).factor);
  return { ...result, practical: amount, normalized: value,
    approximate: Math.abs(amount - result.exact) > Math.max(1e-12, result.exact * 1e-10),
    decision: { ...result.decision, amount: value, rule: "coordinated", proportions: joint.errors },
    rule: Math.abs(amount - result.exact) > 1e-10 ? "rounded" : "exact" };
}
// Allocate a portion from the already rounded total. The remainder is always
// calculated by subtraction, so independently rounded parts cannot exceed it.
export function practicalPart(total, fraction, unit, profile = null) {
  if (!(total > 0) || !(fraction > 0 && fraction <= 1)) return 0;
  if (fraction === 1 || profile?.id === "precision") return cleanQuantity(total * fraction);
  const m = measure(unit), target = total * fraction * m.factor;
  if (profile?.culinary?.version >= 4) {
    const rounded = activeConfig.practicalModel
      ? rankQuantity(target, m.family, profile.culinary.policy?.endsWith("Precise") ? "precise" : "binder", activeConfig.practicalModel).amount
      : culinaryRound(target, profile.culinary).amount;
    return rounded > 0 && rounded < total * m.factor
      ? cleanQuantity(rounded / m.factor) : cleanQuantity(total * fraction);
  }
  const steps = m.family === "mass" ? [100, 50, 25, 10, 5, 1, 0.1] :
    m.family === "volume" ? [100, 50, 25, 15, 10, 5, 2.5, 1.25, 0.5, 0.25] :
    ["count", "slice", "clove"].includes(m.family) ? [1, 0.5, 0.25] : [];
  for (const step of steps) {
    const candidate = Math.round(target / step) * step;
    if (candidate > 0 && candidate < total * m.factor &&
        Math.abs(candidate - target) <= target * 0.1 + 1e-10)
      return cleanQuantity(candidate / m.factor);
  }
  return cleanQuantity(total * fraction);
}
export function purchaseQuantity(amount, unit, profile = null, packageInfo = null) {
  if (!(amount > 0)) return 0;
  const m = measure(unit);
  const grams = packageGrams(packageInfo, packageInfo?.basis || "net");
  if (m.family === "mass" && grams > 0)
    return cleanQuantity(Math.ceil(amount * m.factor / grams - 1e-10) * grams / m.factor);
  const step =
    profile?.purchaseStep ||
    ([
      "count",
      "slice",
      "clove",
      "can",
      "bag",
      "packet",
      "bottle",
      "carton",
      "kit",
    ].includes(m.family)
      ? 1
      : 0);
  return step > 0
    ? cleanQuantity(
        (Math.ceil((amount * m.factor) / step - 1e-10) * step) / m.factor,
      )
    : cleanQuantity(amount);
}
// A rounded cooking decision is not itself an uncertainty in the source.
export function quantityUncertain(line) {
  return line.uncertainty === true || (line.quantityMode === "Ungefärlig" &&
    /cirka|ungefär|efter smak|vid behov/i.test(String(line.note || "") + " " + String(line.purchaseNote || "")));
}
export function formatQuantity(value, language = "sv", digits = 6) {
  if (value !== 0 && Math.abs(value) < 10 ** -digits)
    return new Intl.NumberFormat(language, {
      maximumSignificantDigits: 12,
      useGrouping: false,
    }).format(value);
  return new Intl.NumberFormat(language, {
    maximumFractionDigits: digits,
    useGrouping: false,
  }).format(value);
}
// Presentation never changes the underlying quantity.
export function presentation(amount, unit, profile = null) {
  const m = measure(unit), base = quantityInBase(amount, unit);
  if (m.family === "mass")
    return base >= 1000 && Math.abs(base / 10 - Math.round(base / 10)) < 1e-8 ? { amount: cleanQuantity(base / 1000), unit: "kg" } : { amount: base, unit: "g" };
  if (m.family === "volume") {
    if (profile?.id === "spice" || profile?.id === "oil") {
      if (base >= 1000) return { amount: cleanQuantity(base / 1000), unit: "l" };
      if (base >= 100) return { amount: cleanQuantity(base / 100), unit: "dl" };
      if (base >= 15) return { amount: cleanQuantity(base / 15), unit: "msk" };
      if (base >= 5) return { amount: cleanQuantity(base / 5), unit: "tsk" };
      return { amount: base, unit: "krm" };
    }
    if (base >= 1000) return { amount: cleanQuantity(base / 1000), unit: "l" };
    if (base >= 100) return { amount: cleanQuantity(base / 100), unit: "dl" };
    if (base >= 10 && base % 10 === 0 && !["msk", "tsk", "krm"].includes(unit))
      return { amount: cleanQuantity(base / 10), unit: "cl" };
    return { amount: base, unit: ["msk", "tsk", "krm"].includes(unit) ? "ml" : "ml" };
  }
  return { amount, unit };
}
export function kitchenNumber(value, language) {
  if (value > 0 && value < 1 && Math.abs(value * 16 - Math.round(value * 16)) < 1e-9 &&
      Math.round(value * 16) % 2 === 1) return `${Math.round(value * 16)}/16`;
  const fractions = { 0.125: "⅛", 0.25: "¼", 0.375: "⅜", 0.5: "½", 0.625: "⅝", 0.75: "¾", 0.875: "⅞" };
  const whole = Math.floor(value), fraction = cleanQuantity(value - whole);
  return fractions[fraction]
    ? `${whole || ""}${fractions[fraction]}`
    : formatQuantity(value, language, 3);
}
export function kitchenMeasure(amount, unit, profile, language = "sv") {
  const raw = quantityInBase(amount, unit);
  const nearest = Math.round(raw * 1000) / 1000;
  const base = nearest > 0 && Math.abs(raw - nearest) <= Math.max(1e-12, raw * 1e-12) ? nearest : raw;
  const culinary = profile?.culinary;
  if (culinary?.reference && measure(unit).family === "mass") {
    const ref = culinary.reference;
    const value = base / ref.baseAmount;
    if (ref.unit === "paket" && (culinary.version < 4 || Math.abs(value * 2 - Math.round(value * 2)) < 1e-8))
      return { amount: kitchenNumber(value, language), unit: "paket", estimated: true, referenceWeightG: base };
    if (ref.unit === "dl") {
      const shown = language === "es" ? { amount: kitchenNumber(value * 100, language), unit: "ml" } :
        { amount: kitchenNumber(value, language), unit: "dl" };
      return { ...shown, estimated: true };
    }
  }
  if (measure(unit).family === "volume" && base > 0 && base < 5 &&
      culinary?.modelVersion === 5 && culinary?.policy?.toLowerCase().includes("spice") &&
      Math.abs(base * 4 - Math.round(base * 4)) < 1e-8) {
    // A quarter, half or three quarters of a teaspoon is easier to measure
    // than the equivalent fractional kryddmått. Keep whole kryddmått as written.
    if (Math.abs(base - Math.round(base)) > 1e-8 &&
        Math.abs(base / 1.25 - Math.round(base / 1.25)) < 1e-8)
      return { amount: kitchenNumber(base / 5, language), unit: "tsk" };
    return { amount: kitchenNumber(base, language), unit: "krm" };
  }
  if ((profile?.id === "precision" || culinary?.level === "high") && measure(unit).family === "volume" && base > 0) {
    if (base >= 1000 && Math.abs(base / 1000 - Math.round(base / 1000)) < 1e-8)
      return { amount: kitchenNumber(base / 1000, language), unit: "l" };
    if (culinary?.version >= 4 && base >= 100 && language !== "es" &&
        Math.abs(base / 10 - Math.round(base / 10)) < 1e-8)
      return { amount: kitchenNumber(base / 100, language), unit: "dl" };
    const candidates = base >= 100 ? ["dl", "msk", "tsk", "krm"] : ["msk", "tsk", "krm"];
    if (culinary?.version >= 4 && culinary.naturalUnit === "tsk" && base < 15)
      candidates.unshift("tsk");
    for (const candidate of candidates) {
      const n = base / measure(candidate).factor;
      if (culinary?.version >= 4 && ((candidate === "tsk" && n > 3) || candidate === "krm" && n > 5)) continue;
      if (Math.abs(n * 8 - Math.round(n * 8)) < 1e-8)
        return { amount: kitchenNumber(n, language), unit: candidate };
    }
    if (base < 5 && Math.abs(base / 5 * 16 - Math.round(base / 5 * 16)) < 1e-8)
      return { amount: kitchenNumber(base / 5, language), unit: "tsk" };
    return { amount: formatQuantity(base, language, 4), unit: "ml" };
  }
  if ((culinary || !profile) && measure(unit).family === "volume") {
    if (language === "es" && base >= 100)
      return { amount: kitchenNumber(base, language), unit: "ml" };
    const choices = base >= 1000 ? ["l", "dl"] : base >= 50 ? ["dl", "msk", "tsk"] :
      base >= 15 ? ["msk", "tsk", "krm"] : ["tsk", "krm"];
    const natural = culinary?.naturalUnit;
    const useful = { krm: [0, 5], tsk: [0, 15], msk: [15, 50], dl: [25, 1000], l: [1000, Infinity] };
    if (useful[natural] && base >= useful[natural][0] && base < useful[natural][1])
      choices.unshift(natural);
    for (const candidate of choices) {
      const n = base / measure(candidate).factor;
      if (base >= 15 && (candidate === "krm" || (candidate === "tsk" && n > 3))) continue;
      if (Math.abs(n * 4 - Math.round(n * 4)) < 1e-8)
        return { amount: kitchenNumber(n, language), unit: candidate };
    }
    if (culinary?.version < 4 && base >= 15 && base < 100) {
      const spoons = Math.floor(base / 15), rest = cleanQuantity(base - spoons * 15);
      if (rest > 0 && Math.abs(rest / 5 * 4 - Math.round(rest / 5 * 4)) < 1e-8) {
        const first = language === "es" ? "cda." : "msk";
        return { amount: `${spoons} ${first} + ${kitchenNumber(rest / 5, language)}`, unit: "tsk" };
      }
    }
    const candidate = culinary?.modelVersion === 5 && base >= 50 && Math.abs(base - Math.round(base)) < 1e-8 ? "ml" :
      base >= 50 ? "dl" : base >= 15 ? "ml" : "tsk";
    return { amount: culinary?.modelVersion === 5 ? kitchenNumber(base / measure(candidate).factor, language) :
      formatQuantity(base / measure(candidate).factor, language, 3), unit: candidate };
  }
  if (!culinary && ["spice", "oil"].includes(profile?.id) &&
      measure(unit).family === "volume" && base >= 15 && base < 100 &&
      Math.abs(base / 15 * 4 - Math.round(base / 15 * 4)) > 1e-8)
    return { amount: formatQuantity(base, language), unit: "ml" };
  if (measure(unit).family === "volume" && base > 0 && base < 15 &&
      (["spice", "oil"].includes(profile?.id) || ["msk", "tsk", "krm"].includes(unit))) {
    const chosen = base >= 1.25 && Math.abs(base / 1.25 - Math.round(base / 1.25)) < 1e-8 ? "tsk" : "krm";
    return { amount: kitchenNumber(base / measure(chosen).factor, language), unit: chosen };
  }
  if (culinary?.version < 4 && (["spice", "oil"].includes(profile?.id) || ["msk", "tsk", "krm"].includes(unit)) && measure(unit).family === "volume" && base >= 15 && base < 100) {
    if (Math.abs(base / 15 * 4 - Math.round(base / 15 * 4)) < 1e-8)
      return { amount: kitchenNumber(base / 15, language), unit: "msk" };
    const tablespoons = Math.floor((base + 1e-8) / 15), rest = cleanQuantity(Math.max(0, base - tablespoons * 15));
    if (rest === 0) return { amount: formatQuantity(tablespoons, language), unit: "msk" };
    if (rest >= 5 - 1e-8 && Math.abs(rest / 5 * 4 - Math.round(rest / 5 * 4)) < 1e-8) {
      const first = language === "es" ? "cda." : "msk";
      return { amount: `${formatQuantity(tablespoons, language)} ${first} + ${formatQuantity(rest / 5, language)}`, unit: "tsk" };
    }
  }
  const shown = presentation(amount, unit, profile);
  if (language === "es" && ["dl", "cl"].includes(shown.unit))
    return { amount: kitchenNumber(base, language), unit: "ml" };
  return { amount: ["g", "kg"].includes(shown.unit) ? formatQuantity(shown.amount, language) : kitchenNumber(shown.amount, language), unit: shown.unit };
}
export function formatKitchenQuantity(amount, unit, profile = null, language = "sv") {
  let shown = kitchenMeasure(amount, unit, profile, language);
  if (language === "es" && ["dl", "cl"].includes(shown.unit)) {
    shown = { amount: formatQuantity(quantityInBase(amount, unit), language), unit: "ml" };
  }
  const unitLabel = grammaticalUnit(shown.unit, amount > 1 ? 2 : 1);
  const spanishCount = {
    klyfta: ["diente", "dientes"], klyftor: ["diente", "dientes"],
    skiva: ["rebanada", "rebanadas"], skivor: ["rebanada", "rebanadas"],
    burk: ["lata", "latas"], burkar: ["lata", "latas"],
    "påse": ["bolsa", "bolsas"], "påsar": ["bolsa", "bolsas"],
    flaska: ["botella", "botellas"], flaskor: ["botella", "botellas"],
    kartong: ["cartón", "cartones"], kartonger: ["cartón", "cartones"]
  };
  const labels = language === "es"
    ? { msk: "cda.", tsk: "cdta.", krm: "ml", st: "ud.", klyftor: "dientes", klyfta: "diente", skivor: "rebanadas", skiva: "rebanada", burk: "lata", burkar: "latas", påse: "bolsa", påsar: "bolsas", kit: "kit", paket: "paquete" }
    : {};
  const label = language === "es" && shown.unit === "paket"
    ? (quantityInBase(amount, unit) / (profile?.culinary?.reference?.baseAmount || 1) > 1 ? "paquetes" : "paquete")
    : language === "es" && spanishCount[shown.unit]
      ? spanishCount[shown.unit][Number(amount) > 1 ? 1 : 0]
      : language === "es" ? labels[shown.unit] || shown.unit : unitLabel;
  const weight = shown.referenceWeightG != null ? ` (${formatQuantity(shown.referenceWeightG, language)} g)` : "";
  return `${shown.amount} ${label}${weight}`.trim();
}
