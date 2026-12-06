import fs from "node:fs";
import path from "node:path";

const seedPath = new URL("../data/prices.json", import.meta.url);
const localPath = path.resolve(
  process.env.MATRIK_PRICES_FILE || ".local/prices.json",
);
export function readPrices() {
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  let overrides = {};
  try {
    overrides = JSON.parse(fs.readFileSync(localPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return { ...seed, ...overrides };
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
  let overrides = {};
  try {
    overrides = JSON.parse(fs.readFileSync(localPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  overrides[ingredientId] = clean;
  fs.mkdirSync(path.dirname(localPath), { recursive: true, mode: 0o700 });
  const temporary = `${localPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(overrides, null, 2), {
    mode: 0o600,
  });
  fs.renameSync(temporary, localPath);
  return clean;
}
