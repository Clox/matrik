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
  if (!draft) return "";
  const date = new Intl.DateTimeFormat("sv-SE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const asDate = (key) => new Date(`${key}T12:00:00`);
  const period =
    draft.from && draft.to
      ? ` · ${draft.from === draft.to ? date.format(asDate(draft.from)) : date.formatRange(asDate(draft.from), asDate(draft.to))}`
      : "";
  return [
    `Inköp${period}`,
    shoppingListText(draft),
    draft.comment?.trim() ? `Kommentar: ${draft.comment.trim()}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}
