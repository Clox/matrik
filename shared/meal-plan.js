import { unitMeasure } from "./quantity-engine.js";
import { quantityInBase, shoppingList } from "./shopping-list.js";
import { currentRecipes } from "./recipe-status.js";

const round = n => Number.isFinite(n) ? Number(n.toPrecision(14)) : 0;
const nonnegative = (n) => Number.isFinite(n) && n >= 0;
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
const requireValue = (condition, message) => {
  if (!condition) fail(message);
};
const recipeFreeActions = new Set([
  "settings",
  "person",
  "experience",
  "check",
  "bulk",
  "manual",
  "comment",
  "reopenInventory",
  "cancelInventory",
  "discard",
]);
export const mealActionNeedsRecipes = (type) => !recipeFreeActions.has(type);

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
export function enteredCardRecipeId(value, category = "Maträtt") {
  const code = String(value || "")
    .trim()
    .toUpperCase();
  const match = /^([MD])?(\d+)$/.exec(code);
  if (!match) return "";
  const prefix = match[1] || (category === "Dessert" ? "D" : "M");
  const number = match[2].replace(/^0+(?=\d)/, "");
  return `${prefix}${number.padStart(3, "0")}`;
}
export function resolvedCardRecipeId(value, category, recipes) {
  const code = String(value || "").trim();
  if (!/^\d+$/.test(code)) return enteredCardRecipeId(code, category);
  const matches = ["Maträtt", "Dessert"]
    .map((type) => enteredCardRecipeId(code, type))
    .filter((id) => recipes.some((recipe) => recipe.id === id));
  return matches.length === 1 ? matches[0] : enteredCardRecipeId(code, category);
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
    cookedToday: {},
    draft: null,
    history: [],
    experiences: [],
    recipeNotes: {},
    privateIngredients: {},
    people: [],
    ratings: [],
    ratingHistory: [],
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
      : (credit[key]?.amount || 0) >= total ||
        (credit[key]?.amount > 0 && Math.abs(credit[key].amount - total) <= Number.EPSILON * total * 8),
  );
}
export function shoppingScope(plan, needs, from, to) {
  return plan.entries.filter(
    (entry) =>
      from <= entry.date && entry.date <= to && !isCovered(plan, needs, entry),
  );
}
export function inventoryCandidates(plan, needs, today, cookedIds = []) {
  const pending = plan.entries
    .filter(
      (entry) =>
        entry.date >= today &&
        (entry.date !== today || !cookedIds.includes(entry.id)) &&
        !isCovered(plan, needs, entry) &&
        !plan.draft?.meals[entry.id],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const windows = [
    ["today", "Endast idag", 1],
    ["tomorrow", "Till och med imorgon", 2],
    ["3", "Kommande 3 dagar", 3],
    ["7", "Kommande 7 dagar", 7],
    ["14", "Kommande 14 dagar", 14],
  ];
  const signature = (entries) =>
    entries.map((entry) => entry.id).join("\u0000");
  const seen = new Set([signature(pending)]);
  const shortcuts = windows.flatMap(([id, label, days]) => {
    const to = shiftDate(today, days - 1);
    const entries = pending.filter((entry) => entry.date <= to);
    const key = signature(entries);
    if (!entries.length || seen.has(key)) return [];
    seen.add(key);
    return [{ id, label, entries }];
  });
  return { pending, shortcuts };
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
        (check.bought ? (check.boughtQuantity ?? item.amount) : 0) -
        (check.carriedHomeQuantity || 0) -
        (check.carriedBoughtQuantity || 0),
    ),
  );
}
export const itemReady = (item, check) => amountToBuy(item, check) === 0;

export function bulkItems(draft, phase) {
  if (!draft) return [];
  if (phase === "home") return draft.inventoryMealIds?.length
    ? draft.items.flatMap((item) => {
        if (draft.inventoryIngredientKeys?.length && !draft.inventoryIngredientKeys.includes(item.key)) return [];
        const sources = item.sources.filter((source) => draft.inventoryMealIds.includes(source.entryId));
        if (!sources.length) return [];
        const total = sources.reduce((sum, source) => sum + source.outstandingBase, 0);
        const ratio = item.total ? item.amount / item.total : 1;
        return [{ ...item, sources, total, amount: item.checkOnly ? null : round(total * ratio) }];
      })
    : draft.items;
  if (phase !== "bought") return [];
  return [
    ...draft.items.filter(
      (item) =>
        amountToBuy(item, {
          ...draft.checks[item.key],
          bought: false,
          boughtQuantity: null,
        }) !== 0,
    ),
    ...draft.manual,
  ];
}

