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
