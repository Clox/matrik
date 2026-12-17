import { isCovered, itemReady } from "./meal-plan.js";
import { recipeType } from "./recipe-type.js";

export function inventoryMealStatuses(day, today, entries, plan, needs, draft, recipes = []) {
  const cooked =
    day === today ? new Set(plan.cookedToday?.[today] || []) : new Set();
  const relevant = entries.filter(
    (entry) => entry.date === day && !cooked.has(entry.id),
  );
  return relevant.map((entry) => {
    const type = recipeType(recipes.find(recipe => recipe.id === entry.recipeId) || { id: entry.recipeId });
    const result = status => ({ type, status });
    if (isCovered(plan, needs, entry)) return result("done");
    if (!draft?.meals?.[entry.id]) return result("planned");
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
      return result("done");
    return result("pending");
  });
}

export function inventoryDateStatus(day, today, entries, plan, needs, draft) {
  const statuses = inventoryMealStatuses(day, today, entries, plan, needs, draft).map(item => item.status);
  if (!statuses.length) return null;
  return statuses.includes("pending") ? "pending" : statuses.includes("planned") ? "planned" : "done";
}

export function inventoryStatusGroups(items) {
  const groups = new Map();
  for (const { type, status } of items) {
    const key = type + ":" + status;
    const group = groups.get(key) || { type, status, count: 0 };
    group.count++;
    groups.set(key, group);
  }
  return [...groups.values()];
}