export function purchaseSummary(draft) {
  const items = bulkItems(draft, "bought");
  let marked = 0;
  let complete = 0;
  for (const item of items) {
    const check = draft.checks[item.key || item.id] || {};
    const hasPurchase =
      Boolean(check.bought) &&
      (item.id || check.boughtQuantity == null || check.boughtQuantity > 0);
    if (hasPurchase) marked++;
    if (hasPurchase && (item.id || itemReady(item, check))) complete++;
  }
  return {
    total: items.length,
    marked,
    complete,
    state: marked === 0 ? "none" : complete === items.length ? "all" : "some",
  };
}

export function allPurchaseChecks(draft) {
  return Object.fromEntries(
    bulkItems(draft, "bought").map((item) => {
      const key = item.key || item.id;
      const saved = draft.checks[key] || {};
      return [
        key,
        {
          bought: true,
          boughtQuantity:
            !item.id && saved.bought && itemReady(item, saved)
              ? (saved.boughtQuantity ?? null)
              : null,
        },
      ];
    }),
  );
}

export function bulkSelection(draft, phase) {
  const items = bulkItems(draft, phase);
  const quantityField = phase === "home" ? "homeQuantity" : "boughtQuantity";
  let manualCount = 0;
  let fullCount = 0;
  let selectedCount = 0;
  for (const item of items) {
    const check = draft.checks[item.key || item.id] || {};
    const quantity = check[quantityField];
    if (quantity != null) manualCount++;
    if (!check[phase]) continue;
    const full =
      phase === "home"
        ? item.checkOnly || quantity == null || quantity >= item.amount
        : item.id || itemReady(item, check);
    if (full) fullCount++;
    if (full || quantity > 0) selectedCount++;
  }
  return {
    items,
    manualCount,
    fullCount,
    checked: items.length > 0 && fullCount === items.length,
    indeterminate: selectedCount > 0 && fullCount !== items.length,
  };
}

