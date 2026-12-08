import { asDate, dateKey, shiftDate } from "./meal-plan.js";

export const validDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(asDate(value)) === value;

export function savedInventoryEnd(today, saved) {
  if (saved === "all") return null;
  if (saved === "today") return today;
  if (saved?.startsWith("custom:") && validDate(saved.slice(7)) && saved.slice(7) >= today)
    return saved.slice(7);
  return shiftDate(today, 6);
}

export function inventoryWindow(today, end) {
  if (end !== null && (!validDate(end) || end < today)) return null;
  return { from: today, to: end ?? "9999-12-31" };
}

export const withinInventoryWindow = (entry, window) =>
  Boolean(window && entry.date >= window.from && entry.date <= window.to);
