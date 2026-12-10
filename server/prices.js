import fs from "node:fs";
import path from "node:path";

const seedPath = process.env.MATRIK_PRICES_BASE_FILE || new URL("../data/prices.json", import.meta.url);
const measureSeedPath = process.env.MATRIK_PRICE_MEASURES_BASE_FILE || new URL("../data/price-measures.json", import.meta.url);
const localPath = path.resolve(
  process.env.MATRIK_PRICES_FILE || ".local/prices.json",
);
const measureLocalPath = path.resolve(
  process.env.MATRIK_PRICE_MEASURES_FILE || ".local/price-measures.json",
);
function readOverrides(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}
function writeOverride(file, ingredientId, value) {
  const overrides = readOverrides(file);
  overrides[ingredientId] = value;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(overrides, null, 2), {
    mode: 0o600,
  });
  fs.renameSync(temporary, file);
}
export function readPrices() {
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  return { ...seed, ...readOverrides(localPath) };
}
export function readPriceMeasures() {
  const seed = JSON.parse(fs.readFileSync(measureSeedPath, "utf8"));
  return { ...seed, ...readOverrides(measureLocalPath) };
}
export function updatePriceMeasure(ingredientId, measure) {
  if (!/^\d+$/.test(String(ingredientId)))
    throw Object.assign(new Error("Ogiltigt ingrediens-ID."), { status: 422 });
  const validFamilies = [
    "mass",
    "volume",
    "count",
    "slice",
    "clove",
    "can",
    "bag",
    "kit",
  ];
  const rates = {};
  for (const [family, input] of Object.entries(measure?.rates || {})) {
    const value = Number(input);
    if (
      !validFamilies.includes(family) ||
      !Number.isFinite(value) ||
      value <= 0
    )
      throw Object.assign(
        new Error("Ange positiva omräkningstal för giltiga enhetsfamiljer."),
        { status: 422 },
      );
    rates[family] = value;
  }
  if (Object.keys(rates).length === 1)
    throw Object.assign(new Error("Ange minst två enhetsfamiljer."), {
      status: 422,
    });
  const clean = {
    rates,
    note: String(measure.note || "").slice(0, 500),
    kind: "estimated",
  };
  writeOverride(measureLocalPath, ingredientId, clean);
  return clean;
}
export function updatePrice(ingredientId, reference) {
  if (!/^\d+$/.test(String(ingredientId)))
    throw Object.assign(new Error("Ogiltigt ingrediens-ID."), { status: 422 });
  const price = Number(reference?.price),
    amount = Number(reference?.amount);
  if (
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    ![
      "g",
      "kg",
      "ml",
      "cl",
      "dl",
      "l",
      "tsk",
      "msk",
      "krm",
      "st",
      "styck",
      "skivor",
      "klyftor",
      "burkar",
      "påse",
      "kit",
    ].includes(reference?.unit)
  )
    throw Object.assign(new Error("Ange giltigt pris, mängd och enhet."), {
      status: 422,
    });
  const clean = {
    product: String(reference.product || "Manuellt pris").slice(0, 160),
    price,
    amount,
    unit: reference.unit,
    store: String(reference.store || "Manuellt").slice(0, 80),
    url: /^https:\/\//.test(reference.url || "")
      ? String(reference.url).slice(0, 500)
      : "",
    date: /^\d{4}-\d{2}-\d{2}$/.test(reference.date || "")
      ? reference.date
      : new Date().toISOString().slice(0, 10),
    note: String(reference.note || "").slice(0, 500),
  };
  clean.kind = reference.kind === "estimated" ? "estimated" : "verified";
  writeOverride(localPath, ingredientId, clean);
  return clean;
}
