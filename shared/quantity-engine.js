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
  version: 1,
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
      direction: "up",
      alwaysRound: true,
      minimum: 1,
      tolerance: 1,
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
  },
  ingredients: Object.fromEntries([
    ...[3, 13, 19, 22, 34, 64, 71, 81, 117, 130, 165, 168].map((id) => [
      id,
      "half",
    ]),
    ...[12, 36, 67, 85, 180].map((id) => [id, "quarter"]),
    ...[10, 55, 56, 74, 129].map((id) => [id, "whole"]),
    [40, "egg"],
    [118, "precision"],
    [186, "precision"],
    [182, "precision"],
    ...[8, 9, 14, 37, 44, 65, 75, 87, 90, 91, 93, 101, 131].map((id) => [
      id,
      "spice",
    ]),
    [120, "oil"],
    [140, "oil"],
  ]),
  overrides: {},
  conversions: [],
  instructions: instructionDefaults,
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
  let name = override || config.ingredients?.[id];
  const unit = measure(line.unit);
  if (
    name &&
    config.profiles[name] &&
    (config.profiles[name].family === "any" ||
      (config.profiles[name].family === unit.family &&
        (!config.profiles[name].allowedUnits.length ||
          config.profiles[name].allowedUnits.includes(
            String(line.unit).toLowerCase(),
          ))))
  ) {
    if (
      name === "egg" &&
      (recipe.type === "Dessert" ||
        recipe.category === "Dessert" ||
        String(recipe.id || "").startsWith("D"))
    )
      name = "precision";
    return { id: name, ...config.profiles[name] };
  }
  if (
    !name &&
    /hela/i.test(String(line.scaling || "")) &&
    (!line.unit ||
      ["count", "slice", "clove"].includes(unit.family) ||
      (!line.ingredientId &&
        ["can", "bag", "packet", "bottle", "carton", "kit"].includes(
          unit.family,
        )))
  )
    return { id: "whole", ...config.profiles.whole, family: unit.family };
  name =
    unit.family === "mass"
      ? "weight"
      : unit.family === "volume"
        ? "liquid"
        : "exact";
  return { id: name, ...config.profiles[name] };
}
export function calculateQuantity(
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
  const fixed = /fast|person/i.test(String(line.scaling || ""));
  const exact = val(fixed ? base : div(mul(base, count), reference));
  const profile = profileFor(line, recipe, config),
    unit = measure(line.unit);
  let practical = exact;
  // Preserve the original recipe at its original serving count.
  if (
    !fixed &&
    Number(servings) !== Number(baseServings) &&
    exact > 0 &&
    profile.step > 0
  ) {
    const normalized = exact * unit.factor,
      step = profile.step;
    const candidate =
      (profile.direction === "up"
        ? Math.ceil(normalized / step - 1e-10)
        : profile.direction === "down"
          ? Math.floor(normalized / step + 1e-10)
          : Math.round(normalized / step)) * step;
    if (
      candidate > 0 &&
      candidate >= profile.minimum &&
      (profile.alwaysRound === true ||
        Math.abs(candidate - normalized) / normalized <=
          profile.tolerance + 1e-10)
    )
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
  };
}
export function purchaseQuantity(amount, unit, profile = null) {
  if (!(amount > 0)) return 0;
  const m = measure(unit);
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
export function presentation(amount, unit, profile = null) {
  const m = measure(unit),
    base = quantityInBase(amount, unit);
  if (m.family === "mass")
    return base >= 1000
      ? { amount: base / 1000, unit: "kg" }
      : { amount: base, unit: "g" };
  if (m.family === "volume" && (profile?.preferred || []).includes("dl"))
    return base >= 1000
      ? { amount: base / 1000, unit: "l" }
      : base >= 100
        ? { amount: base / 100, unit: "dl" }
        : { amount: base, unit: "ml" };
  return { amount, unit };
}
export function kitchenMeasure(amount, unit, profile, language = "sv") {
  const base = quantityInBase(amount, unit);
  if (
    profile?.id === "spice" &&
    measure(unit).family === "volume" &&
    base >= 15
  ) {
    const tablespoons = Math.floor(base / 15),
      rest = cleanQuantity(base - tablespoons * 15);
    if (
      rest > 0 &&
      Math.abs((rest / 5) * 4 - Math.round((rest / 5) * 4)) < 1e-8
    ) {
      const first = language === "es" ? "cda." : "msk";
      return {
        amount: `${formatQuantity(tablespoons, language)} ${first} + ${formatQuantity(rest / 5, language)}`,
        unit: "tsk",
      };
    }
    if (rest === 0)
      return { amount: formatQuantity(tablespoons, language), unit: "msk" };
  }
  const shown = presentation(amount, unit, profile);
  return { amount: formatQuantity(shown.amount, language), unit: shown.unit };
}
