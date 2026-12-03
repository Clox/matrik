import { quantityInBase, shoppingList } from "./shopping-list.js";
import { currentRecipes } from "./recipe-status.js";

const round = (n) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const nonnegative = (n) => Number.isFinite(n) && n >= 0;
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
const requireValue = (condition, message) => {
  if (!condition) fail(message);
};

export function dateKey(date) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export const asDate = (value) => new Date(`${value}T12:00:00`);
export function shiftDate(value, days) {
  const date = asDate(value);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}
export const weekStart = (value) =>
  shiftDate(value, -((asDate(value).getDay() + 6) % 7));
export function cardRecipeId(value) {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  return /^[MD]\d{3,}$/.test(code) ? code : "";
}
const validDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  dateKey(asDate(value)) === value;

export function emptyMealPlan() {
  return {
    revision: 0,
    entries: [],
    bought: {},
    coverage: {},
    draft: null,
    history: [],
    experiences: [],
    recipeNotes: {},
    settings: { servings: 4 },
  };
}

function perMeal(recipes, entry) {
  const recipe = recipes.find((item) => item.id === entry.recipeId);
  return recipe ? shoppingList([recipe], [{ ...entry, day: entry.date }]) : [];
}
export function mealNeeds(recipes, entries) {
  return Object.fromEntries(
    entries.map((entry) => [
      entry.id,
      JSON.stringify([
        entry.recipeId,
        perMeal(recipes, entry).map((item) => [
          item.key,
          item.total,
          item.checkOnly,
        ]),
      ]),
    ]),
  );
}
function migrateLegacyCoverage(plan, recipes) {
  if (
    !plan.bought ||
    Object.keys(plan.bought).every((id) => plan.coverage?.[id])
  )
    return plan;
  const coverage = { ...plan.coverage };
  for (const entry of plan.entries) {
    if (coverage[entry.id] || !plan.bought[entry.id]) continue;
    if (!isCovered(plan, mealNeeds(recipes, [entry]), entry)) continue;
    coverage[entry.id] = Object.fromEntries(
      perMeal(recipes, entry).map((item) => [
        item.key,
        item.checkOnly ? { checked: true } : { amount: item.total },
      ]),
    );
  }
  return { ...plan, coverage };
}
export function isCovered(plan, needs, entry) {
  if (plan.bought?.[entry.id] === needs[entry.id]) return true;
  if (!needs[entry.id]) return false;
  if (plan.bought?.[entry.id]) {
    try {
      const old = JSON.parse(plan.bought[entry.id]);
      const current = JSON.parse(needs[entry.id]);
      if (
        old.length === 3 &&
        old[1] === current[0] &&
        JSON.stringify(
          old[2].map(([key, total, checkOnly]) => [
            key,
            total,
            Boolean(checkOnly),
          ]),
        ) ===
          JSON.stringify(
            current[1].map(([key, total, checkOnly]) => [
              key,
              total,
              Boolean(checkOnly),
            ]),
          )
      )
        return true;
    } catch {
      /* Older data may use another signature. */
    }
  }
  const credit = plan.coverage?.[entry.id];
  if (!credit) return false;
  const requirements = JSON.parse(needs[entry.id])[1];
  return requirements.every(([key, total, checkOnly]) =>
    checkOnly
      ? credit[key]?.checked
      : (credit[key]?.amount || 0) + 0.0001 >= total,
  );
}
export function shoppingScope(plan, needs, from, to) {
  return plan.entries.filter(
    (entry) =>
      from <= entry.date && entry.date <= to && !isCovered(plan, needs, entry),
  );
}
export function draftMatches(plan, needs) {
  if (!plan.draft) return true;
  return Object.entries(plan.draft.meals).every(
    ([id, signature]) =>
      plan.entries.some((entry) => entry.id === id) && signature === needs[id],
  );
}
export function amountToBuy(item, check = {}) {
  if (check.home && check.homeQuantity == null) return 0;
  if (item.checkOnly) return check.home || check.bought ? 0 : null;
  return Math.max(
    0,
    round(
      item.amount -
        (check.home ? (check.homeQuantity ?? item.amount) : 0) -
        (check.bought ? (check.boughtQuantity ?? item.amount) : 0),
    ),
  );
}
export const itemReady = (item, check) => amountToBuy(item, check) === 0;

