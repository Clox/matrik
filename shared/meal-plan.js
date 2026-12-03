import { shoppingList } from "./shopping-list.js";
import { currentRecipes } from "./recipe-status.js";

export function dateKey(date) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function asDate(value) {
  return new Date(`${value}T12:00:00`);
}

export function shiftDate(value, days) {
  const date = asDate(value);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function weekStart(value) {
  return shiftDate(value, -((asDate(value).getDay() + 6) % 7));
}

export function cardRecipeId(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  if (code === "M051") return "M039";
  return /^[MD]\d{3,}$/.test(code) ? code : "";
}

export function emptyMealPlan() {
  return { revision: 0, entries: [], bought: {}, draft: null, history: [] };
}

export function mealNeeds(recipes, entries) {
  return Object.fromEntries(
    entries.map((entry) => {
      const recipe = recipes.find((item) => item.id === entry.recipeId);
      if (!recipe) return [entry.id, null];
      const needs = shoppingList([recipe], [entry]).map((item) => [
        item.key,
        item.total,
        item.checkOnly,
        Boolean(item.checkSources?.length),
      ]);
      needs.sort(([a], [b]) => a.localeCompare(b));
      return [entry.id, JSON.stringify([entry.date, entry.recipeId, needs])];
    }),
  );
}

export function isCovered(plan, needs, entry) {
  return Boolean(needs[entry.id] && plan.bought[entry.id] === needs[entry.id]);
}

export function shoppingScope(plan, needs, from, to) {
  return plan.entries.filter(
    (entry) =>
      from <= entry.date && entry.date <= to && !isCovered(plan, needs, entry),
  );
}

export function draftMatches(plan, needs) {
  const { from, to, meals } = plan.draft;
  const entries = shoppingScope(plan, needs, from, to);
  return (
    entries.length === Object.keys(meals).length &&
    entries.every(
      (entry) => needs[entry.id] && needs[entry.id] === meals[entry.id],
    )
  );
}

export function amountToBuy(item, check) {
  if (check?.home) return 0;
  if (item.checkOnly) return null;
  return Math.max(
    0,
    Math.round((item.amount - (check?.quantity ?? 0)) * 100) / 100,
  );
}

export function itemReady(item, check) {
  return Boolean(check?.bought || amountToBuy(item, check) === 0);
}

function requirePlan(condition, message, status = 422) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    dateKey(asDate(value)) === value
  );
}

function validChoices(choices) {
  return (
    choices &&
    typeof choices === "object" &&
    !Array.isArray(choices) &&
    Object.entries(choices).every(
      ([key, choice]) =>
        key.length <= 100 &&
        choice &&
        typeof choice === "object" &&
        (choice.included === undefined ||
          typeof choice.included === "boolean") &&
        (choice.ingredientId === undefined ||
          typeof choice.ingredientId === "string") &&
        (choice.name === undefined || typeof choice.name === "string"),
    )
  );
}

export function applyMealPlanAction(plan, action, recipes, createId, now) {
  requirePlan(action && typeof action.type === "string", "Åtgärd saknas.");
  const { type, id } = action;
  const entry = plan.entries.find((item) => item.id === id);
  if (type === "add") {
    const recipe = currentRecipes(recipes).find(
      (item) => item.id === cardRecipeId(action.recipeId),
    );
    requirePlan(recipe, "Kortet finns inte bland de aktiva recepten.");
    requirePlan(validDate(action.date), "Välj ett giltigt datum.");
    return {
      ...plan,
      entries: [
        ...plan.entries,
        {
          id: createId(),
          date: action.date,
          recipeId: recipe.id,
          servings: Number(recipe.servings) || 4,
          comment: "",
          choices: {},
        },
      ],
    };
  }
  if (type === "edit" || type === "remove") {
    requirePlan(entry, "Tillfället saknas.");
    if (type === "remove") {
      const bought = { ...plan.bought };
      delete bought[id];
      return {
        ...plan,
        bought,
        entries: plan.entries.filter((item) => item.id !== id),
      };
    }
    const {
      date = entry.date,
      servings = entry.servings,
      comment = entry.comment,
      choices = entry.choices,
    } = action.change || {};
    requirePlan(validDate(date), "Välj ett giltigt datum.");
    requirePlan(
      Number.isInteger(servings) && servings >= 1 && servings <= 100,
      "Ange mellan 1 och 100 portioner.",
    );
    requirePlan(
      typeof comment === "string" && comment.length <= 2000,
      "Kommentaren är för lång.",
    );
    requirePlan(validChoices(choices), "Ogiltiga ingrediensval.");
    return {
      ...plan,
      entries: plan.entries.map((item) =>
        item.id === id ? { ...item, date, servings, comment, choices } : item,
      ),
    };
  }
  if (type === "generate") {
    const { from, to } = action;
    requirePlan(
      !plan.draft || action.replace === true,
      "Avsluta den öppna listan först.",
    );
    requirePlan(
      validDate(from) && validDate(to) && from <= to,
      "Välj ett giltigt datumintervall.",
    );
    const needs = mealNeeds(recipes, plan.entries);
    const entries = shoppingScope(plan, needs, from, to);
    requirePlan(
      entries.length,
      "Det finns inga rätter kvar att handla för i perioden.",
    );
    requirePlan(
      entries.every((item) => needs[item.id]),
      "Ett recept saknas i registret. Kontrollera kalendern.",
    );
    return {
      ...plan,
      draft: {
        id: createId(),
        from,
        to,
        meals: Object.fromEntries(
          entries.map((item) => [item.id, needs[item.id]]),
        ),
        items: shoppingList(
          recipes,
          entries.map((item) => ({ ...item, day: item.date })),
        ),
        checks: {},
      },
    };
  }
  requirePlan(
    plan.draft && id === plan.draft.id,
    "Inköpslistan är inte längre öppen.",
  );
  const { draft } = plan;
  if (type === "discard") return { ...plan, draft: null };
  if (type === "check") {
    const item = draft.items.find((row) => row.key === action.key);
    requirePlan(item, "Varan saknas i listan.");
    const current = draft.checks[item.key] || {};
    let change;
    if (action.field === "quantity") {
      const quantity = action.value;
      requirePlan(
        !item.checkOnly &&
          (quantity === null || (Number.isFinite(quantity) && quantity >= 0)),
        "Ange en giltig mängd.",
      );
      change = { quantity, home: false, bought: false };
    } else {
      requirePlan(
        ["home", "bought"].includes(action.field) &&
          typeof action.value === "boolean",
        "Ogiltig avbockning.",
      );
      change =
        action.field === "home"
          ? { home: action.value, bought: false }
          : { bought: action.value };
    }
    return {
      ...plan,
      draft: {
        ...draft,
        checks: { ...draft.checks, [item.key]: { ...current, ...change } },
      },
    };
  }
  requirePlan(type === "finish", "Okänd åtgärd.");
  requirePlan(
    draftMatches(plan, mealNeeds(recipes, plan.entries)),
    "Måltiderna eller recepten har ändrats. Uppdatera inköpslistan.",
    409,
  );
  requirePlan(
    draft.items.every((item) => itemReady(item, draft.checks[item.key])),
    "Bocka av varorna som finns hemma eller har köpts.",
  );
  const { from, to, meals } = draft;
  return {
    ...plan,
    bought: { ...plan.bought, ...meals },
    history: [
      { id, from, to, finishedAt: now, count: Object.keys(meals).length },
      ...plan.history,
    ],
    draft: null,
  };
}