function rebuildDraft(
  plan,
  recipes,
  ids,
  createId,
  previous = null,
  onlyKeys = null,
) {
  const entries = plan.entries.filter(
    (entry) =>
      ids.includes(entry.id) &&
      (!previous?.inventoryToday ||
        entry.date > previous.inventoryToday ||
        (entry.date === previous.inventoryToday &&
          !previous.cookedMealIds?.includes(entry.id))) &&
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
        const covered =
          plan.coverage?.[source.entryId]?.[
            source.checkOnly ? `check:${item.identity}` : item.key
          ];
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
    .filter(
      (item) =>
        (!onlyKeys || onlyKeys.includes(item.key)) &&
        (item.checkOnly
          ? item.sources.some((source) => source.outstandingBase > 0)
          : item.total > 1e-9),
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
    if (item.total > old.total + 1e-9) {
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
    stage: previous?.stage || "inventory",
    rollback: previous?.rollback || null,
    meals: needs,
    items,
    checks,
    manual: previous?.manual || [],
    comment: previous?.comment || "",
    ...(previous?.inventoryToday
      ? {
          inventoryToday: previous.inventoryToday,
          inventoryScope: previous.inventoryScope,
          cookedMealIds: previous.cookedMealIds || [],
          ...(previous.inventoryIngredientKeys ? { inventoryIngredientKeys: previous.inventoryIngredientKeys } : {}),
          ...(previous.inventoryMealIds ? { inventoryMealIds: previous.inventoryMealIds } : {}),
        }
      : {}),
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

export function checkValueConflict(serverValue, action) {
  if (!Object.hasOwn(action, "baseValue")) return false;
  return (
    JSON.stringify(serverValue ?? null) !== JSON.stringify(action.baseValue) &&
    JSON.stringify(serverValue ?? null) !== JSON.stringify(action.value)
  );
}

export function applyMealPlanAction(
  plan,
  action,
  recipes,
  createId = crypto.randomUUID,
  now = new Date().toISOString(),
) {
  requireValue(action && typeof action.type === "string", "Åtgärd saknas.");
  if (action.occurredAt != null) {
    requireValue(
      typeof action.occurredAt === "string" &&
        Number.isFinite(Date.parse(action.occurredAt)),
      "Ogiltig tidpunkt för ändringen.",
    );
    now = action.occurredAt;
  }
  if (mealActionNeedsRecipes(action.type))
    plan = migrateLegacyCoverage(plan, recipes);
  const { type, id } = action;
  const entry = plan.entries.find((item) => item.id === id);
  if (type === "privateIngredient") {
    const recipe = recipes.find(r => r.id === action.recipeId);
    requireValue(recipe, "Recept saknas.");
    const privateIngredients = { ...(plan.privateIngredients || {}) };
    const lines = [...(privateIngredients[recipe.id] || [])];
    if (action.operation === "remove") {
      requireValue(lines.some(line => line.id === action.id), "Ingrediensen saknas.");
      privateIngredients[recipe.id] = lines.filter(line => line.id !== action.id);
    } else {
      const name = String(action.name || "").trim();
      const quantity = Number(action.quantity);
      requireValue(action.operation === "add" && name.length > 0 && name.length <= 100 &&
        Number.isFinite(quantity) && quantity > 0 && quantity <= 10000 &&
        unitMeasure(action.unit), "Ange namn, positiv mängd och giltig enhet.");
      lines.push({ id: createId(), name, quantity, unit: action.unit });
      privateIngredients[recipe.id] = lines;
    }
    return { ...plan, privateIngredients };
  }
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
  if (type === "person") {
    const people = plan.people || [];
    const person = people.find((item) => item.id === action.id);
    if (action.operation === "add") {
      const name = String(action.name || "").trim();
      requireValue(
        name.length > 0 && name.length <= 80,
        "Ange ett namn med högst 80 tecken.",
      );
      requireValue(
        !people.some(
          (item) =>
            !item.archivedAt &&
            item.name.toLocaleLowerCase("sv-SE") ===
              name.toLocaleLowerCase("sv-SE"),
        ),
        "Personen finns redan.",
      );
      return {
        ...plan,
        people: [
          ...people,
          { id: createId(), name, createdAt: now, archivedAt: null },
        ],
      };
    }
    requireValue(person, "Personen saknas.");
    if (action.operation === "rename") {
      const name = String(action.name || "").trim();
      requireValue(
        name.length > 0 && name.length <= 80,
        "Ange ett namn med högst 80 tecken.",
      );
      requireValue(
        !people.some(
          (item) =>
            item.id !== person.id &&
            !item.archivedAt &&
            item.name.toLocaleLowerCase("sv-SE") ===
              name.toLocaleLowerCase("sv-SE"),
        ),
        "Personen finns redan.",
      );
      return {
        ...plan,
        people: people.map((item) =>
          item.id === person.id ? { ...item, name } : item,
        ),
      };
    }
    requireValue(
      ["archive", "restore"].includes(action.operation),
      "Okänd personåtgärd.",
    );
    return {
      ...plan,
      people: people.map((item) =>
        item.id === person.id
          ? { ...item, archivedAt: action.operation === "archive" ? now : null }
          : item,
      ),
    };
  }
  if (type === "rating") {
    requireValue(
      recipes.some((recipe) => recipe.id === action.recipeId),
      "Receptet saknas.",
    );
    requireValue(
      (plan.people || []).some(
        (person) => person.id === action.personId && !person.archivedAt,
      ),
      "Välj en aktiv person.",
    );
    requireValue(
      action.stars === null ||
        (Number.isInteger(action.stars) &&
          action.stars >= 1 &&
          action.stars <= 5),
      "Välj ett betyg mellan 1 och 5.",
    );
    requireValue(
      typeof action.comment === "string" && action.comment.length <= 2000,
      "Kommentaren är för lång.",
    );
    const ratings = plan.ratings || [];
    const previous = ratings.find(
      (item) =>
        item.recipeId === action.recipeId && item.personId === action.personId,
    );
    const remaining = ratings.filter((item) => item !== previous);
    const current =
      action.stars === null
        ? remaining
        : [
            ...remaining,
            {
              recipeId: action.recipeId,
              personId: action.personId,
              stars: action.stars,
              comment: action.comment.trim(),
              updatedAt: now,
            },
          ];
    return {
      ...plan,
      ratings: current,
      ratingHistory: previous
        ? [...(plan.ratingHistory || []), previous]
        : plan.ratingHistory || [],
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
    if (type === "add" && action.servings !== undefined)
      requireValue(Number.isInteger(action.servings) && action.servings >= 1 && action.servings <= 100, "Ange ett giltigt antal portioner.");
    const recipe = recipes.find((item) => item.id === recipeId);
    const created = {
      id: createId(),
      date: action.date,
      recipeId,
      servings:
        source?.servings ||
        action.servings ||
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
      ...(type === "replace"
        ? {
            bought: Object.fromEntries(
              Object.entries(plan.bought || {}).filter(([key]) => key !== id),
            ),
            coverage: Object.fromEntries(
              Object.entries(plan.coverage || {}).filter(([key]) => key !== id),
            ),
          }
        : {}),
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
    const requestedIds =
      action.mealIds ||
      shoppingScope(plan, needs, action.from, action.to).map(
        (entry) => entry.id,
      );
    const reinventoryIds = action.reinventoryMealIds || [];
    requireValue(
      Array.isArray(requestedIds) &&
        requestedIds.every((id) =>
          plan.entries.some((entry) => entry.id === id),
        ),
      "Välj giltiga måltider.",
    );
    requireValue(
      Array.isArray(reinventoryIds) &&
        reinventoryIds.every(
          (id) =>
            requestedIds.includes(id) &&
            plan.entries.some(
              (entry) => entry.id === id && isCovered(plan, needs, entry),
            ),
        ),
      "Välj färdighandlade måltider att inventera på nytt.",
    );
    requireValue(
      requestedIds.length > 0,
      "Det finns inga rätter kvar att handla för i perioden.",
    );
    const scoped = Boolean(action.reinventoryScope);
    const today = action.today || dateKey(new Date(now));
    requireValue(validDate(today), "Ogiltigt datum för inventeringen.");
    const from = action.from || today;
    const to = action.to || "9999-12-31";
    if (scoped) requireValue(validDate(from) && validDate(to) && from <= to,
      "Välj en giltig period för inventeringen.");
    const cooked = action.cookedMealIds ?? plan.cookedToday?.[today] ?? [];
    requireValue(
      Array.isArray(cooked) &&
        cooked.every((id) =>
          plan.entries.some((entry) => entry.id === id && entry.date === today),
        ),
      "Välj giltiga måltider för idag.",
    );
    const remaining = scoped
      ? plan.entries.filter(
          (entry) =>
            entry.date >= from && entry.date <= to &&
            (entry.date > today ||
            (entry.date === today && !cooked.includes(entry.id))),
        )
      : plan.entries;
    const scope = action.reinventoryScope || "selected";
    requireValue(
      ["selected", "all", "ingredient"].includes(scope),
      "Ogiltig inventering.",
    );
    const selected =
      scope === "all"
        ? remaining
        : remaining.filter((entry) => requestedIds.includes(entry.id));
    if (scoped)
      requireValue(
        selected.length > 0 && (!(action.from || action.to) ||
          requestedIds.every((id) => remaining.some((entry) => entry.id === id))),
        "Välj återstående måltider inom perioden.",
      );
    const selectedItems = shoppingList(
      recipes,
      selected.map((entry) => ({ ...entry, day: entry.date })),
    );
    const selectedKeys = new Set(selectedItems.map((item) => item.key));
    if (scope === "ingredient") {
      const ingredientKeys = action.ingredientKeys ?? (action.ingredientKey ? [action.ingredientKey] : []);
      requireValue(
        Array.isArray(ingredientKeys) && ingredientKeys.length > 0 &&
          ingredientKeys.every((key) => typeof key === "string" && selectedKeys.has(key)),
        "Välj ingredienser i de återstående måltiderna.",
      );
      selectedKeys.clear();
      for (const key of ingredientKeys) selectedKeys.add(key);
    }
    const allRemainingItems = shoppingList(
      recipes,
      remaining.map((entry) => ({ ...entry, day: entry.date })),
    );
    const affectedIds = new Set(selected.map((entry) => entry.id));
    const creditKeys = new Set(selectedKeys);
    for (const item of allRemainingItems)
      if (selectedKeys.has(item.key) && item.checkSources?.length)
        creditKeys.add(`check:${item.identity}`);
    for (const item of allRemainingItems)
      if (selectedKeys.has(item.key))
        for (const source of item.sources) affectedIds.add(source.entryId);
    const ids = scoped ? [...affectedIds] : requestedIds;
    const all = [
      ...new Set([
        ...(plan.draft && !action.replace
          ? Object.keys(plan.draft.meals).filter((id) => !cooked.includes(id))
          : []),
        ...ids,
      ]),
    ];
    const bought = { ...plan.bought };
    const coverage = { ...plan.coverage };
    const reinventoryRestore = {
      ...(plan.draft?.reinventoryRestore || {}),
    };
    for (const [id, credit] of Object.entries(reinventoryRestore)) {
      if (all.includes(id)) continue;
      if (credit.bought == null) delete bought[id];
      else bought[id] = credit.bought;
      if (credit.coverage == null) delete coverage[id];
      else coverage[id] = credit.coverage;
      delete reinventoryRestore[id];
    }
    for (const id of scoped ? ids : reinventoryIds) {
      if (!reinventoryRestore[id])
        reinventoryRestore[id] = {
          bought: bought[id] ?? null,
          coverage: coverage[id] ? structuredClone(coverage[id]) : null,
        };
      delete bought[id];
      const current = { ...(coverage[id] || {}) };
      const ownKeys =
        !scoped ||
        scope === "all" ||
        (scope === "selected" && requestedIds.includes(id))
          ? new Set(
              shoppingList(
                recipes,
                plan.entries
                  .filter((entry) => entry.id === id)
                  .map((entry) => ({ ...entry, day: entry.date })),
              ).flatMap((item) => [
                item.key,
                ...(item.checkSources?.length
                  ? [`check:${item.identity}`]
                  : []),
              ]),
            )
          : creditKeys;
      for (const key of ownKeys) delete current[key];
      coverage[id] = current;
    }
    const next = { ...plan, bought, coverage };
    const previous =
      scoped && plan.draft
        ? {
            ...plan.draft,
            checks: Object.fromEntries(
              Object.entries(plan.draft.checks).filter(
                ([key]) => !selectedKeys.has(key),
              ).map(([key, check]) => {
                const old = plan.draft.items.find((item) => item.key === key);
                if (!old || old.amount == null) return [key, check];
                return [key, {
                  ...check,
                  ...(check.home && check.homeQuantity == null ? { homeQuantity: old.amount } : {}),
                  ...(check.bought && check.boughtQuantity == null ? { boughtQuantity: old.amount } : {}),
                }];
              }),
            ),
          }
        : plan.draft;
    const draft = rebuildDraft(
      next,
      recipes,
      all,
      createId,
      previous,
      scoped && scope === "ingredient"
        ? [
            ...new Set([
              ...selectedKeys,
              ...(plan.draft?.items.map((item) => item.key) || []),
            ]),
          ]
        : null,
    );
    if (scoped && plan.draft) {
      const selectedIds = new Set(selected.map((entry) => entry.id));
      for (const key of selectedKeys) {
        const old = plan.draft.items.find((item) => item.key === key);
        const check = plan.draft.checks[key];
        if (!old || !check || old.amount == null) continue;
        const outsideBase = old.sources.filter((source) => !selectedIds.has(source.entryId))
          .reduce((sum, source) => sum + source.outstandingBase, 0);
        const outsideAmount = round(outsideBase * (old.total ? old.amount / old.total : 1));
        if (outsideAmount <= 0) continue;
        const home = Math.min(outsideAmount, (check.carriedHomeQuantity || 0) +
          (check.home ? (check.homeQuantity ?? old.amount) : 0));
        const bought = Math.min(Math.max(0, outsideAmount - home), (check.carriedBoughtQuantity || 0) +
          (check.bought ? (check.boughtQuantity ?? old.amount) : 0));
        if (home || bought) draft.checks[key] = {
          ...(draft.checks[key] || {}),
          carriedHomeQuantity: home,
          carriedBoughtQuantity: bought,
        };
      }
    }
    if (plan.draft?.stage === "shopping") {
      draft.rollback = structuredClone(plan.draft);
      draft.rollbackCredits = {
        bought: structuredClone(plan.bought),
        coverage: structuredClone(plan.coverage),
      };
    } else if (
      (reinventoryIds.length || scoped) &&
      plan.draft &&
      !plan.draft.rollback
    ) {
      draft.rollback = structuredClone(plan.draft);
      draft.rollbackCredits = {
        bought: structuredClone(plan.bought),
        coverage: structuredClone(plan.coverage),
      };
    } else if (plan.draft?.rollbackCredits) {
      draft.rollbackCredits = plan.draft.rollbackCredits;
    } else if (scoped ? ids.length : reinventoryIds.length) {
      draft.rollbackCredits = {
        bought: structuredClone(plan.bought),
        coverage: structuredClone(plan.coverage),
      };
    }
    if (Object.keys(reinventoryRestore).length)
      draft.reinventoryRestore = reinventoryRestore;
    if (scoped) {
      draft.inventoryScope = scope;
      draft.inventoryToday = today;
      draft.cookedMealIds = cooked;
    }
    if (scope === "ingredient") draft.inventoryIngredientKeys = [...selectedKeys];
    else delete draft.inventoryIngredientKeys;
    if (scoped) draft.inventoryMealIds = selected.map((entry) => entry.id);
    else delete draft.inventoryMealIds;
    draft.stage = "inventory";
    requireValue(
      draft.items.length || draft.manual.length,
      "Det finns inget kvar att handla för.",
    );
    return {
      ...next,
      ...(scoped || action.cookedMealIds != null
        ? { cookedToday: { ...(plan.cookedToday || {}), [today]: cooked } }
        : {}),
      draft,
    };
  }
  if (type === "finalizeInventory") {
    requireValue(plan.draft && id === plan.draft.id, "Inventeringen saknas.");
    requireValue(
      plan.draft.stage !== "shopping",
      "Inventeringen är redan slutförd.",
    );
    requireValue(
      draftMatches(plan, mealNeeds(recipes, plan.entries)),
      "Måltiderna eller recepten har ändrats. Uppdatera listan först.",
    );
    return {
      ...plan,
      draft: {
        ...plan.draft,
        stage: "shopping",
        rollback: null,
        rollbackCredits: null,
        reinventoryRestore: null,
      },
    };
  }
  if (type === "reopenInventory") {
    requireValue(plan.draft && id === plan.draft.id, "Inköpslistan saknas.");
    requireValue(plan.draft.stage === "shopping", "Inventeringen pågår redan.");
    const checks = { ...plan.draft.checks };
    for (const item of plan.draft.items) {
      const check = checks[item.key];
      if (check?.bought && check.boughtQuantity == null && !item.checkOnly)
        checks[item.key] = {
          ...check,
          boughtQuantity: amountToBuy(item, { ...check, bought: false }),
        };
    }
    return {
      ...plan,
      draft: {
        ...plan.draft,
        stage: "inventory",
        rollback: structuredClone(plan.draft),
        checks,
      },
    };
  }
  if (type === "cancelInventory") {
    requireValue(plan.draft && id === plan.draft.id, "Inventeringen saknas.");
    requireValue(
      plan.draft.stage !== "shopping",
      "Avbryt inköpsplaneringen i stället.",
    );
    const bought = plan.draft.rollbackCredits?.bought || { ...plan.bought };
    const coverage = plan.draft.rollbackCredits?.coverage || {
      ...plan.coverage,
    };
    if (!plan.draft.rollbackCredits)
      for (const [id, credit] of Object.entries(
        plan.draft.reinventoryRestore || {},
      )) {
        if (credit.bought == null) delete bought[id];
        else bought[id] = credit.bought;
        if (credit.coverage == null) delete coverage[id];
        else coverage[id] = credit.coverage;
      }
    return {
      ...plan,
      bought,
      coverage,
      draft: plan.draft.rollback || null,
    };
  }
  requireValue(
    plan.draft && id === plan.draft.id,
    "Inköpslistan är inte längre öppen.",
  );
  let draft = plan.draft;
  if (type === "discard") {
    return { ...plan, draft: null };
  }
  if (type === "bulk") {
    requireValue(
      ["all", "none", "invert"].includes(action.mode),
      "Ogiltigt val.",
    );
    requireValue(
      action.phase == null || ["home", "bought"].includes(action.phase),
      "Ogiltigt steg.",
    );
    requireValue(
      action.preserveQuantities == null ||
        typeof action.preserveQuantities === "boolean",
      "Ogiltigt val för manuella mängder.",
    );
    const checks = { ...draft.checks };
    const targets = action.phase
      ? bulkItems(draft, action.phase)
      : [...draft.items, ...draft.manual];
    const quantityField =
      action.phase === "home" ? "homeQuantity" : "boughtQuantity";
    const checkField = action.phase === "home" ? "home" : "bought";
    for (const item of targets) {
      const key = item.key || item.id;
      const before = checks[key] || {};
      if (action.preserveQuantities && before[quantityField] != null) continue;
      checks[key] = {
        ...before,
        [checkField]:
          action.mode === "all"
            ? true
            : action.mode === "none"
              ? false
              : !before[checkField],
        [quantityField]: null,
      };
      if (action.phase === "home" && checks[key].home && item.amount != null) {
        const full = draft.items.find((row) => row.key === key);
        if (full && full.amount > item.amount + 1e-9) checks[key].homeQuantity = item.amount;
      }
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
    if (action.field === "home" && action.value && change.homeQuantity == null) {
      const scoped = bulkItems(draft, "home").find((row) => row.key === action.key);
      if (scoped && item.amount > scoped.amount + 1e-9) change.homeQuantity = scoped.amount;
    }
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
    requireValue(draft.stage === "shopping", "Slutför inventeringen först.");
    if (action.confirmationChecks) {
      requireValue(
        action.confirmationChecks &&
          typeof action.confirmationChecks === "object" &&
          !Array.isArray(action.confirmationChecks),
        "Ogiltiga inköpsmarkeringar.",
      );
      const available = new Set([
        ...draft.items.map((item) => item.key),
        ...draft.manual.map((item) => item.id),
      ]);
      const checks = { ...draft.checks };
      for (const [key, value] of Object.entries(action.confirmationChecks)) {
        requireValue(available.has(key), "Varan saknas i listan.");
        requireValue(
          typeof value?.bought === "boolean" &&
            (value.boughtQuantity == null || nonnegative(value.boughtQuantity)),
          "Ogiltig inköpsmängd.",
        );
        checks[key] = {
          ...checks[key],
          bought: value.bought,
          boughtQuantity: value.bought ? (value.boughtQuantity ?? null) : null,
        };
      }
      draft = { ...draft, checks };
    }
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
      const home = (check.home
        ? check.homeQuantity == null
          ? item.total
          : Math.min(item.total, quantityInBase(check.homeQuantity, item.unit))
        : 0) + quantityInBase(check.carriedHomeQuantity || 0, item.unit);
      const bought = (check.bought
        ? check.boughtQuantity == null
          ? Math.max(0, item.total - home - quantityInBase(check.carriedBoughtQuantity || 0, item.unit))
          : quantityInBase(check.boughtQuantity, item.unit)
        : 0) + quantityInBase(check.carriedBoughtQuantity || 0, item.unit);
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
          Number(draft.inventoryMealIds?.includes(a.entryId)) - Number(draft.inventoryMealIds?.includes(b.entryId)) ||
          a.day.localeCompare(b.day) || a.entryId.localeCompare(b.entryId),
      )) {
        if (source.checkOnly && !item.checkOnly) {
          if (itemReady(item, check)) {
            const record = (coverage[source.entryId] ||= {});
            record[`check:${item.identity}`] = { checked: true };
          }
          continue;
        }
        // A check-only purchase confirms the ingredient for every meal that
        // needs it. It is not a single unit to distribute between meals.
        const allocation = item.checkOnly
          ? available > 0 ? source.outstandingBase : 0
          : Math.min(available, source.outstandingBase);
        if (!item.checkOnly)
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
    next.draft.stage = "shopping";
    next.draft.rollback = null;
    if (!next.draft.items.length && !manual.length) next.draft = null;
    return next;
  }
  fail("Okänd åtgärd.");
}
