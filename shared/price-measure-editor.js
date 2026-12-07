import { unitMeasure } from "./pricing.js";

export const measureUnits = [
  "g",
  "kg",
  "ml",
  "dl",
  "st",
  "skiva",
  "klyfta",
  "burk",
  "påse",
  "kit",
];
const unitForFamily = {
  mass: "g",
  volume: "ml",
  count: "st",
  slice: "skiva",
  clove: "klyfta",
  can: "burk",
  bag: "påse",
  kit: "kit",
};
const inputUnitForFamily = { ...unitForFamily, volume: "dl" };

export function measureRelations(rates = {}) {
  const families = Object.keys(rates).filter(
    (family) => Number(rates[family]) > 0,
  );
  if (families.length < 2) return [];
  const targetFamily = families.includes("mass")
    ? "mass"
    : families.includes("volume")
      ? "volume"
      : families[0];
  const targetUnit = unitForFamily[targetFamily];
  return families
    .filter((family) => family !== targetFamily)
    .map((family) => {
      const sourceUnit = inputUnitForFamily[family];
      const value =
        (unitMeasure(sourceUnit).factor * Number(rates[family])) /
        (unitMeasure(targetUnit).factor * Number(rates[targetFamily]));
      return { sourceUnit, targetUnit, value };
    });
}

export function ratesFromRelations(relations) {
  if (!relations.length) return {};
  const target = unitMeasure(relations[0].targetUnit);
  if (!target) throw new Error("Välj en giltig måttenhet.");
  const rates = { [target.family]: 1 };
  for (const relation of relations) {
    const source = unitMeasure(relation.sourceUnit);
    const currentTarget = unitMeasure(relation.targetUnit);
    const value = Number(String(relation.value).replace(",", "."));
    if (
      !source ||
      !currentTarget ||
      currentTarget.family !== target.family ||
      source.family === target.family ||
      rates[source.family] ||
      !Number.isFinite(value) ||
      value <= 0
    )
      throw new Error(
        "Ange positiva relationer med olika enheter och samma målenhet.",
      );
    rates[source.family] = (value * currentTarget.factor) / source.factor;
  }
  return rates;
}