function rebuildDraft(plan, recipes, ids, createId, previous = null) {
  const entries = plan.entries.filter(
    (entry) =>
      ids.includes(entry.id) &&
      !isCovered(plan, mealNeeds(recipes, [entry]), entry),
  );
  const needs = mealNeeds(recipes, entries);
  const raw = shoppingList(
    recipes,
    entries.map((entry) => ({ ...entry, day: entry.date })),
  );
  const items = raw
    .map((item) => {
      const sources = item.sources.map((source) => {
        const covered = plan.coverage?.[source.entryId]?.[item.key];
        const base = source.checkOnly
          ? item.checkOnly
            ? 1
            : 0
          : quantityInBase(source.amount, source.unit);
        const credit = source.checkOnly
          ? covered?.checked
            ? 1
            : 0
          : Math.min(base, covered?.amount || 0);
        return {
          ...source,
          outstandingBase: Math.max(0, round(base - credit)),
        };
      });
      const base = sources.reduce(
        (sum, source) => sum + source.outstandingBase,
        0,
      );
      const ratio = item.total ? item.amount / item.total : 1;
      return {
        ...item,
        sources,
        total: item.checkOnly ? null : base,
        amount: item.checkOnly ? null : round(base * ratio),
      };
    })
    .filter((item) =>
      item.checkOnly
        ? item.sources.some((source) => source.outstandingBase > 0)
        : item.total > 0.0001,
    );
  const checks = {};
  for (const item of items) {
    const old = previous?.items.find((row) => row.key === item.key);
    const check = previous?.checks[item.key];
    if (!old || !check) continue;
    const next = { ...check };
    if (check.quantity != null && next.homeQuantity == null) {
      next.home = true;
      next.homeQuantity = check.quantity;
    }
    if (item.total > old.total + 0.0001) {
      if (check.home && check.homeQuantity == null) {
        next.home = false;
        next.needsReview = true;
      }
      if (check.bought && check.boughtQuantity == null) {
        next.bought = false;
        next.needsReview = true;
      }
    }
    checks[item.key] = next;
  }
  return {
    id: previous?.id || createId(),
    meals: needs,
    items,
    checks,
    manual: previous?.manual || [],
    comment: previous?.comment || "",
    from: entries.reduce(
      (min, entry) => (!min || entry.date < min ? entry.date : min),
      null,
    ),
    to: entries.reduce(
      (max, entry) => (!max || entry.date > max ? entry.date : max),
      null,
    ),
  };
}

