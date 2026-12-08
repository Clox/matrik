import { amountToBuy } from "./meal-plan.js";
import { formatAmount } from "./shopping-list.js";
import { grammaticalUnit } from "./ingredient-label.js";

export function shoppingListText(draft, options = {}) {
  if (!draft) return "";
  return [
    ...draft.items
      .filter((item) => amountToBuy(item, draft.checks[item.key]) !== 0)
      .map((item) => {
        const remaining = amountToBuy(item, draft.checks[item.key]);
        const measure = options.measure?.(remaining, item.unit);
        return `${options.name?.(item) || item.name}: ${item.checkOnly ? options.asNeeded || "efter behov" : measure || `${formatAmount(remaining)} ${grammaticalUnit(item.unit, remaining)}`.trim()}`;
      }),
    ...draft.manual
      .filter((row) => !draft.checks[row.id]?.bought)
      .map(
        (row) =>
          `${row.name}${row.amount ? `: ${row.amount}` : ""}${row.comment ? ` (${row.comment})` : ""}`,
      ),
  ].join("\n");
}

export function shareShoppingListText(draft, options = {}) {
  return shoppingListText(draft, options);
}

const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export function shoppingListCsv(draft, options = {}) {
  if (!draft) return "";
  const rows = [options.headers || ["Vara", "Återstår", "Enhet", "Kommentar"]];
  for (const item of draft.items) {
    const remaining = amountToBuy(item, draft.checks[item.key]);
    if (remaining === 0) continue;
    const measure = options.csvMeasure?.(remaining, item.unit);
    rows.push([options.name?.(item) || item.name, item.checkOnly ? options.asNeeded || "efter behov" : measure?.amount ?? formatAmount(remaining), item.checkOnly ? "" : measure?.unit ?? grammaticalUnit(item.unit, remaining), ""]);
  }
  for (const row of draft.manual) {
    if (draft.checks[row.id]?.bought) continue;
    rows.push([row.name, row.amount || "", "", row.comment || ""]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
