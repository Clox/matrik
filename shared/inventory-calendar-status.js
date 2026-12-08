import { isCovered, itemReady } from "./meal-plan.js";

export function inventoryDateStatus(day, today, entries, plan, needs, draft) {
  const cooked =
    day === today ? new Set(plan.cookedToday?.[today] || []) : new Set();
  const relevant = entries.filter(
    (entry) => entry.date === day && !cooked.has(entry.id),
  );
  if (!relevant.length) return null;
  const statuses = relevant.map((entry) => {
    if (isCovered(plan, needs, entry)) return "done";
    if (!draft?.meals?.[entry.id]) return "planned";
    const items = draft.items.filter((item) =>
      item.sources.some((source) => source.entryId === entry.id),
    );
    if (
      draft.stage === "shopping" &&
      items.length &&
      items.every((item) =>
        itemReady(item, {
          ...draft.checks[item.key],
          bought: false,
          boughtQuantity: null,
        }),
      )
    )
      return "done";
    return "pending";
  });
  return statuses.includes("pending")
    ? "pending"
    : statuses.includes("planned")
      ? "planned"
      : "done";
}