export function applyMealPlanAction(
  plan,
  action,
  recipes,
  createId = crypto.randomUUID,
  now = new Date().toISOString(),
) {
  requireValue(action && typeof action.type === "string", "Åtgärd saknas.");
  plan = migrateLegacyCoverage(plan, recipes);
  const { type, id } = action;
  const entry = plan.entries.find((item) => item.id === id);
  if (type === "settings") {
    requireValue(
      Number.isInteger(action.servings) &&
        action.servings >= 1 &&
        action.servings <= 100,
      "Ange mellan 1 och 100 portioner.",
    );
    return {
      ...plan,
      settings: { ...plan.settings, servings: action.servings },
    };
  }
  if (type === "recipeNote") {
    requireValue(
      recipes.some((recipe) => recipe.id === action.recipeId),
      "Receptet saknas.",
    );
    requireValue(
      typeof action.text === "string" && action.text.length <= 2000,
      "Anteckningen är för lång.",
    );
    return {
      ...plan,
      recipeNotes: { ...plan.recipeNotes, [action.recipeId]: action.text },
    };
  }
  if (type === "add" || type === "copy") {
    const source = type === "copy" ? entry : null;
    requireValue(type !== "copy" || source, "Tillfället saknas.");
    const recipeId = source?.recipeId || cardRecipeId(action.recipeId);
    requireValue(
      currentRecipes(recipes).some((item) => item.id === recipeId),
      "Kortet finns inte bland de aktiva recepten.",
    );
    requireValue(validDate(action.date), "Välj ett giltigt datum.");
    const recipe = recipes.find((item) => item.id === recipeId);
    const created = {
      id: createId(),
      date: action.date,
      recipeId,
      servings:
        source?.servings ||
        plan.settings?.servings ||
        Number(recipe.servings) ||
        4,
      comment: source?.comment || "",
      choices: structuredClone(source?.choices || {}),
    };
    return { ...plan, entries: [...plan.entries, created] };
  }
  if (["edit", "replace", "remove", "swap", "experience"].includes(type)) {
    requireValue(entry, "Tillfället saknas.");
    if (type === "experience") {
      requireValue(
        typeof action.text === "string" &&
          action.text.trim() &&
          action.text.length <= 2000,
        "Ange en kort erfarenhet.",
      );
      return {
        ...plan,
        experiences: [
          {
            id: createId(),
            entryId: id,
            recipeId: entry.recipeId,
            date: entry.date,
            createdAt: now,
            text: action.text.trim(),
          },
          ...(plan.experiences || []),
        ],
      };
    }
    if (type === "swap") {
      const other = plan.entries.find((item) => item.id === action.otherId);
      requireValue(
        other && other.id !== id,
        "Välj en annan rätt att byta plats med.",
      );
      const next = {
        ...plan,
        entries: plan.entries.map((item) =>
          item.id === id
            ? { ...item, date: other.date }
            : item.id === other.id
              ? { ...item, date: entry.date }
              : item,
        ),
      };
      if (plan.draft)
        next.draft = rebuildDraft(
          next,
          recipes,
          Object.keys(plan.draft.meals),
          createId,
          plan.draft,
        );
      return next;
    }
    if (type === "remove") {
      const bought = { ...plan.bought };
      delete bought[id];
      const coverage = { ...plan.coverage };
      delete coverage[id];
      const next = {
        ...plan,
        bought,
        coverage,
        entries: plan.entries.filter((item) => item.id !== id),
      };
      if (plan.draft) {
        next.draft = rebuildDraft(
          next,
          recipes,
          Object.keys(plan.draft.meals).filter((key) => key !== id),
          createId,
          plan.draft,
        );
        if (!next.draft.items.length && !next.draft.manual.length)
          next.draft = null;
      }
      return next;
    }
    const change =
      type === "replace"
        ? { recipeId: cardRecipeId(action.recipeId), choices: {} }
        : action.change || {};
    const updated = { ...entry, ...change };
    requireValue(validDate(updated.date), "Välj ett giltigt datum.");
    requireValue(
      Number.isInteger(updated.servings) &&
        updated.servings >= 1 &&
        updated.servings <= 100,
      "Ange mellan 1 och 100 portioner.",
    );
    requireValue(
      typeof updated.comment === "string" && updated.comment.length <= 2000,
      "Kommentaren är för lång.",
    );
    requireValue(
      updated.choices &&
        typeof updated.choices === "object" &&
        !Array.isArray(updated.choices),
      "Ogiltiga ingrediensval.",
    );
    requireValue(
      recipes.some((item) => item.id === updated.recipeId),
      "Receptet saknas.",
    );
    const wasCovered = isCovered(plan, mealNeeds(recipes, [entry]), entry);
    const next = {
      ...plan,
      entries: plan.entries.map((item) => (item.id === id ? updated : item)),
    };
    const nowCovered = isCovered(next, mealNeeds(recipes, [updated]), updated);
    if (plan.draft || (wasCovered && !nowCovered)) {
      next.draft = rebuildDraft(
        next,
        recipes,
        [
          ...new Set([
            ...(plan.draft ? Object.keys(plan.draft.meals) : []),
            ...(wasCovered && !nowCovered ? [id] : []),
          ]),
        ],
        createId,
        plan.draft,
      );
      if (!next.draft.items.length && !next.draft.manual.length)
        next.draft = null;
    }
    return next;
  }
  if (type === "generate") {
    const needs = mealNeeds(recipes, plan.entries);
    const ids =
      action.mealIds ||
      shoppingScope(plan, needs, action.from, action.to).map(
        (entry) => entry.id,
      );
    requireValue(
      Array.isArray(ids) &&
        ids.every((id) => plan.entries.some((entry) => entry.id === id)),
      "Välj giltiga måltider.",
    );
    requireValue(
      ids.length > 0,
      "Det finns inga rätter kvar att handla för i perioden.",
    );
    const all = [
      ...new Set([
        ...(plan.draft && !action.replace ? Object.keys(plan.draft.meals) : []),
        ...ids,
      ]),
    ];
    const draft = rebuildDraft(plan, recipes, all, createId, plan.draft);
    requireValue(
      draft.items.length || draft.manual.length,
      "Det finns inget kvar att handla för.",
    );
    return { ...plan, draft };
  }
  requireValue(
    plan.draft && id === plan.draft.id,
    "Inköpslistan är inte längre öppen.",
  );
  const draft = plan.draft;
  if (type === "discard") return { ...plan, draft: null };
  if (type === "bulk") {
    requireValue(
      ["all", "none", "invert"].includes(action.mode),
      "Ogiltigt val.",
    );
    const checks = { ...draft.checks };
    for (const item of [...draft.items, ...draft.manual]) {
      const key = item.key || item.id;
      const before = checks[key] || {};
      checks[key] = {
        ...before,
        bought:
          action.mode === "all"
            ? true
            : action.mode === "none"
              ? false
              : !before.bought,
        boughtQuantity: null,
      };
    }
    return { ...plan, draft: { ...draft, checks } };
  }
  if (type === "check") {
    const item =
      draft.items.find((row) => row.key === action.key) ||
      draft.manual.find((row) => row.id === action.key);
    requireValue(item, "Varan saknas i listan.");
    requireValue(
      ["home", "homeQuantity", "bought", "boughtQuantity"].includes(
        action.field,
      ),
      "Ogiltig avbockning.",
    );
    requireValue(
      action.field.includes("Quantity")
        ? action.value === null || nonnegative(action.value)
        : typeof action.value === "boolean",
      "Ange en giltig mängd.",
    );
    const current = draft.checks[action.key] || {};
    const change = {
      ...current,
      [action.field]: action.value,
      needsReview: false,
    };
    if (action.field === "home" && !action.value) change.homeQuantity = null;
    if (action.field === "bought" && !action.value)
      change.boughtQuantity = null;
    return {
      ...plan,
      draft: { ...draft, checks: { ...draft.checks, [action.key]: change } },
    };
  }
  if (type === "manual") {
    const manual = [...draft.manual];
    if (action.remove) {
      requireValue(
        manual.some((row) => row.id === action.key),
        "Varan saknas.",
      );
      return {
        ...plan,
        draft: {
          ...draft,
          manual: manual.filter((row) => row.id !== action.key),
        },
      };
    }
    requireValue(
      typeof action.name === "string" &&
        action.name.trim() &&
        action.name.length <= 120,
      "Ange varans namn.",
    );
    const row = {
      id: action.key || createId(),
      name: action.name.trim(),
      amount: String(action.amount || "").slice(0, 100),
      comment: String(action.comment || "").slice(0, 500),
    };
    const index = manual.findIndex((item) => item.id === row.id);
    if (index < 0) manual.push(row);
    else manual[index] = row;
    return { ...plan, draft: { ...draft, manual } };
  }
  if (type === "comment")
    return {
      ...plan,
      draft: { ...draft, comment: String(action.text || "").slice(0, 2000) },
    };
  if (type === "finish") {
    requireValue(
      draftMatches(plan, mealNeeds(recipes, plan.entries)),
      "Måltiderna eller recepten har ändrats. Uppdatera inköpslistan.",
    );
    requireValue(
      Object.values(draft.checks).some((check) => check.home || check.bought),
      "Bocka av det som finns hemma eller har köpts först.",
    );
    const coverage = structuredClone(plan.coverage || {});
    const purchased = [];
    const inventory = [];
    for (const item of draft.items) {
      const check = draft.checks[item.key] || {};
      if (check.home)
        inventory.push({
          key: item.key,
          name: item.name,
          unit: item.unit,
          amount: check.homeQuantity ?? null,
          exact: check.homeQuantity != null,
          confirmedSufficient: check.homeQuantity == null,
        });
      const home = check.home
        ? check.homeQuantity == null
          ? item.total
          : Math.min(item.total, quantityInBase(check.homeQuantity, item.unit))
        : 0;
      const bought = check.bought
        ? check.boughtQuantity == null
          ? Math.max(0, item.total - home)
          : quantityInBase(check.boughtQuantity, item.unit)
        : 0;
      let available = item.checkOnly
        ? check.home || check.bought
          ? 1
          : 0
        : home + bought;
      if (check.bought && (bought > 0 || item.checkOnly))
        purchased.push({
          key: item.key,
          name: item.name,
          unit: item.unit,
          amount: check.boughtQuantity ?? null,
          inferredAmount:
            check.boughtQuantity == null
              ? item.total
                ? round((bought * item.amount) / item.total)
                : null
              : null,
          exact: check.boughtQuantity != null,
          checkOnly: Boolean(item.checkOnly),
        });
      for (const source of [...item.sources].sort(
        (a, b) =>
          a.day.localeCompare(b.day) || a.entryId.localeCompare(b.entryId),
      )) {
        const allocation = Math.min(available, source.outstandingBase);
        available = Math.max(0, round(available - allocation));
        const record = (coverage[source.entryId] ||= {});
        const old = record[item.key] || {};
        record[item.key] = item.checkOnly
          ? { checked: Boolean(old.checked || allocation) }
          : { amount: round((old.amount || 0) + allocation) };
      }
    }
    const manual = draft.manual.filter((row) => !draft.checks[row.id]?.bought);
    purchased.push(
      ...draft.manual
        .filter((row) => draft.checks[row.id]?.bought)
        .map((row) => ({
          manual: true,
          name: row.name,
          amount: row.amount,
          comment: row.comment,
          exact: Boolean(row.amount),
        })),
    );
    const next = {
      ...plan,
      coverage,
      history: [
        {
          id: createId(),
          finishedAt: now,
          mealIds: Object.keys(draft.meals),
          purchased,
          inventory,
          comment: draft.comment,
        },
        ...(plan.history || []),
      ],
    };
    const needs = mealNeeds(recipes, next.entries);
    next.bought = { ...plan.bought };
    for (const entry of next.entries)
      if (isCovered(next, needs, entry))
        next.bought[entry.id] = needs[entry.id];
    next.draft = rebuildDraft(
      next,
      recipes,
      Object.keys(draft.meals),
      createId,
      { ...draft, manual, checks: {} },
    );
    next.draft.checks = {};
    if (!next.draft.items.length && !manual.length) next.draft = null;
    return next;
  }
  fail("Okänd åtgärd.");
}
