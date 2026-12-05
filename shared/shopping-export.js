import { amountToBuy } from "./meal-plan.js";
import { formatAmount } from "./shopping-list.js";
import { grammaticalUnit } from "./ingredient-label.js";

export function shoppingListText(draft) {
  if (!draft) return "";
  return [
    ...draft.items
      .filter((item) => amountToBuy(item, draft.checks[item.key]) !== 0)
      .map((item) => {
        const remaining = amountToBuy(item, draft.checks[item.key]);
        return `${item.name}: ${item.checkOnly ? "efter behov" : `${formatAmount(remaining)} ${grammaticalUnit(item.unit, remaining)}`.trim()}`;
      }),
    ...draft.manual
      .filter((row) => !draft.checks[row.id]?.bought)
      .map(
        (row) =>
          `${row.name}${row.amount ? `: ${row.amount}` : ""}${row.comment ? ` (${row.comment})` : ""}`,
      ),
  ].join("\n");
}

export function shareShoppingListText(draft) {
  return shoppingListText(draft);
}

const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export function shoppingListCsv(draft) {
  if (!draft) return "";
  const rows = [["Vara", "Återstår", "Enhet", "Kommentar"]];
  for (const item of draft.items) {
    const remaining = amountToBuy(item, draft.checks[item.key]);
    if (remaining === 0) continue;
    rows.push([item.name, item.checkOnly ? "efter behov" : formatAmount(remaining), item.checkOnly ? "" : grammaticalUnit(item.unit, remaining), ""]);
  }
  for (const row of draft.manual) {
    if (draft.checks[row.id]?.bought) continue;
    rows.push([row.name, row.amount || "", "", row.comment || ""]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
