import React, {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, Coins, Copy, Ellipsis, Share2 } from "lucide-react";
import {
  applyMealPlanAction,
  allPurchaseChecks,
  amountToBuy,
  asDate,
  bulkSelection,
  cardRecipeId,
  checkValueConflict,
  dateKey,
  draftMatches,
  enteredCardRecipeId,
  resolvedCardRecipeId,
  isCovered,
  inventoryCandidates,
  itemReady,
  mealNeeds,
  purchaseSummary,
  shiftDate,
  weekStart,
} from "../shared/meal-plan.js";
import {
  applyIngredientChoice,
  formatAmount,
  packagesToBuy,
  shoppingList,
} from "../shared/shopping-list.js";
import { grammaticalUnit } from "../shared/ingredient-label.js";
import {
  shareShoppingListText,
  shoppingListText,
  shoppingListCsv,
} from "../shared/shopping-export.js";
import { currentRecipes } from "../shared/recipe-status.js";
import MealChoices from "./MealChoices.jsx";
import RecipeImageLightbox from "./RecipeImageLightbox.jsx";
import UiIcon from "./UiIcon.jsx";
import QrScanButton from "./QrScanButton.jsx";
import { displayImageStyle, recipeImageUrl } from "./recipe-display-image.js";
import {
  beginSync,
  clearSyncError,
  setLocalPending,
  setServerOnline,
} from "./sync-state.js";
import {
  readOfflineData,
  readPendingActions,
  saveOfflineData,
  savePendingActions,
} from "./offline-data.js";
import { newestPendingQueue } from "./pending-queue.js";
import { supportsTextShare } from "./share-capability.js";
import { publishMealPlan } from "./meal-plan-actions.js";
import { localQueueKey, mealPlanUrl } from "./household-context.js";
import { planCost, roundedKronor } from "../shared/pricing.js";

const CardScanner = lazy(() => import("./CardScanner.jsx"));
const shortDate = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
});
const fullDate = new Intl.DateTimeFormat("sv-SE", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const experienceDate = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const weekday = new Intl.DateTimeFormat("sv-SE", { weekday: "short" });
const monthTitle = new Intl.DateTimeFormat("sv-SE", {
  month: "long",
  year: "numeric",
});
const costDate = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const costMonth = new Intl.DateTimeFormat("sv-SE", { month: "long" });
function costRangeLabel(from, to) {
  const first = asDate(from),
    last = asDate(to);
  if (
    first.getFullYear() === last.getFullYear() &&
    first.getMonth() === last.getMonth()
  )
    return `${first.getDate()}–${last.getDate()} ${costMonth.format(last)} ${last.getFullYear()}`;
  return `${costDate.format(first)}–${costDate.format(last)}`;
}
const monthStart = (value) => `${value.slice(0, 7)}-01`;
const compactRecipeName = (recipe, fallback) =>
  recipe?.shortName?.trim() || recipe?.name || fallback;
const sameValue = (left, right) =>
  JSON.stringify(left) === JSON.stringify(right);
function actionDependency(plan, action) {
  const entry = plan.entries.find((item) => item.id === action.id) || null;
  const draft = plan.draft;
  if (action.type === "settings")
    return { servings: plan.settings?.servings ?? null };
  if (action.type === "recipeNote")
    return { note: plan.recipeNotes?.[action.recipeId] || "" };
  if (action.type === "person")
    return {
      person: (plan.people || []).find((item) => item.id === action.id) || null,
    };
  if (action.type === "rating")
    return {
      person:
        (plan.people || []).find((item) => item.id === action.personId)
          ?.archivedAt || null,
      rating:
        (plan.ratings || []).find(
          (item) =>
            item.recipeId === action.recipeId &&
            item.personId === action.personId,
        ) || null,
    };
  if (
    ["add", "copy", "edit", "replace", "remove", "swap", "experience"].includes(
      action.type,
    )
  )
    return {
      entry: action.type === "add" ? null : entry,
      servings:
        action.type === "add" ? (plan.settings?.servings ?? null) : null,
      other:
        action.type === "swap"
          ? plan.entries.find((item) => item.id === action.otherId) || null
          : null,
    };
  if (action.type === "generate")
    return {
      entries: plan.entries,
      draft,
      bought: plan.bought,
      coverage: plan.coverage,
    };
  if (action.type === "check")
    return {
      draftId: draft?.id ?? null,
      value: draft?.checks?.[action.key]?.[action.field] ?? null,
    };
  if (action.type === "manual")
    return {
      draftId: draft?.id ?? null,
      stage: draft?.stage ?? null,
      row: draft?.manual.find((item) => item.id === action.key) || null,
    };
  if (action.type === "comment")
    return { draftId: draft?.id ?? null, comment: draft?.comment || "" };
  return { draft };
}
const shiftMonth = (value, amount) => {
  const date = asDate(monthStart(value));
  date.setMonth(date.getMonth() + amount);
  return dateKey(date);
};
const monthDays = (value) => {
  const first = monthStart(value);
  const end = shiftDate(shiftMonth(first, 1), -1);
  return Array.from({ length: asDate(end).getDate() }, (_, index) =>
    shiftDate(first, index),
  );
};
const calendarNavigation = {
  date: null,
  anchor: null,
  months: 1,
  mode: "overview",
  overviewScroll: 0,
  overviewSignal: null,
};
const mealStatus = (plan, needs, draft, entry) =>
  isCovered(plan, needs, entry)
    ? "done"
    : draft?.meals[entry.id]
      ? "pending"
      : "planned";
const statusText = {
  done: "Färdighandlad",
  pending: "Inköp väntar",
  planned: "Planerad, ännu inte inventerad",
};
function StatusIcon({ status }) {
  if (status === "planned") return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {status === "done" ? (
        <path d="m4 12 5 5L20 6" />
      ) : (
        <>
          <circle cx="8" cy="21" r="1" />
          <circle cx="19" cy="21" r="1" />
          <path d="M2 2h2l2.4 11.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6L21.5 6H5" />
        </>
      )}
    </svg>
  );
}
const rangeLabel = (from, to) =>
  experienceDate.formatRange(asDate(from), asDate(to));
const mealCount = (count) => `${count} ${count === 1 ? "rätt" : "rätter"}`;
const selectionPeriod = (entries) => {
  if (!entries.length) return "";
  const dates = entries.map((entry) => entry.date).sort();
  return experienceDate.formatRange(asDate(dates[0]), asDate(dates.at(-1)));
};
const quantityText = (amount, unit) =>
  `${formatAmount(amount)} ${grammaticalUnit(unit, amount)}`.trim();
const validSwedishDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(asDate(value)) === value;

function SwedishDateInput({ value, onChange, ...props }) {
  const [text, setText] = useState(value);
  const inputRef = useRef(null);
  useEffect(() => {
    setText(value);
    inputRef.current?.setCustomValidity("");
  }, [value]);
  return (
    <input
      ref={inputRef}
      {...props}
      type="text"
      inputMode="numeric"
      pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}"
      title="Ange datum som ÅÅÅÅ-MM-DD, till exempel 2026-12-04"
      placeholder="ÅÅÅÅ-MM-DD"
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const valid = validSwedishDate(next);
        event.target.setCustomValidity(
          valid ? "" : "Ange ett giltigt datum som ÅÅÅÅ-MM-DD.",
        );
        if (valid) onChange(next);
      }}
    />
  );
}

function QuickMealCard({ entry, recipe, recipes, allEntries, send, onOpenRecipe, pending }) {
  const [servings, setServings] = useState(String(entry.servings));
  const [servingError, setServingError] = useState("");
  const [moveDate, setMoveDate] = useState(entry.date);
  const [comment, setComment] = useState(entry.comment || "");
  const [action, setAction] = useState("");
  const menu = useRef(null);
  const card = useRef(null);
  useEffect(() => setServings(String(entry.servings)), [entry.servings]);
  useEffect(() => setComment(entry.comment || ""), [entry.comment]);
  useEffect(() => {
    const close = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown" && card.current?.contains(event.target)) return;
      menu.current?.removeAttribute("open");
      setAction("");
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("popstate", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("popstate", close);
    };
  }, []);
  const saveServings = () => {
    const value = Number(servings);
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      setServings(String(entry.servings));
      setServingError("Ange ett heltal mellan 1 och 100.");
      return;
    }
    setServingError("");
    if (value !== entry.servings) void send({ type: "edit", id: entry.id, change: { servings: value } });
  };
  const closeMenu = () => { menu.current?.removeAttribute("open"); setAction(""); };
  const choose = (next) => {
    setAction((current) => current === next ? "" : next);
    menu.current?.removeAttribute("open");
  };
  return (
    <article className="meal-quick-card" ref={card}>
      <div className="meal-quick-card-main">
        <button type="button" className="meal-quick-recipe" onClick={() => onOpenRecipe(entry)}>
          <strong>{recipe?.name || entry.recipeId}</strong><small>{entry.recipeId} · Visa recept</small>
        </button>
        <label className="meal-quick-servings">Portioner
          <input type="number" min="1" max="100" step="1" required value={servings}
            onChange={(event) => { setServings(event.target.value); setServingError(""); }} onBlur={saveServings}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
        </label>
        <details ref={menu} className="meal-day-menu meal-quick-menu" onToggle={(event) => {
          const current = event.currentTarget;
          if (!current.open) { current.classList.remove("meal-menu-up"); return; }
          document.querySelectorAll(".meal-quick-menu[open]").forEach((other) => { if (other !== current) other.removeAttribute("open"); });
          const popup = current.querySelector(":scope > div");
          const bottomNav = document.querySelector(".primary-nav");
          const visibleBottom = bottomNav?.getBoundingClientRect().top || window.innerHeight;
          const spaceBelow = visibleBottom - current.getBoundingClientRect().bottom;
          const spaceAbove = current.getBoundingClientRect().top;
          current.classList.toggle("meal-menu-up", popup && spaceBelow < popup.offsetHeight && spaceAbove > spaceBelow);
        }}>
          <summary aria-label={`Fler åtgärder för ${recipe?.name || entry.recipeId}`}><Ellipsis size={19} aria-hidden="true" /></summary>
          <div>
            <button type="button" onClick={() => choose("move")}>Flytta till annan dag</button>
            <button type="button" onClick={() => { void send({ type: "copy", id: entry.id, date: entry.date }, "Rätten kopierades utan inköpsstatus."); closeMenu(); }}>Kopiera</button>
            <button type="button" onClick={() => choose("swap")}>Byt plats</button>
            <button type="button" onClick={() => choose("replace")}>Byt recept</button>
            <button type="button" onClick={() => choose("choices")}>Ingredienser för tillfället</button>
            <button type="button" onClick={() => choose("comment")}>Kommentar för tillfället</button>
            <button type="button" onClick={() => {
              if (!pending || window.confirm("Rätten ingår i en aktiv inventering eller inköpslista. Ta bort från dagen?"))
                void send({ type: "remove", id: entry.id }, "Rätten togs bort från dagen.");
              closeMenu();
            }}>Ta bort från dagen</button>
          </div>
        </details>
      </div>
      {servingError && <small className="notice" role="alert">{servingError}</small>}
      {action === "move" && <form className="meal-quick-action" onSubmit={(event) => { event.preventDefault(); void send({ type: "edit", id: entry.id, change: { date: moveDate } }); closeMenu(); }}>
        <label>Flytta till <input type="date" required value={moveDate} onChange={(event) => setMoveDate(event.target.value)} /></label>
        <button className="secondary" disabled={moveDate === entry.date}>Flytta</button>
      </form>}
      {action === "swap" && <label className="meal-quick-action">Byt plats med
        <select value="" onChange={(event) => { if (event.target.value) void send({ type: "swap", id: entry.id, otherId: event.target.value }); closeMenu(); }}>
          <option value="">Välj rätt</option>{allEntries.filter((item) => item.id !== entry.id).map((item) => <option key={item.id} value={item.id}>{item.date} · {recipes.find((r) => r.id === item.recipeId)?.name || item.recipeId}</option>)}
        </select>
      </label>}
      {action === "replace" && <label className="meal-quick-action">Byt recept
        <select value={entry.recipeId} onChange={(event) => { void send({ type: "replace", id: entry.id, recipeId: event.target.value }); closeMenu(); }}>
          {currentRecipes(recipes).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {action === "choices" && recipe && <div className="meal-quick-action"><MealChoices entry={entry} recipe={recipe} updateChoice={(index, patch) => void send({ type: "edit", id: entry.id, change: { choices: applyIngredientChoice(entry, recipe, index, patch).choices } })} /></div>}
      {action === "comment" && <form className="meal-quick-action" onSubmit={(event) => { event.preventDefault(); void send({ type: "edit", id: entry.id, change: { comment: comment.trim() } }); closeMenu(); }}>
        <label>Kommentar <textarea rows="2" maxLength="2000" value={comment} onChange={(event) => setComment(event.target.value)} /></label>
        <button className="secondary" disabled={comment.trim() === (entry.comment || "")}>Spara kommentar</button>
      </form>}
    </article>
  );
}

function MealEntry({
  entry,
  recipe,
  covered,
  pending,
  send,
  allEntries,
  recipes,
  experiences,
  recipeNote,
  onReinventory,
}) {
  const [comment, setComment] = useState(entry.comment);
  const [date, setDate] = useState(entry.date);
  const [servings, setServings] = useState(entry.servings);
  const [note, setNote] = useState(recipeNote || "");
  useEffect(() => setComment(entry.comment), [entry.comment]);
  useEffect(() => setDate(entry.date), [entry.date]);
  useEffect(() => setServings(entry.servings), [entry.servings]);
  useEffect(() => setNote(recipeNote || ""), [recipeNote]);
  const edit = (change) => send({ type: "edit", id: entry.id, change });
  const savedNotePreview = (recipeNote || "").replace(/\s+/g, " ").trim();
  const recipeExperiences = experiences.filter(
    (item) => item.recipeId === entry.recipeId,
  );
  const latestExperience = recipeExperiences[0];
  return (
    <article className="weekly-meal meal-entry" id={`meal-entry-${entry.id}`}>
      <div className="weekly-meal-head">
        <div>
          <strong>{recipe?.name || "Recept saknas"}</strong>
          <span>
            {entry.recipeId} · {entry.servings} port. ·{" "}
            {covered
              ? "Färdighandlad"
              : pending
                ? "Inköp väntar"
                : "Planerad, inte färdighandlad"}
          </span>
        </div>
      </div>
      {covered && onReinventory && (
        <button
          type="button"
          className="secondary meal-reinventory-link"
          onClick={() => onReinventory(entry.id)}
        >
          Inventera på nytt
        </button>
      )}
      <form
        className="meal-comment"
        onSubmit={(event) => {
          event.preventDefault();
          edit({ comment: comment.trim() });
        }}
      >
        <label className="field">
          <span>Kommentar</span>
          <textarea
            rows="2"
            maxLength="2000"
            value={comment}
            placeholder="Skriv en kommentar till tillfället"
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        {comment !== entry.comment && (
          <button className="secondary">Spara kommentar</button>
        )}
      </form>
      <details className="weekly-choices">
        <summary className="meal-summary">
          <span className="meal-summary-heading">
            <span className="meal-summary-title">Datum och portioner</span>
            <span className="meal-summary-count">{entry.servings} port.</span>
          </span>
        </summary>
        <form
          className="meal-actions meal-entry-edit"
          onSubmit={(event) => {
            event.preventDefault();
            edit({ date, servings: Number(servings) });
          }}
        >
          <label className="field">
            <span>Datum</span>
            <SwedishDateInput required value={date} onChange={setDate} />
          </label>
          <label className="field">
            <span>Portioner</span>
            <input
              type="number"
              required
              min="1"
              max="100"
              step="1"
              value={servings}
              onChange={(event) => setServings(event.target.value)}
            />
          </label>
          <button
            className="secondary"
            disabled={
              date === entry.date && Number(servings) === entry.servings
            }
          >
            Spara
          </button>
        </form>
        <button
          type="button"
          className="secondary"
          onClick={() =>
            send(
              { type: "copy", id: entry.id, date },
              "Rätten kopierades utan inköpsstatus.",
            )
          }
        >
          Kopiera
        </button>
        <label className="field">
          <span>Byt plats med</span>
          <select
            value=""
            onChange={(event) =>
              event.target.value &&
              send({ type: "swap", id: entry.id, otherId: event.target.value })
            }
          >
            <option value="">Välj rätt</option>
            {allEntries
              .filter((item) => item.id !== entry.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.date} ·{" "}
                  {recipes.find((recipe) => recipe.id === item.recipeId)?.name}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>Byt recept</span>
          <select
            value={entry.recipeId}
            onChange={(event) =>
              send({
                type: "replace",
                id: entry.id,
                recipeId: event.target.value,
              })
            }
          >
            {currentRecipes(recipes).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            if (window.confirm("Ta bort det här tillfället?"))
              send({ type: "remove", id: entry.id });
          }}
        >
          Ta bort från dagen
        </button>
      </details>
      {recipe && (
        <MealChoices
          entry={entry}
          recipe={recipe}
          updateChoice={(index, patch) =>
            edit({
              choices: applyIngredientChoice(entry, recipe, index, patch)
                .choices,
            })
          }
        />
      )}
      <details className="weekly-choices">
        <summary className="meal-summary">
          <span className="meal-summary-heading">
            <span className="meal-summary-title">
              Permanent receptanteckning
            </span>
            {savedNotePreview && (
              <span className="meal-summary-preview">{savedNotePreview}</span>
            )}
          </span>
        </summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send({ type: "recipeNote", recipeId: entry.recipeId, text: note });
          }}
        >
          <label className="field">
            <span>Anteckning för alla tillfällen</span>
            <textarea
              rows="2"
              maxLength="2000"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button className="secondary" disabled={note === (recipeNote || "")}>
            Spara receptanteckning
          </button>
        </form>
      </details>
      <details className="weekly-choices">
        <summary className="meal-summary">
          <span className="meal-summary-heading">
            <span className="meal-summary-title">Erfarenheter av rätten</span>
            {latestExperience && (
              <span className="meal-summary-preview">
                {experienceDate.format(asDate(latestExperience.date))} ·{" "}
                {latestExperience.text.replace(/\s+/g, " ").trim()}
              </span>
            )}
            <span className="meal-summary-count">
              {recipeExperiences.length} st
            </span>
          </span>
        </summary>
        <ul>
          {recipeExperiences.map((item) => (
            <li key={item.id}>
              {item.date}: {item.text}
            </li>
          ))}
        </ul>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = event.currentTarget.elements.experience.value;
            send({ type: "experience", id: entry.id, text });
            event.currentTarget.reset();
          }}
        >
          <label className="field">
            <span>Ny erfarenhet efter tillagning</span>
            <textarea name="experience" rows="2" maxLength="2000" />
          </label>
          <button className="secondary">Spara erfarenhet</button>
        </form>
      </details>
    </article>
  );
}

function ReinventoryChoices({ entries, recipes, selected, onToggle, action }) {
  if (!entries.length) return null;
  return (
    <details className="weekly-choices meal-reinventory">
      <summary>
        Inventera på nytt
        {selected.length ? ` · ${mealCount(selected.length)} valda` : ""}
      </summary>
      <p>
        Välj färdighandlade måltider. Gemensamma varor räknas för alla
        återstående rätter.
      </p>
      <div className="meal-reinventory-list">
        {entries.map((entry) => (
          <label key={entry.id}>
            <input
              type="checkbox"
              checked={selected.includes(entry.id)}
              onChange={() => onToggle(entry.id)}
            />
            <span>
              <small>{experienceDate.format(asDate(entry.date))}</small>
              <strong>
                {recipes.find((recipe) => recipe.id === entry.recipeId)?.name ||
                  entry.recipeId}
              </strong>
              <small>{entry.servings} port.</small>
            </span>
          </label>
        ))}
      </div>
      {action}
    </details>
  );
}

function DraftMealEditor({
  draft,
  entries,
  pending,
  shortcuts,
  coveredEntries,
  preselectedReinventory,
  recipes,
  send,
  close,
}) {
  const pendingIds = new Set(pending.map((entry) => entry.id));
  const candidates = entries
    .filter((entry) => draft.meals[entry.id] || pendingIds.has(entry.id))
    .sort((a, b) => a.date.localeCompare(b.date));
  const [selected, setSelected] = useState(() => Object.keys(draft.meals));
  const [reinventorySelected, setReinventorySelected] = useState(() =>
    preselectedReinventory.filter((id) =>
      coveredEntries.some((entry) => entry.id === id),
    ),
  );
  const [servings, setServings] = useState(() =>
    Object.fromEntries(candidates.map((entry) => [entry.id, entry.servings])),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function save(event) {
    event.preventDefault();
    if (!selected.length && !reinventorySelected.length) {
      setError("Välj minst en måltid, eller avbryt inventeringen.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      for (const entry of candidates.filter((item) =>
        selected.includes(item.id),
      )) {
        const count = Number(servings[entry.id]);
        if (!Number.isInteger(count) || count < 1 || count > 100) {
          setError("Ange mellan 1 och 100 portioner.");
          return;
        }
        if (
          count !== entry.servings &&
          !(await send({
            type: "edit",
            id: entry.id,
            change: { servings: count },
          }))
        )
          return;
      }
      if (
        await send({
          type: "generate",
          mealIds: [...selected, ...reinventorySelected],
          reinventoryMealIds: reinventorySelected,
          replace: true,
        })
      )
        close();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="meal-draft-editor">
      <p>Välj måltiderna som ska ingå och ändra portionsantal vid behov.</p>
      {pending.length > 0 && (
        <div
          className="meal-draft-quick-options"
          aria-label="Lägg till planerade rätter"
        >
          <p>{mealCount(pending.length)} till kan läggas till.</p>
          <div>
            {[
              { id: "all", label: "Alla planerade rätter", entries: pending },
              ...shortcuts,
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                className="secondary"
                disabled={submitting}
                onClick={() =>
                  setSelected((current) => [
                    ...new Set([
                      ...current,
                      ...option.entries.map((entry) => entry.id),
                    ]),
                  ])
                }
              >
                {option.label} · {mealCount(option.entries.length)}
                <small>{selectionPeriod(option.entries)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <ReinventoryChoices
        entries={coveredEntries}
        recipes={recipes}
        selected={reinventorySelected}
        onToggle={(id) =>
          setReinventorySelected((current) =>
            current.includes(id)
              ? current.filter((value) => value !== id)
              : [...current, id],
          )
        }
      />
      <form onSubmit={save}>
        <div className="meal-draft-editor-list">
          {candidates.map((entry) => (
            <div className="meal-draft-editor-row" key={entry.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(entry.id)}
                  disabled={submitting}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? [...current, entry.id]
                        : current.filter((id) => id !== entry.id),
                    )
                  }
                />
                <span>
                  <small>{experienceDate.format(asDate(entry.date))}</small>
                  <strong>
                    {recipes.find((recipe) => recipe.id === entry.recipeId)
                      ?.name || entry.recipeId}
                  </strong>
                </span>
              </label>
              <label className="meal-draft-editor-servings">
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  aria-label={`Portioner för ${recipes.find((recipe) => recipe.id === entry.recipeId)?.name || entry.recipeId}`}
                  disabled={submitting || !selected.includes(entry.id)}
                  value={servings[entry.id]}
                  onChange={(event) =>
                    setServings((current) => ({
                      ...current,
                      [entry.id]: event.target.value,
                    }))
                  }
                />
                <span>port.</span>
              </label>
            </div>
          ))}
        </div>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="meal-actions">
          <button
            type="submit"
            className="primary"
            disabled={
              submitting || (!selected.length && !reinventorySelected.length)
            }
          >
            Spara och fortsätt inventera
          </button>
          <button
            type="button"
            className="secondary"
            disabled={submitting}
            onClick={close}
          >
            Tillbaka utan ändringar
          </button>
        </div>
      </form>
    </section>
  );
}

function ShoppingItem({ item, check, setCheck, phase }) {
  const field = phase === "home" ? "homeQuantity" : "boughtQuantity";
  const checked = Boolean(check[phase]);
  const [quantity, setQuantity] = useState(check[field] ?? "");
  const [quantityFocused, setQuantityFocused] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  useEffect(() => {
    if (!quantityFocused) setQuantity(check[field] ?? "");
  }, [check[field], quantityFocused]);
  const rawQuantity = String(quantity).trim();
  const exactQuantity = /^\d+(?:[,.]\d+)?$/.test(rawQuantity)
    ? Number(rawQuantity.replace(",", "."))
    : null;
  const previewCheck =
    checked && (!rawQuantity || exactQuantity !== null)
      ? { ...check, [field]: rawQuantity ? exactQuantity : null }
      : check;
  const remaining = amountToBuy(item, previewCheck);
  const purchaseNeed = amountToBuy(item, {
    ...check,
    bought: false,
    boughtQuantity: null,
  });
  const homeRemaining = amountToBuy(item, {
    ...previewCheck,
    bought: false,
    boughtQuantity: null,
  });
  const zeroQuantity = checked && previewCheck[field] === 0;
  const partial =
    checked &&
    !item.checkOnly &&
    !zeroQuantity &&
    (phase === "home" ? homeRemaining > 0 : remaining > 0);
  const visuallyChecked = checked && !zeroQuantity;
  const packages = remaining > 0 ? packagesToBuy(item, remaining) : null;
  const targetAmount = phase === "home" ? item.amount : purchaseNeed;
  const targetText = quantityText(targetAmount, item.unit);
  const quantityPlaceholder = `Minst ${formatAmount(targetAmount)}`;
  const commitQuantity = () => {
    if (!rawQuantity) {
      if (check[field] != null) setCheck(field, null);
      return;
    }
    if (exactQuantity !== null) {
      if (exactQuantity !== check[field]) setCheck(field, exactQuantity);
    } else setQuantity(check[field] ?? "");
  };
  return (
    <article className="weekly-shopping-item meal-shopping-item">
      <div className={`meal-item-row${sourcesOpen ? " is-expanded" : ""}`}>
        <label className="meal-item-name" title={item.name}>
          <input
            type="checkbox"
            checked={visuallyChecked}
            ref={(node) => {
              if (node) node.indeterminate = partial;
            }}
            aria-checked={partial ? "mixed" : visuallyChecked}
            onChange={(event) => {
              if (partial || zeroQuantity) {
                setQuantity("");
                setCheck(field, null);
              } else setCheck(phase, event.target.checked);
            }}
            aria-label={`${phase === "home" ? "Finns hemma" : "Köpt"}: ${item.name}`}
          />
          <strong>{item.name}</strong>
        </label>
        <div className="meal-item-amount">
          {checked && !item.checkOnly ? (
            <label className="meal-inline-quantity">
              <span className="sr-only">
                Exakt mängd {phase === "home" ? "hemma" : "köpt"}
              </span>
              <input
                inputMode="decimal"
                size={quantityPlaceholder.length}
                value={quantity}
                placeholder={quantityPlaceholder}
                onFocus={() => setQuantityFocused(true)}
                onChange={(event) => setQuantity(event.target.value)}
                onBlur={() => {
                  setQuantityFocused(false);
                  commitQuantity();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
              <span
                className="meal-inline-suffix"
                title={rawQuantity ? `/ ${targetText}` : item.unit}
              >
                {rawQuantity ? `/ ${targetText}` : item.unit}
              </span>
            </label>
          ) : (
            <span
              className="meal-item-need"
              title={item.checkOnly ? "Efter behov" : targetText}
            >
              {item.checkOnly ? "Efter behov" : targetText}
            </span>
          )}
        </div>
        <button
          type="button"
          className="meal-source-toggle"
          aria-label={`Visa rätter för ${item.name}`}
          aria-expanded={sourcesOpen}
          onClick={() => setSourcesOpen((open) => !open)}
        >
          <UiIcon name={sourcesOpen ? "down" : "right"} />
        </button>
      </div>
      {check.needsReview && (
        <small className="meal-item-review">
          Kontrollera den ökade mängden hemma.
        </small>
      )}
      {sourcesOpen && (
        <div className="meal-sources">
          {phase === "home" && checked && homeRemaining > 0 && (
            <p>{quantityText(homeRemaining, item.unit)} kvar att handla</p>
          )}
          {phase === "bought" && (
            <p>
              {remaining === 0
                ? "Klart"
                : remaining === null
                  ? "Kontrollera"
                  : `${quantityText(remaining, item.unit)} kvar${packages ? ` · ${packages.count} × ${packages.size}` : ""}`}
            </p>
          )}
          <strong>
            Totalt behov:{" "}
            {item.checkOnly
              ? "efter behov"
              : quantityText(item.amount, item.unit)}
          </strong>
          {item.checkSources?.length > 0 && (
            <p>Kontrollera också mängden som används efter behov.</p>
          )}
          <ul>
            {item.sources.map((source, index) => (
              <li key={index}>
                {source.recipeName} · {shortDate.format(asDate(source.day))} ·{" "}
                {source.checkOnly
                  ? "efter behov"
                  : quantityText(source.amount, source.unit)}
              </li>
            ))}
          </ul>
          {item.notes.length > 0 && <p>{item.notes.join(" · ")}</p>}
        </div>
      )}
    </article>
  );
}

function CalendarOverview({
  days,
  today,
  plan,
  recipes,
  needs,
  draft,
  openDay,
  onPlan,
  onMore,
  onEarlier,
  onToday,
  onShopping,
  month,
}) {
  return (
    <>
      <div className="meal-calendar-toolbar">
        <div>
          <p className="eyebrow">Måltidskalender</p>
          <h2>
            {`${monthTitle.format(asDate(month))}${days.at(-1)?.slice(0, 7) !== month.slice(0, 7) ? ` – ${monthTitle.format(asDate(days.at(-1)))}` : ""}`.replace(
              /^./,
              (letter) => letter.toLocaleUpperCase("sv-SE"),
            )}
          </h2>
        </div>
        <div className="meal-actions">
          <button type="button" className="secondary" onClick={onEarlier}>
            <ChevronLeft size={17} aria-hidden="true" /> Tidigare
          </button>
          <button type="button" className="secondary" onClick={onToday}>
            Idag
          </button>
          <button type="button" className="primary" onClick={onPlan}>
            Planera
          </button>
        </div>
      </div>
      <div className="meal-calendar-grid">
        {days.map((day) => {
          const meals = plan.entries.filter((entry) => entry.date === day);
          return (
            <React.Fragment key={day}>
              {asDate(day).getDate() === 1 && (
                <h3 className="meal-calendar-month-heading">
                  {monthTitle.format(asDate(day))}
                </h3>
              )}
              <button
                type="button"
                className={`meal-calendar-day ${meals.length ? "" : "is-empty"} ${day === today ? "is-today" : ""} ${day < today ? "is-past" : ""}`}
                aria-current={day === today ? "date" : undefined}
                data-month-start={
                  asDate(day).getDate() === 1 ? "true" : undefined
                }
                style={
                  asDate(day).getDate() === 1
                    ? { gridColumnStart: ((asDate(day).getDay() + 6) % 7) + 1 }
                    : undefined
                }
                onClick={() => openDay(day)}
                aria-label={`${fullDate.format(asDate(day))}: ${
                  meals.length
                    ? meals
                        .map((entry) =>
                          compactRecipeName(
                            recipes.find((item) => item.id === entry.recipeId),
                            entry.recipeId,
                          ),
                        )
                        .join(", ")
                    : "Inga planerade rätter"
                }`}
              >
                {meals.length > 0 && (
                  <span className="meal-calendar-images" aria-hidden="true">
                    {meals.slice(0, 2).map((entry) => (
                      <span className="meal-calendar-image" key={entry.id}>
                        <img
                          src={recipeImageUrl(
                            recipes.find(
                              (item) => item.id === entry.recipeId,
                            ) || entry.recipeId,
                            "thumb",
                          )}
                          alt=""
                          loading="lazy"
                          style={displayImageStyle(
                            recipes.find((item) => item.id === entry.recipeId)
                              ?.webImageFocus,
                          )}
                        />
                      </span>
                    ))}
                  </span>
                )}
                <span className="meal-calendar-shade" aria-hidden="true" />
                <span className="meal-calendar-date">
                  <span className="meal-calendar-date-number">
                    {asDate(day).getDate()}
                  </span>
                  <span className="meal-calendar-date-meta">
                    {weekday.format(asDate(day))}
                  </span>
                  {day === today && (
                    <span className="meal-calendar-today-label">Idag</span>
                  )}
                </span>
                <span className="meal-calendar-day-meals">
                  {meals.slice(0, 2).map((entry) => {
                    const recipe = recipes.find(
                      (item) => item.id === entry.recipeId,
                    );
                    const status = mealStatus(plan, needs, draft, entry);
                    return (
                      <span
                        key={entry.id}
                        className={`meal-calendar-meal is-${status}`}
                        title={`${compactRecipeName(recipe, entry.recipeId)} · ${statusText[status]}`}
                      >
                        <span className="meal-calendar-meal-name">
                          {compactRecipeName(recipe, entry.recipeId)}
                        </span>
                        {status !== "planned" && (
                          <span
                            className="meal-calendar-meal-status"
                            aria-label={statusText[status]}
                          >
                            <StatusIcon status={status} />
                          </span>
                        )}
                      </span>
                    );
                  })}
                  {meals.length > 2 && (
                    <span className="meal-calendar-extra">
                      +{meals.length - 2}{" "}
                      {meals.length === 3 ? "rätt" : "rätter"}
                    </span>
                  )}
                </span>
              </button>
            </React.Fragment>
          );
        })}
      </div>
      <div className="meal-actions meal-calendar-bottom">
        <button type="button" className="secondary" onClick={onMore}>
          Visa nästa månad ↓
        </button>
        <button type="button" className="secondary" onClick={onShopping}>
          Till inköp →
        </button>
      </div>
    </>
  );
}

export default function MealCalendar({
  recipes,
  prices = {},
  priceMeasures,
  csrf,
  json,
  refreshRecipes,
  onOpenPortionSettings,
  view,
  onViewChange,
  recipeRequest,
  onRecipeRequestConsumed,
  overviewSignal,
  onOpenRecipe,
}) {
  const today = dateKey(new Date());
  const [date, setDate] = useState(calendarNavigation.date || today);
  const [calendarAnchor, setCalendarAnchor] = useState(
    calendarNavigation.anchor || monthStart(today),
  );
  const [calendarMonths, setCalendarMonths] = useState(
    calendarNavigation.months,
  );
  const [period, setPeriod] = useState({
    from: today,
    to: shiftDate(weekStart(today), 6),
  });
  const [selectionMode, setSelectionMode] = useState("all");
  const [inventoryMode, setInventoryMode] = useState("new");
  const [costPeriod, setCostPeriod] = useState("month");
  const [costRange, setCostRange] = useState({ from: today, to: today });
  const [quickId, setQuickId] = useState(null);
  const [selectedDays, setSelectedDays] = useState([]);
  const [plan, setPlan] = useState(null);
  const [calendarMode, setCalendarMode] = useState(
    calendarNavigation.overviewSignal !== null &&
      calendarNavigation.overviewSignal !== overviewSignal
      ? "overview"
      : calendarNavigation.mode,
  );
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [reinventorySelected, setReinventorySelected] = useState([]);
  const [cookedOverride, setCookedOverride] = useState(null);
  const [ingredientKey, setIngredientKey] = useState("");
  const [fullImage, setFullImage] = useState(null);
  useEffect(() => {
    const closeMenus = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown" && event.target.closest?.(".meal-day-menu")) return;
      document.querySelectorAll(".meal-day-menu[open]").forEach((menu) => menu.removeAttribute("open"));
    };
    document.addEventListener("pointerdown", closeMenus);
    window.addEventListener("keydown", closeMenus);
    window.addEventListener("popstate", closeMenus);
    return () => { document.removeEventListener("pointerdown", closeMenus); window.removeEventListener("keydown", closeMenus); window.removeEventListener("popstate", closeMenus); };
  }, []);
  const scannerReturnDate = useRef(null);
  const navigateCalendar = (
    mode,
    nextDate = date,
    entryId = null,
    extras = {},
  ) => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams();
    if (mode !== "overview") {
      hash.set("view", mode);
      hash.set("date", nextDate);
      if (entryId) hash.set("entry", entryId);
      if (extras.scan) hash.set("scan", "1");
      if (extras.image) hash.set("image", extras.image);
    }
    url.hash = hash.toString();
    if (url.href !== window.location.href) {
      window.history.replaceState(
        { ...window.history.state, matrikScroll: window.scrollY },
        "",
        window.location.href,
      );
      window.history.pushState(
        {
          matrikCalendar: true,
          matrikCalendarDepth:
            (window.history.state?.matrikCalendarDepth || 0) + 1,
        },
        "",
        url,
      );
    }
    setDate(nextDate);
    setEditingEntryId(entryId);
    setCalendarMode(mode);
    setScan(Boolean(extras.scan));
    if (!extras.image) setFullImage(null);
  };
  useEffect(() => {
    const restore = () => {
      if (view !== "calendar") return;
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const mode = hash.get("view");
      let nextDate = hash.get("date");
      if (
        mode === "quick" &&
        hash.get("scan") !== "1" &&
        scannerReturnDate.current
      ) {
        nextDate = scannerReturnDate.current;
        scannerReturnDate.current = null;
        hash.set("date", nextDate);
        const url = new URL(window.location.href);
        url.hash = hash.toString();
        window.history.replaceState(window.history.state, "", url);
      }
      if (
        !["day", "quick", "edit"].includes(mode) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(nextDate || "")
      ) {
        setCalendarMode("overview");
        setScan(false);
        setFullImage(null);
        requestAnimationFrame(() =>
          window.scrollTo(
            0,
            window.history.state?.matrikScroll ?? overviewScroll.current,
          ),
        );
        return;
      }
      setDate(nextDate);
      setCalendarMode(mode);
      setEditingEntryId(hash.get("entry"));
      setScan(hash.get("scan") === "1");
      const imageId = hash.get("image");
      const imageRecipe = recipes.find((item) => item.id === imageId);
      setFullImage(
        imageRecipe
          ? {
              src: recipeImageUrl(imageRecipe, "original"),
              name: imageRecipe.name,
            }
          : null,
      );
      requestAnimationFrame(() =>
        window.scrollTo(0, window.history.state?.matrikScroll || 0),
      );
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [recipes, view]);
  const closeCalendarLevel = (overview = false) => {
    const depth = window.history.state?.matrikCalendarDepth || 0;
    if (depth) window.history.go(overview ? -depth : -1);
    else {
      const url = new URL(window.location.href);
      url.hash = overview
        ? ""
        : new URLSearchParams({ view: "day", date }).toString();
      window.history.replaceState({}, "", url);
      setCalendarMode(overview ? "overview" : "day");
      setScan(false);
      setFullImage(null);
    }
  };
  const overviewScroll = useRef(calendarNavigation.overviewScroll);
  const previousOverviewSignal = useRef(overviewSignal);
  useEffect(() => {
    if (previousOverviewSignal.current !== overviewSignal)
      setCalendarMode("overview");
    previousOverviewSignal.current = overviewSignal;
  }, [overviewSignal]);
  useEffect(() => {
    Object.assign(calendarNavigation, {
      date,
      anchor: calendarAnchor,
      months: calendarMonths,
      mode: calendarMode,
      overviewScroll: overviewScroll.current,
      overviewSignal,
    });
  }, [date, calendarAnchor, calendarMonths, calendarMode]);
  const [editingDraft, setEditingDraft] = useState(false);
  const stepHistory = useRef({ ready: false, restoring: null, last: null });
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("Maträtt");
  const [addServings, setAddServings] = useState("");
  useEffect(() => {
    if (plan && !addServings) setAddServings(String(plan.settings?.servings || 4));
  }, [plan?.settings?.servings]);
  const codeInput = useRef(null);
  const lastRegisteredScan = useRef(null);
  function setQuickDate(nextDate) {
    if (!validSwedishDate(nextDate)) return;
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    if (hash.get("view") === "quick") {
      hash.set("date", nextDate);
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
    }
    setDate(nextDate);
  }
  function advanceQuickDate() {
    const nextDate = shiftDate(date, 1);
    if (scan) {
      scannerReturnDate.current = nextDate;
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      hash.set("date", nextDate);
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
    }
    setQuickDate(nextDate);
  }
  useEffect(() => {
    if (!recipeRequest) return;
    setDate(recipeRequest.date || dateKey(new Date()));
    setCode(recipeRequest.id);
    setCategory(recipeRequest.type || "Maträtt");
    navigateCalendar("quick", recipeRequest.date || dateKey(new Date()));
    onRecipeRequestConsumed();
  }, [recipeRequest]);
  const [scan, setScan] = useState(false);
  const [scanRegistrationCount, setScanRegistrationCount] = useState(0);
  const [advance, setAdvance] = useState(
    () => localStorage.getItem("matrik.autoAdvance") !== "false",
  );
  const [manualName, setManualName] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualComment, setManualComment] = useState("");
  const [manualKey, setManualKey] = useState(null);
  const manualDetailsRef = useRef(null);
  const [undoId, setUndoId] = useState(null);
  const [selectedMeals, setSelectedMeals] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [checkError, setCheckError] = useState("");
  const [checkConflict, setCheckConflict] = useState(null);
  const checkConflictRef = useRef(null);
  const [bulkDialog, setBulkDialog] = useState(null);
  const [finishDialog, setFinishDialog] = useState(null);
  const bulkDialogRef = useRef(null);
  const finishDialogRef = useRef(null);
  const lastBulkIntent = useRef(null);
  const saving = useRef(false);
  const confirmedPlan = useRef(null);
  const pendingChecks = useRef([]);
  const pendingPersistence = useRef(Promise.resolve());
  const csrfRef = useRef(csrf);
  csrfRef.current = csrf;
  const pendingTransition = useRef(null);
  const checkFlush = useRef(null);
  const pendingSnapshotVersion = useRef(0);
  const shareMenuRef = useRef(null);
  const periodInitialized = useRef(false);
  const active = useMemo(() => currentRecipes(recipes), [recipes]);
  const exactCodeId = resolvedCardRecipeId(code, category, active);
  const numericCode = /^\d+$/.test(code.trim());
  const overlappingCode = numericCode && active.some((item) => item.id === enteredCardRecipeId(code, "Maträtt")) && active.some((item) => item.id === enteredCardRecipeId(code, "Dessert"));
  const nameMatches = code.trim().length > 1 && !exactCodeId
    ? active.filter((item) => item.name.toLocaleLowerCase("sv").includes(code.trim().toLocaleLowerCase("sv"))).slice(0, 8)
    : [];
  const identifiedRecipe = active.find((item) => item.id === exactCodeId) || active.find((item) => item.id === code);
  const needs = useMemo(
    () => mealNeeds(recipes, plan?.entries || []),
    [recipes, plan?.entries],
  );

  function readLocalQueue() {
    try {
      return JSON.parse(
        localStorage.getItem(localQueueKey()) || "null",
      );
    } catch {
      return null;
    }
  }

  async function persistChecks() {
    pendingSnapshotVersion.current = Math.max(
      Date.now(),
      pendingSnapshotVersion.current + 1,
    );
    const snapshot = {
      draftId: confirmedPlan.current?.draft?.id,
      actions: [...pendingChecks.current],
      updatedAt: pendingSnapshotVersion.current,
    };
    setLocalPending(snapshot.actions.length);
    try {
      if (snapshot.actions.length)
        localStorage.setItem(
          localQueueKey(),
          JSON.stringify(snapshot),
        );
      else localStorage.removeItem(localQueueKey());
    } catch {
      // IndexedDB is the durable source. localStorage is only a fallback.
    }
    pendingPersistence.current = pendingPersistence.current
      .catch(() => {})
      .then(() => savePendingActions(snapshot));
    await pendingPersistence.current;
  }

  function optimisticPlan(base = confirmedPlan.current) {
    return pendingChecks.current.reduce((state, action) => {
      let nextId = 0;
      return applyMealPlanAction(
        state,
        action,
        recipes,
        () => {
          const id = action.generatedIds?.[nextId++];
          if (!id) throw new Error("En väntande åtgärd saknar beständigt ID.");
          return id;
        },
        action.occurredAt,
      );
    }, base);
  }

  function showOptimistic(base = confirmedPlan.current) {
    if (!base) return;
    try {
      let current = optimisticPlan(base);
      if (pendingTransition.current)
        current = applyMealPlanAction(
          current,
          pendingTransition.current,
          recipes,
        );
      setPlan(current);
      publishMealPlan(current);
    } catch (failure) {
      setPlan(base);
      setCheckError(
        `Osparade ändringar kunde inte tillämpas: ${failure.message}`,
      );
    }
  }

  function flushChecks() {
    if (!pendingChecks.current.length) return Promise.resolve(true);
    if (checkConflictRef.current) return Promise.resolve(false);
    if (checkFlush.current) return checkFlush.current;
    const finishSync = beginSync(() => flushChecks());
    const task = (async () => {
      let conflicts = 0;
      while (pendingChecks.current.length) {
        try {
          await pendingPersistence.current;
        } catch {
          await persistChecks();
        }
        const action = pendingChecks.current[0];
        if (
          action.expected &&
          !sameValue(
            action.expected,
            actionDependency(confirmedPlan.current, action),
          )
        ) {
          checkConflictRef.current = {
            serverValue:
              confirmedPlan.current?.draft?.checks?.[action.key]?.[
                action.field
              ] ?? null,
          };
          setCheckConflict(checkConflictRef.current);
          const subject =
            action.type === "person"
              ? "Personen"
              : action.type === "rating"
                ? "Omdömet"
                : "Samma uppgifter";
          throw new Error(
            `${subject} ändrades på en annan enhet. Granska den väntande ändringen i Planering och välj vilken version som ska gälla.`,
          );
        }
        const currentValue =
          confirmedPlan.current?.draft?.checks?.[action.key]?.[action.field] ??
          null;
        if (
          action.type === "check" &&
          checkValueConflict(currentValue, action)
        ) {
          checkConflictRef.current = {
            key: action.key,
            field: action.field,
            serverValue: currentValue,
          };
          setCheckConflict(checkConflictRef.current);
          showOptimistic();
          throw new Error(
            "Samma vara ändrades på en annan enhet. Den lokala ändringen finns kvar; granska den innan du försöker igen.",
          );
        }
        if (
          (action.type === "check" && !confirmedPlan.current?.draft) ||
          (action.type === "check" &&
            confirmedPlan.current.draft.id !== action.id)
        )
          throw new Error(
            "Den aktiva listan har ändrats. Osparade kryssningar finns kvar för återförsök.",
          );
        const response = await fetch(mealPlanUrl(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-matrik-csrf": csrfRef.current,
          },
          body: JSON.stringify({
            revision: confirmedPlan.current.revision,
            action: (() => {
              const {
                expected,
                baseValue,
                generatedIds,
                operationId,
                ...body
              } = action;
              return body;
            })(),
            operationId: action.operationId,
            generatedIds: action.generatedIds || [],
          }),
        });
        const result = await response.json();
        if (response.status === 409 && result.plan) {
          confirmedPlan.current = result.plan;
          showOptimistic();
          if (++conflicts < 5) continue;
        }
        if (!response.ok)
          throw new Error(result.error || `Fel ${response.status}`);
        conflicts = 0;
        if (result.revision >= confirmedPlan.current.revision)
          confirmedPlan.current = result;
        pendingChecks.current.shift();
        showOptimistic();
        await saveOfflineData(mealPlanUrl(), confirmedPlan.current);
        await persistChecks();
      }
      setCheckError("");
      clearSyncError();
      finishSync();
      return true;
    })()
      .catch((failure) => {
        if (failure instanceof TypeError) {
          setServerOnline(false);
          finishSync({ deferred: true });
          clearSyncError();
          setCheckError("");
        } else {
          finishSync(failure);
          setCheckError(`Ändringarna är inte sparade: ${failure.message}`);
        }
        return false;
      })
      .finally(() => {
        checkFlush.current = null;
      });
    checkFlush.current = task;
    return task;
  }

  function queueCheck(action) {
    return send(action, "", true);
  }

  async function resolveCheckConflict(keepLocal) {
    if (!checkConflictRef.current || !pendingChecks.current.length) return;
    if (keepLocal) {
      pendingChecks.current[0].baseValue = checkConflictRef.current.serverValue;
      pendingChecks.current[0].expected = actionDependency(
        confirmedPlan.current,
        pendingChecks.current[0],
      );
    } else pendingChecks.current.shift();
    checkConflictRef.current = null;
    setCheckConflict(null);
    setCheckError("");
    await persistChecks();
    showOptimistic();
    if (pendingChecks.current.length) void flushChecks();
    else clearSyncError();
  }

  async function loadPlan(initialQueue) {
    try {
      const current = await json(mealPlanUrl());
      if (!confirmedPlan.current) {
        try {
          const storedQueue = await readPendingActions();
          const localQueue = readLocalQueue();
          const saved =
            initialQueue ?? newestPendingQueue(storedQueue, localQueue);
          if (saved && Array.isArray(saved.actions)) {
            pendingChecks.current = saved.actions;
            setLocalPending(saved.actions.length);
          }
        } catch {
          /* Ignore invalid local cache. */
        }
      }
      if (
        !confirmedPlan.current ||
        current.revision > confirmedPlan.current.revision
      ) {
        confirmedPlan.current = current;
        showOptimistic();
      }
      if (pendingChecks.current.length && !checkFlush.current)
        void flushChecks();
      if (!periodInitialized.current) {
        const { pending } = inventoryCandidates(
          current,
          mealNeeds(recipes, current.entries),
          today,
        );
        setPeriod({ from: today, to: pending.at(-1)?.date || today });
        periodInitialized.current = true;
      }
      setLoadError("");
    } catch (failure) {
      setLoadError(failure.message);
    }
  }

  useEffect(() => {
    void Promise.all([
      readOfflineData(mealPlanUrl()),
      readPendingActions(),
    ]).then(async ([saved, storedQueue]) => {
      const localQueue = readLocalQueue();
      const pending = newestPendingQueue(storedQueue, localQueue);
      pendingSnapshotVersion.current = pending?.updatedAt || 0;
      if (pending && pending === localQueue)
        await savePendingActions(pending).catch(() => {});
      if (saved && !confirmedPlan.current) {
        if (pending && Array.isArray(pending.actions)) {
          pendingChecks.current = pending.actions;
          setLocalPending(pending.actions.length);
        }
        confirmedPlan.current = saved;
        showOptimistic();
      }
      await loadPlan(pending);
    });
    const onRetry = () => {
      if (pendingChecks.current.length) void flushChecks();
      else void loadPlan();
    };
    window.addEventListener("matrik:retry-save", onRetry);
    const onVisible = () => {
      if (!document.hidden && !saving.current) loadPlan();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(onVisible, 15000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("matrik:retry-save", onRetry);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const dialog = bulkDialogRef.current;
    if (bulkDialog && dialog && !dialog.open) dialog.showModal();
    if (!bulkDialog && dialog?.open) dialog.close();
  }, [bulkDialog]);

  useEffect(() => {
    const type = bulkDialog ? "bulk" : finishDialog ? "finish" : null;
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    if (type && hash.get("dialog") !== type) {
      hash.set("dialog", type);
      url.hash = hash.toString();
      window.history.pushState({ matrikDialog: type }, "", url);
    } else if (
      !type &&
      hash.has("dialog") &&
      window.history.state?.matrikDialog
    ) {
      window.history.back();
    }
  }, [bulkDialog, finishDialog]);
  useEffect(() => {
    const restoreDialog = () => {
      const dialog = new URLSearchParams(window.location.hash.slice(1)).get(
        "dialog",
      );
      if (dialog !== "bulk") setBulkDialog(null);
      if (dialog !== "finish") setFinishDialog(null);
    };
    window.addEventListener("popstate", restoreDialog);
    return () => window.removeEventListener("popstate", restoreDialog);
  }, []);

  useEffect(() => {
    if (
      finishDialog &&
      finishDialogRef.current &&
      !finishDialogRef.current.open
    )
      finishDialogRef.current.showModal();
    if (!finishDialog && finishDialogRef.current?.open)
      finishDialogRef.current.close();
  }, [finishDialog]);

  async function send(action, success = "", nonBlocking = false) {
    if (
      (saving.current && !nonBlocking) ||
      !confirmedPlan.current ||
      checkConflictRef.current
    )
      return false;
    if (!nonBlocking) {
      saving.current = true;
      setBusy(true);
    }
    setError("");
    setMessage("");
    const queued = {
      ...action,
      ...(action.type === "manual" && !action.key && !action.remove
        ? { key: crypto.randomUUID() }
        : {}),
      operationId: crypto.randomUUID(),
      generatedIds: [],
      occurredAt: new Date().toISOString(),
    };
    let enqueued = false;
    try {
      const current = optimisticPlan();
      queued.expected = actionDependency(current, queued);
      const projected = applyMealPlanAction(
        current,
        queued,
        recipes,
        () => {
          const id = crypto.randomUUID();
          queued.generatedIds.push(id);
          return id;
        },
        queued.occurredAt,
      );
      if (queued.generatedIds.length > 16)
        throw new Error("För många nya poster i en åtgärd.");
      pendingChecks.current.push(queued);
      enqueued = true;
      showOptimistic();
      await persistChecks();
      setMessage(success);
      void flushChecks();
      return projected;
    } catch (failure) {
      if (enqueued) {
        setCheckError(
          `Ändringen visas lokalt men kön kunde inte sparas: ${failure.message}`,
        );
      } else {
        setError(`Ändringen kunde inte sparas lokalt: ${failure.message}`);
      }
      return false;
    } finally {
      if (!nonBlocking) {
        saving.current = false;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    const handleAction = (event) => {
      event.detail.handled = true;
      void send(event.detail.action, event.detail.success).then(
        event.detail.resolve,
      );
    };
    window.addEventListener("matrik:meal-action", handleAction);
    return () => window.removeEventListener("matrik:meal-action", handleAction);
  });

  useEffect(() => {
    if (view === "inactive") setScan(false);
  }, [view]);

  const closeShareMenu = (restoreHistory = true) => {
    if (!shareMenuRef.current?.open) return;
    shareMenuRef.current.open = false;
    if (restoreHistory && window.history.state?.matrikShareMenu)
      window.history.back();
  };
  useEffect(() => {
    if (view !== "shopping") closeShareMenu();
  }, [view]);
  useEffect(() => {
    const outside = (event) => {
      if (
        shareMenuRef.current?.open &&
        !shareMenuRef.current.contains(event.target)
      )
        closeShareMenu(
          !event.target.closest?.(".primary-nav, .sidebar, .mobile-settings"),
        );
    };
    const escape = (event) => {
      if (event.key === "Escape" && shareMenuRef.current?.open) {
        event.preventDefault();
        closeShareMenu();
      }
    };
    const back = () => {
      if (shareMenuRef.current) shareMenuRef.current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    window.addEventListener("popstate", back);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("popstate", back);
    };
  }, []);

  async function changeStage(action, success = "") {
    const saved = await send(action, success);
    if (saved) window.scrollTo(0, 0);
    return saved;
  }

  async function add(rawCode) {
    const portions = Number(addServings);
    if (!Number.isInteger(portions) || portions < 1 || portions > 100) {
      setError("Ange ett giltigt antal portioner.");
      return;
    }
    const id = active.some((item) => item.id === rawCode) ? rawCode : resolvedCardRecipeId(rawCode, category, active);
    const recipe = active.find((item) => item.id === id);
    if (!recipe) {
      setError("Hittade inget aktivt recept med det kortnumret.");
      return;
    }
    const saved = await send(
      { type: "add", date, recipeId: id, servings: portions },
      `${recipe.name} lades till ${shortDate.format(asDate(date))}.`,
    );
    if (saved) {
      lastRegisteredScan.current = id;
      if (scan) setScanRegistrationCount((count) => count + 1);
      setCode("");
      setAddServings(String(plan.settings?.servings || 4));
      setUndoId(saved.entries.at(-1)?.id);
      if (advance) advanceQuickDate();
      requestAnimationFrame(() => codeInput.current?.focus());
    }
  }

  function acceptScan(value, { fromPhoto = false } = {}) {
    const id = cardRecipeId(value);
    if (!active.some((recipe) => recipe.id === id)) return false;
    if (!fromPhoto && lastRegisteredScan.current === id) return null;
    setCode(id);
    setCategory(id.startsWith("D") ? "Dessert" : "Maträtt");
    setError("");
    navigator.vibrate?.(45);
    return true;
  }

  const historyStepIndex =
    editingDraft || !plan?.draft ? 0 : plan.draft.stage === "shopping" ? 2 : 1;
  useEffect(() => {
    if (view !== "shopping") {
      stepHistory.current.ready = false;
      return;
    }
    if (!plan) return;
    const state = stepHistory.current;
    if (!state.ready) {
      state.ready = true;
      state.last = historyStepIndex;
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      if (!hash.has("step")) {
        hash.set(
          "step",
          ["selection", "inventory", "shopping"][historyStepIndex],
        );
        url.hash = hash.toString();
        window.history.replaceState(
          { ...window.history.state, matrikStep: historyStepIndex },
          "",
          url,
        );
      }
      return;
    }
    if (state.last === historyStepIndex) return;
    state.last = historyStepIndex;
    if (state.restoring !== null) {
      if (state.restoring === historyStepIndex) state.restoring = null;
      return;
    }
    const url = new URL(window.location.href);
    url.hash = new URLSearchParams({
      step: ["selection", "inventory", "shopping"][historyStepIndex],
    }).toString();
    if (url.href !== window.location.href)
      window.history.pushState({ matrikStep: historyStepIndex }, "", url);
  }, [historyStepIndex, view, Boolean(plan)]);
  useEffect(() => {
    if (view !== "shopping" || !plan) return;
    const restoreStep = () => {
      const desired = new URLSearchParams(window.location.hash.slice(1)).get(
        "step",
      );
      const index = { selection: 0, inventory: 1, shopping: 2 }[desired];
      if (index === undefined || index === stepHistory.current.last) return;
      stepHistory.current.restoring = index;
      if (index === 0) setEditingDraft(Boolean(plan.draft));
      else if (index === 1) {
        if (plan.draft?.stage === "shopping")
          void changeStage({ type: "reopenInventory", id: plan.draft.id });
        else setEditingDraft(false);
      } else if (index === 2 && plan.draft?.stage === "home") {
        setEditingDraft(false);
        void changeStage({ type: "finalizeInventory", id: plan.draft.id });
      } else setEditingDraft(false);
    };
    window.addEventListener("popstate", restoreStep);
    restoreStep();
    return () => window.removeEventListener("popstate", restoreStep);
  }, [view, plan?.revision, plan?.draft?.stage]);
  const editingEntry = plan?.entries.find(
    (entry) => entry.id === editingEntryId,
  );
  useEffect(() => {
    if (calendarMode !== "edit" || !editingEntry || editingEntry.date === date)
      return;
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    if (hash.get("view") === "edit" && hash.get("entry") === editingEntry.id) {
      hash.set("date", editingEntry.date);
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
    }
    setDate(editingEntry.date);
  }, [calendarMode, date, editingEntry?.date, editingEntry?.id]);
  if (!plan)
    return (
      <section className="paper">
        <h1>{view === "calendar" ? "Planering" : "Inköp"}</h1>
        {loadError ? (
          <>
            <p role="alert">{loadError}</p>
            <button
              className="secondary"
              onClick={() => {
                setLoadError("");
                loadPlan();
              }}
            >
              Försök igen
            </button>
          </>
        ) : (
          <p role="status">Hämtar måltidsplanen…</p>
        )}
      </section>
    );

  const days = Array.from({ length: calendarMonths }, (_, index) =>
    monthDays(shiftMonth(calendarAnchor, index)),
  ).flat();
  const entries = plan.entries.filter((entry) => entry.date === date);
  const draft = plan.draft;
  const phase = draft?.stage === "shopping" ? "bought" : "home";
  const bulkState = bulkSelection(draft, phase);
  const stale = draft && !draftMatches(plan, needs);
  const unchecked = draft?.items.filter(
    (item) => !itemReady(item, draft.checks[item.key]),
  ).length;
  const shoppingItems =
    draft?.items.filter(
      (item) =>
        amountToBuy(item, {
          ...draft.checks[item.key],
          bought: false,
          boughtQuantity: null,
        }) !== 0,
    ) || [];
  const stepIndex = editingDraft || !draft ? 0 : phase === "home" ? 1 : 2;
  const goToStep = (index) => {
    if (index === stepIndex) return;
    if (index === 0) {
      setEditingDraft(Boolean(draft));
      window.scrollTo(0, 0);
    } else if (index === 1) {
      if (phase === "bought")
        void changeStage({ type: "reopenInventory", id: draft.id });
      else setEditingDraft(false);
    } else if (index === 2 && phase === "home" && !editingDraft && !stale) {
      void changeStage(
        { type: "finalizeInventory", id: draft.id },
        "Inventeringen är slutförd. Inköpslistan visar det som återstår att köpa.",
      );
    }
  };
  const purchaseProgress = purchaseSummary(draft);
  const purchaseState = purchaseProgress.state;
  const purchaseRemaining = purchaseProgress.total - purchaseProgress.complete;
  const purchasePartial = purchaseProgress.marked - purchaseProgress.complete;
  const openFinishDialog = () => {
    setFinishDialog(true);
  };
  const choosePartialPurchase = () => {
    setFinishDialog(null);
    requestAnimationFrame(() => {
      const first = document.querySelector(
        '.meal-shopping-item input[type="checkbox"], .meal-manual input[type="checkbox"]',
      );
      first?.scrollIntoView({ block: "center", behavior: "smooth" });
      first?.focus({ preventScroll: true });
    });
  };
  const confirmPurchase = async (all) => {
    const checks = all ? allPurchaseChecks(draft) : null;
    setFinishDialog(null);
    const saved = await send(
      {
        type: "finish",
        id: draft.id,
        ...(checks ? { confirmationChecks: checks } : {}),
      },
      all || purchaseState === "all"
        ? "Inköpet registrerades. Alla varor är inköpta."
        : "Inköpet registrerades. Kvarstående varor ligger kvar på listan.",
    );
    if (!saved) setFinishDialog(true);
  };
  const todayEntries = plan.entries.filter((entry) => entry.date === today);
  const cookedToday = (
    cookedOverride ??
    plan.cookedToday?.[today] ??
    []
  ).filter((id) => todayEntries.some((entry) => entry.id === id));
  const { pending, shortcuts } = inventoryCandidates(
    plan,
    needs,
    today,
    cookedToday,
  );
  const remainingEntries = plan.entries.filter(
    (entry) =>
      entry.date > today ||
      (entry.date === today && !cookedToday.includes(entry.id)),
  );
  const remainingIngredients = shoppingList(
    recipes,
    remainingEntries.map((entry) => ({ ...entry, day: entry.date })),
  );
  const coveredEntries = plan.entries
    .filter(
      (entry) =>
        entry.date >= today &&
        !cookedToday.includes(entry.id) &&
        isCovered(plan, needs, entry) &&
        !plan.draft?.meals[entry.id],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const openReinventory = (entryId) => {
    setReinventorySelected([entryId]);
    setEditingDraft(Boolean(plan.draft));
    onViewChange("shopping");
    window.scrollTo(0, 0);
  };
  const beginReinventory = async () => {
    const ids = reinventorySelected.filter(
      (id) =>
        coveredEntries.some((entry) => entry.id === id) &&
        !cookedToday.includes(id),
    );
    if (!ids.length) return;
    if (
      await send({
        type: "generate",
        mealIds: ids,
        reinventoryMealIds: ids,
        reinventoryScope: "selected",
        today,
        cookedMealIds: cookedToday,
      })
    ) {
      setReinventorySelected([]);
      window.scrollTo(0, 0);
    }
  };
  const beginFullReinventory = async () => {
    const ids = remainingEntries.map((entry) => entry.id);
    if (!ids.length) return;
    if (
      await send({
        type: "generate",
        mealIds: ids,
        reinventoryMealIds: ids.filter((id) =>
          coveredEntries.some((entry) => entry.id === id),
        ),
        reinventoryScope: "all",
        today,
        cookedMealIds: cookedToday,
      })
    )
      window.scrollTo(0, 0);
  };
  const beginIngredientCheck = async () => {
    if (!ingredientKey) return;
    const item = remainingIngredients.find((row) => row.key === ingredientKey);
    if (!item) return;
    const ids = [...new Set(item.sources.map((source) => source.entryId))];
    if (
      await send({
        type: "generate",
        mealIds: ids,
        reinventoryMealIds: ids.filter((id) =>
          coveredEntries.some((entry) => entry.id === id),
        ),
        reinventoryScope: "ingredient",
        ingredientKey,
        today,
        cookedMealIds: cookedToday,
      })
    )
      window.scrollTo(0, 0);
  };
  const quickSelection = shortcuts.find((option) => option.id === quickId);
  const activeSelectionMode =
    selectionMode === "quick" && !quickSelection ? "all" : selectionMode;
  const selectedEntries =
    activeSelectionMode === "all"
      ? pending
      : activeSelectionMode === "quick"
        ? quickSelection.entries
        : activeSelectionMode === "range"
          ? pending.filter(
              (entry) => entry.date >= period.from && entry.date <= period.to,
            )
          : activeSelectionMode === "days"
            ? pending.filter((entry) => selectedDays.includes(entry.date))
            : pending.filter((entry) => selectedMeals.includes(entry.id));
  const costFrom =
    costPeriod === "week"
      ? weekStart(date)
      : costPeriod === "month"
        ? monthStart(calendarAnchor)
        : costPeriod === "custom"
          ? costRange.from
          : today;
  const costTo =
    costPeriod === "week"
      ? shiftDate(costFrom, 6)
      : costPeriod === "month"
        ? shiftDate(shiftMonth(costFrom, 1), -1)
        : costPeriod === "custom"
          ? costRange.to
          : "9999-12-31";
  const costPeriodLabel =
    !costFrom || (costPeriod === "custom" && !costTo)
      ? "Välj datumintervall"
      : costPeriod === "month"
        ? monthTitle
            .format(asDate(costFrom))
            .replace(/^./, (letter) => letter.toLocaleUpperCase("sv-SE"))
        : costPeriod === "upcoming"
          ? `Från ${costDate.format(asDate(costFrom))}`
          : costRangeLabel(costFrom, costTo);
  const calendarCost = planCost(
    plan.entries.filter(
      (entry) => entry.date >= costFrom && entry.date <= costTo,
    ),
    recipes,
    prices,
    priceMeasures,
  );
  const shoppingCostEntries = draft
    ? plan.entries.filter((entry) => draft.meals?.[entry.id])
    : selectedEntries;
  const shoppingCost = planCost(
    shoppingCostEntries,
    recipes,
    prices,
    priceMeasures,
  );
  const pendingDays = [...new Set(pending.map((entry) => entry.date))];
  const beginInventory = async () => {
    if (!selectedEntries.length) return;
    if (
      await send({
        type: "generate",
        mealIds: selectedEntries.map((entry) => entry.id),
      })
    ) {
      setSelectionMode("all");
      setSelectedDays([]);
      setSelectedMeals([]);
      window.scrollTo(0, 0);
    }
  };
  const exportText = shoppingListText(draft);
  const shareText = shareShoppingListText(draft);
  const canShareText = supportsTextShare(navigator, shareText);
  const copyShoppingList = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setMessage("Inköpslistan kopierades.");
      setError("");
    } catch {
      setError("Kunde inte kopiera inköpslistan.");
    }
  };
  const shareShoppingList = async () => {
    try {
      await navigator.share({ text: shareText });
    } catch (failure) {
      if (failure.name !== "AbortError")
        setError("Kunde inte dela inköpslistan.");
    }
  };
  const bulkAction = (mode, preserveQuantities) => {
    lastBulkIntent.current = { id: draft.id, phase, mode };
    queueCheck({
      type: "bulk",
      id: draft.id,
      phase,
      mode,
      preserveQuantities,
    });
    setBulkDialog(null);
  };
  const requestBulk = (mode) => {
    if (!bulkState.items.length) return;
    if (bulkState.manualCount) {
      setBulkDialog({ mode, count: bulkState.manualCount });
    } else bulkAction(mode, true);
  };
  const nextBulkMode = bulkState.checked
    ? "none"
    : bulkState.indeterminate &&
        lastBulkIntent.current?.id === draft.id &&
        lastBulkIntent.current?.phase === phase &&
        lastBulkIntent.current.mode === "all"
      ? "none"
      : "all";

  return (
    <div
      className={`meal-calendar ${view === "calendar" && calendarMode === "overview" ? "is-overview" : ""}`}
    >
      <header className="meal-header">
        <h1>{view === "calendar" ? "Planering" : "Inköp"}</h1>
      </header>
      {view === "calendar" ? (
        <details className="paper cost-summary">
          <summary>
            <Coins size={18} aria-hidden="true" />
            <span className="cost-summary-label">
              <strong>Planeringskostnad</strong>
              <small>
                {costPeriodLabel} ·{" "}
                {calendarCost.complete
                  ? `ca ${roundedKronor(calendarCost.known)} kr`
                  : `känt delbelopp ca ${roundedKronor(calendarCost.known)} kr`}
              </small>
            </span>
            <ChevronDown
              size={17}
              className="cost-summary-chevron"
              aria-hidden="true"
            />
          </summary>
          <div className="price-filters">
            <label>
              Period{" "}
              <select
                value={costPeriod}
                onChange={(event) => setCostPeriod(event.target.value)}
              >
                <option value="week">Vecka för vald dag</option>
                <option value="month">Visad månad</option>
                <option value="upcoming">Alla kommande</option>
                <option value="custom">Eget intervall</option>
              </select>
            </label>
            {costPeriod === "custom" && (
              <>
                <label>
                  Från{" "}
                  <input
                    type="date"
                    value={costRange.from}
                    onChange={(event) =>
                      setCostRange({ ...costRange, from: event.target.value })
                    }
                  />
                </label>
                <label>
                  Till{" "}
                  <input
                    type="date"
                    value={costRange.to}
                    onChange={(event) =>
                      setCostRange({ ...costRange, to: event.target.value })
                    }
                  />
                </label>
              </>
            )}
          </div>
          <p>
            {costFrom}–{costPeriod === "upcoming" ? "framåt" : costTo} ·{" "}
            {calendarCost.meals} måltider · {calendarCost.portions} portioner.
          </p>
          {calendarCost.complete ? (
            <p>
              Ca {roundedKronor(calendarCost.known)} kr totalt · ca{" "}
              {roundedKronor(calendarCost.perPortion || 0)} kr/portion.
            </p>
          ) : (
            <p>
              Känt delbelopp: ca {roundedKronor(calendarCost.known)} kr.
              Fullständig kostnad saknas för {calendarCost.gaps.length}{" "}
              ingrediensrader.
            </p>
          )}
        </details>
      ) : (
        <div className="paper cost-summary">
          <strong>
            Planeringskostnad för {shoppingCost.meals}{" "}
            {draft
              ? shoppingCost.meals === 1
                ? "måltid i pågående lista"
                : "måltider i pågående lista"
              : shoppingCost.meals === 1
                ? "vald måltid"
                : "valda måltider"}
            :{" "}
            {shoppingCost.complete
              ? `ca ${roundedKronor(shoppingCost.known)} kr`
              : `känt delbelopp ca ${roundedKronor(shoppingCost.known)} kr`}
          </strong>
          {!shoppingCost.complete && (
            <small>
              Fullständig kostnad saknas för {shoppingCost.gaps.length}{" "}
              ingrediensrader.
            </small>
          )}
          <small>
            Värdet av receptens använda ingredienser, inte faktisk
            inköpskostnad.
          </small>
          {draft && (
            <small>
              Ominventeringen räknar behovet för {remainingEntries.length}{" "}
              återstående rätter. Den pågående listans kostnad avser måltiderna
              som ingår i listan.
            </small>
          )}
        </div>
      )}
      {(error || loadError) && (
        <p className="notice" role="alert">
          {error || loadError}
        </p>
      )}
      {message && (
        <p className="meal-feedback" role="status">
          {message}
        </p>
      )}
      {checkError && (
        <div className="notice" role="alert">
          <span>{checkError}</span>{" "}
          {checkConflict ? (
            <span className="meal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => resolveCheckConflict(true)}
              >
                Behåll min ändring
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => resolveCheckConflict(false)}
              >
                Använd serverns värde
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary"
              onClick={() => void flushChecks()}
            >
              Försök spara igen
            </button>
          )}
        </div>
      )}
      <fieldset
        className="meal-fieldset"
        disabled={busy && !pendingTransition.current}
      >
        {view === "calendar" ? (
          <section className="paper meal-calendar-panel">
            {calendarMode === "overview" ? (
              <CalendarOverview
                days={days}
                today={today}
                plan={plan}
                recipes={recipes}
                needs={needs}
                draft={draft}
                month={calendarAnchor}
                openDay={(day) => {
                  overviewScroll.current = window.scrollY;
                  navigateCalendar("day", day);
                  requestAnimationFrame(() => window.scrollTo(0, 0));
                }}
                onPlan={() => {
                  navigateCalendar("quick", today);
                }}
                onMore={() => setCalendarMonths((count) => count + 1)}
                onEarlier={() =>
                  setCalendarAnchor(shiftMonth(calendarAnchor, -1))
                }
                onToday={() => {
                  setCalendarAnchor(monthStart(today));
                  setCalendarMonths(1);
                }}
                onShopping={() => onViewChange("shopping")}
              />
            ) : (
              <>
                <button
                  type="button"
                  className="meal-back-overview"
                  onClick={() => {
                    closeCalendarLevel(true);
                    requestAnimationFrame(() =>
                      window.scrollTo(0, overviewScroll.current),
                    );
                  }}
                >
                  <ArrowLeft size={17} aria-hidden="true" /> Kalenderöversikt
                </button>
                <h2 className="meal-date-heading">{calendarMode === "quick" ? "Planera måltider" : fullDate.format(asDate(date))}</h2>
                {calendarMode === "day" && (
                  <div className="meal-day-view">
                    {!entries.length ? (
                      <p className="weekly-empty">
                        Inga rätter planerade för dagen.
                      </p>
                    ) : (
                      <>
                        <p className="meal-day-summary">
                          {entries.length}{" "}
                          {entries.length === 1 ? "rätt" : "rätter"} ·{" "}
                          {entries.every((entry) =>
                            isCovered(plan, needs, entry),
                          )
                            ? "Allt färdighandlat"
                            : entries.some((entry) => draft?.meals[entry.id])
                              ? "Inköp pågår"
                              : "Ännu inte inventerat"}
                        </p>
                        {entries.map((entry) => {
                          const recipe = recipes.find(
                            (item) => item.id === entry.recipeId,
                          );
                          const status = mealStatus(plan, needs, draft, entry);
                          return (
                            <article className="meal-day-card" key={entry.id}>
                              <button
                                type="button"
                                className="meal-day-image"
                                aria-label={`Visa bild för ${recipe?.name || entry.recipeId} i helskärm`}
                                onClick={() => {
                                  navigateCalendar("day", date, null, {
                                    image: entry.recipeId,
                                  });
                                  setFullImage({
                                    src: recipeImageUrl(
                                      recipe || entry.recipeId,
                                      "original",
                                    ),
                                    name: recipe?.name || entry.recipeId,
                                  });
                                }}
                              >
                                <img
                                  src={recipeImageUrl(recipe || entry.recipeId)}
                                  alt=""
                                  style={displayImageStyle(
                                    recipe?.webImageFocus,
                                  )}
                                  onError={(event) => {
                                    event.currentTarget.style.display = "none";
                                  }}
                                />
                              </button>
                              <div>
                                <h3>{recipe?.name || entry.recipeId}</h3>
                                <p>
                                  {entry.recipeId} · {entry.servings} portioner
                                </p>
                                <p className={`meal-day-status is-${status}`}>
                                  <StatusIcon status={status} />{" "}
                                  {statusText[status]}
                                </p>
                                {entry.comment && (
                                  <p className="meal-day-comment">
                                    {entry.comment}
                                  </p>
                                )}
                                <div className="meal-actions">
                                  <button
                                    type="button"
                                    className="secondary"
                                    onClick={() => onOpenRecipe(entry)}
                                  >
                                    Visa recept
                                  </button>
                                  <button
                                    type="button"
                                    className="secondary"
                                    onClick={() => {
                                      navigateCalendar("quick", date);
                                    }}
                                  >
                                    Ändra planering
                                  </button>
                                  {status === "done" && (
                                    <button
                                      type="button"
                                      className="secondary"
                                      onClick={() => openReinventory(entry.id)}
                                    >
                                      Inventera på nytt
                                    </button>
                                  )}
                                  <details className="meal-day-menu meal-day-action-menu" onToggle={(event) => { if (event.currentTarget.open) document.querySelectorAll(".meal-day-menu[open]").forEach((other) => { if (other !== event.currentTarget) other.removeAttribute("open"); }); }}>
                                    <summary
                                      aria-label={`Fler åtgärder för ${recipe?.name || entry.recipeId}`}
                                    >
                                      <Ellipsis size={19} aria-hidden="true" />
                                    </summary>
                                    <div>
                                      <button
                                        type="button"
                                        className="secondary"
                                        onClick={() =>
                                          navigateCalendar(
                                            "quick",
                                            date,
                                            entry.id,
                                          )
                                        }
                                      >
                                        Flytta eller kopiera
                                      </button>
                                      <button
                                        type="button"
                                        className="secondary"
                                        onClick={() => {
                                          if (
                                            !draft?.meals[entry.id] ||
                                            window.confirm(
                                              "Rätten ingår i en aktiv inventering eller inköpslista. Ta bort från dagen?",
                                            )
                                          )
                                            void send(
                                              { type: "remove", id: entry.id },
                                              "Rätten togs bort från dagen.",
                                            );
                                        }}
                                      >
                                        Ta bort från dagen
                                      </button>
                                    </div>
                                  </details>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </>
                    )}
                    <div className="meal-actions">
                      <button
                        type="button"
                        className="primary"
                        onClick={() => navigateCalendar("quick")}
                      >
                        + Lägg till rätt
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => onViewChange("shopping")}
                      >
                        Till inköp →
                      </button>
                    </div>
                  </div>
                )}
                {calendarMode === "quick" && (
                  <>
                    <div className="meal-quick-date">
                      <label className="field"><span>Datum</span><input type="date" required value={date} onChange={(event) => setQuickDate(event.target.value)} /></label>
                      <button type="button" className="secondary" onClick={advanceQuickDate}>Nästa dag →</button>
                    </div>
                    <section
                      className="meal-quick-existing"
                      aria-label="Redan planerat"
                    >
                      <h3>Redan planerat</h3>
                      {entries.length ? (
                        entries.map((entry) => <QuickMealCard key={entry.id} entry={entry} recipe={recipes.find((item) => item.id === entry.recipeId)} recipes={recipes} allEntries={plan.entries} send={send} onOpenRecipe={onOpenRecipe} pending={Boolean(draft?.meals[entry.id])} />)
                      ) : (
                        <p>Inga rätter planerade för dagen.</p>
                      )}
                    </section>
                    <h3>Lägg till rätt</h3>
                    <form
                      className="meal-actions meal-add"
                      onSubmit={(event) => {
                        event.preventDefault();
                        add(code);
                      }}
                    >
                      {overlappingCode && <fieldset className="meal-category" aria-label="Korttyp">
                        <legend>Korttyp</legend>
                        <label>
                          <input
                            type="radio"
                            name="meal-card-category"
                            value="Maträtt"
                            checked={category === "Maträtt"}
                            onChange={() => setCategory("Maträtt")}
                          />
                          Maträtt
                        </label>
                        <label>
                          <input
                            type="radio"
                            name="meal-card-category"
                            value="Dessert"
                            checked={category === "Dessert"}
                            onChange={() => setCategory("Dessert")}
                          />
                          Dessert
                        </label>
                      </fieldset>}
                      <div className="field meal-code-field">
                        <label htmlFor="meal-card-number">Namn eller kortnummer</label>
                        <div className="meal-code-input-row">
                          <input
                            id="meal-card-number"
                            ref={codeInput}
                            value={code}
                            placeholder="Namn eller kortnummer…"
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            onChange={(event) => setCode(event.target.value)}
                          />
                          <QrScanButton
                            label="Skanna kortnummer med QR-kamera"
                            onClick={() => {
                              lastRegisteredScan.current = null;
                              navigateCalendar("quick", date, null, {
                                scan: true,
                              });
                            }}
                          />
                        </div>
                        {nameMatches.length > 0 && <div className="meal-search-results" role="listbox" aria-label="Receptträffar">{nameMatches.map((item) => <button key={item.id} type="button" role="option" aria-selected={code === item.id} onClick={() => { setCode(item.id); setCategory(item.id.startsWith("D") ? "Dessert" : "Maträtt"); }}>{item.id} · {item.name}</button>)}</div>}
                        {identifiedRecipe && <small className="meal-identified">Vald rätt: <strong>{identifiedRecipe.name}</strong> ({identifiedRecipe.id})</small>}
                      </div>
                      <label className="field meal-add-servings"><span>Portioner</span><input type="number" min="1" max="100" step="1" required value={addServings} onChange={(event) => setAddServings(event.target.value)} /></label>
                      <button
                        className="primary"
                        disabled={!identifiedRecipe || busy || !Number.isInteger(Number(addServings)) || Number(addServings) < 1 || Number(addServings) > 100}
                      >
                        Lägg till rätt
                      </button>
                    </form>
                    <div className="meal-actions meal-quick-options">
                      <label>
                        <input
                          type="checkbox"
                          checked={advance}
                          onChange={(event) => {
                            setAdvance(event.target.checked);
                            localStorage.setItem(
                              "matrik.autoAdvance",
                              String(event.target.checked),
                            );
                          }}
                        />{" "}
                        Gå automatiskt vidare till nästa dag
                      </label>
                      {undoId && (
                        <button
                          type="button"
                          className="secondary"
                          onClick={async () => {
                            if (
                              await send(
                                { type: "remove", id: undoId },
                                "Senaste registreringen ångrades.",
                              )
                            )
                              setUndoId(null);
                          }}
                        >
                          Ångra senaste
                        </button>
                      )}
                    </div>
                    <p className="meal-default-servings">
                      <span>
                        Standardantal: {plan.settings?.servings || 4} portioner
                      </span>
                      <a
                        href="?settings=standardportioner"
                        onClick={(event) => {
                          event.preventDefault();
                          onOpenPortionSettings();
                        }}
                      >
                        Ändra i inställningar
                      </a>
                    </p>
                    {scan && (
                      <div
                        className="meal-scan-view"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Skanna kort"
                      >
                        <header>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => closeCalendarLevel()}
                          >
                            <ArrowLeft size={17} aria-hidden="true" /> Registrering
                          </button>
                          <strong>{fullDate.format(asDate(date))}</strong>
                        </header>
                        <p>
                          {entries.length
                            ? entries
                                .map((entry) =>
                                  compactRecipeName(
                                    recipes.find(
                                      (item) => item.id === entry.recipeId,
                                    ),
                                    entry.recipeId,
                                  ),
                                )
                                .join(" · ")
                            : "Inga rätter planerade ännu"}
                        </p>
                        <Suspense
                          fallback={<p role="status">Startar QR-läsaren…</p>}
                        >
                          <CardScanner
                            accept={acceptScan}
                            registrationCount={scanRegistrationCount}
                            onCodeGone={() => {
                              lastRegisteredScan.current = null;
                            }}
                          />
                        </Suspense>
                        <div className="meal-scan-footer">
                          <strong>
                            {code
                              ? `${code} · ${compactRecipeName(
                                  active.find(
                                    (item) => item.id === cardRecipeId(code),
                                  ),
                                  "Okänd rätt",
                                )}`
                              : "Rikta kameran mot ett kort"}
                          </strong>
                          <label className="field"><span>Portioner</span><input type="number" min="1" max="100" step="1" required value={addServings} onChange={(event) => setAddServings(event.target.value)} /></label>
                          <button
                            type="button"
                            className="primary"
                            disabled={!identifiedRecipe || busy || !Number.isInteger(Number(addServings)) || Number(addServings) < 1 || Number(addServings) > 100}
                            onClick={() => add(code)}
                          >
                            Lägg till rätt
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={advanceQuickDate}
                          >
                            Nästa dag →
                          </button>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      className="secondary meal-shopping-link"
                      onClick={() => {
                        setScan(false);
                        setPeriod({
                          from: date,
                          to: shiftDate(weekStart(date), 6),
                        });
                        onViewChange("shopping");
                      }}
                    >
                      Gå till inköp från valt datum
                    </button>
                  </>
                )}
              </>
            )}
          </section>
        ) : (
          <section className="paper meal-shopping-panel">
            <nav className="meal-steps" aria-label="Steg i inköpsflödet">
              {["Urval", "Inventering", "Inköpslista"].map((label, index) => (
                <button
                  key={label}
                  type="button"
                  className={index === stepIndex ? "is-current" : ""}
                  aria-current={index === stepIndex ? "step" : undefined}
                  disabled={index > stepIndex || (index === 1 && !draft)}
                  onClick={() => goToStep(index)}
                >
                  <span aria-hidden="true">
                    {index < stepIndex ? (
                      <UiIcon name="check" size={16} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {label}
                </button>
              ))}
            </nav>
            <h2>
              {!draft || editingDraft
                ? "Urval"
                : phase === "home"
                  ? "Inventering"
                  : "Inköpslista"}
            </h2>
            {stepIndex === 0 && <div className="meal-selection-options meal-flow-options" role="radiogroup" aria-label="Vad vill du inventera?">
              <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "new"} onChange={() => setInventoryMode("new")} /><span><strong>Inventera nya måltider</strong><small>Ännu inte inventerade måltider</small></span></label>
              <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "all"} onChange={() => setInventoryMode("all")} /><span><strong>Inventera allt på nytt</strong><small>Alla återstående måltider</small></span></label>
              <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "ingredient"} onChange={() => setInventoryMode("ingredient")} /><span><strong>Kontrollera en ingrediens</strong><small>Samlat behov för en vara</small></span></label>
            </div>}
            {stepIndex === 0 && todayEntries.length > 0 && (
              <section className="meal-cooked-today">
                <h3>Vilka rätter har redan lagats idag?</h3>
                {todayEntries.map((entry) => <label className="meal-select-entry" key={entry.id}>
                  <input type="checkbox" checked={cookedToday.includes(entry.id)} onChange={(event) => setCookedOverride((current) => event.target.checked ? [...new Set([...(current ?? cookedToday), entry.id])] : (current ?? cookedToday).filter((id) => id !== entry.id))} />
                  {recipes.find((recipe) => recipe.id === entry.recipeId)?.name || entry.recipeId}
                </label>)}
              </section>
            )}
            {stepIndex === 0 && inventoryMode === "all" && remainingEntries.length > 0 && (
              <div className="meal-selection meal-reinventory-start">
                <p>Alla återstående måltider inventeras, även tidigare färdighandlade. Inköpslistan räknas om. Genomförda inköp sparas och Avbryt återställer föregående lista.</p>
                <button
                  type="button"
                  className="primary meal-selection-submit"
                  disabled={!remainingEntries.length}
                  onClick={beginFullReinventory}
                >
                  Inventera alla återstående måltider på nytt
                </button>
              </div>
            )}
            {stepIndex === 0 && inventoryMode === "ingredient" && (
              <div className="meal-selection">
                <p>Samlat behov för alla återstående rätter. Bara den valda varans tidigare svar ersätts; genomförda inköp sparas.</p>
                {remainingIngredients.length > 0 ? (
                    <div className="meal-actions">
                      <label className="field">
                        <span>Vara</span>
                        <select
                          value={ingredientKey}
                          onChange={(event) =>
                            setIngredientKey(event.target.value)
                          }
                        >
                          <option value="">Välj vara</option>
                          {remainingIngredients.map((item) => (
                            <option key={item.key} value={item.key}>
                              {item.name} ·{" "}
                              {item.checkOnly
                                ? "efter behov"
                                : `${formatAmount(item.amount)} ${item.unit}`}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="secondary"
                        disabled={!ingredientKey}
                        onClick={beginIngredientCheck}
                      >
                        Kontrollera vald vara
                      </button>
                    </div>
                  ) : <p>Inga ingredienser att kontrollera.</p>}
              </div>
            )}
            {stepIndex === 0 && inventoryMode === "new" && editingDraft && draft && (
              <DraftMealEditor
                draft={draft}
                entries={plan.entries}
                pending={pending}
                shortcuts={shortcuts}
                coveredEntries={coveredEntries}
                preselectedReinventory={reinventorySelected}
                recipes={recipes}
                send={send}
                close={() => {
                  setEditingDraft(false);
                  setReinventorySelected([]);
                }}
              />
            )}
            {!draft && inventoryMode === "new" &&
              (pending.length ? (
                <div className="meal-selection">
                  <p className="meal-selection-intro">
                    <strong>
                      {mealCount(pending.length)} kvar att handla för
                    </strong>
                    <span>{selectionPeriod(pending)}</span>
                  </p>
                  <div
                    className="meal-selection-options"
                    role="radiogroup"
                    aria-label="Måltider att inventera"
                  >
                    <label className="meal-selection-option">
                      <input
                        type="radio"
                        name="inventory-selection"
                        checked={activeSelectionMode === "all"}
                        onChange={() => setSelectionMode("all")}
                      />
                      <span>
                        <strong>Alla kommande</strong>
                        <small>
                          {selectionPeriod(pending)} ·{" "}
                          {mealCount(pending.length)}
                        </small>
                      </span>
                    </label>
                    {shortcuts.map((option) => (
                      <label className="meal-selection-option" key={option.id}>
                        <input
                          type="radio"
                          name="inventory-selection"
                          checked={
                            activeSelectionMode === "quick" &&
                            quickId === option.id
                          }
                          onChange={() => {
                            setQuickId(option.id);
                            setSelectionMode("quick");
                          }}
                        />
                        <span>
                          <strong>{option.label}</strong>
                          <small>
                            {selectionPeriod(option.entries)} ·{" "}
                            {mealCount(option.entries.length)}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                  <details className="weekly-choices meal-custom-selection">
                    <summary>Välj själv</summary>
                    <div className="meal-custom-options">
                      <label>
                        <input
                          type="radio"
                          name="inventory-selection"
                          checked={activeSelectionMode === "range"}
                          onChange={() => setSelectionMode("range")}
                        />
                        Datumintervall
                      </label>
                      {activeSelectionMode === "range" && (
                        <div className="meal-actions meal-period">
                          <label className="field">
                            <span>Från och med</span>
                            <SwedishDateInput
                              required
                              value={period.from}
                              onChange={(next) =>
                                setPeriod({
                                  from: next,
                                  to: period.to < next ? next : period.to,
                                })
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Till och med</span>
                            <SwedishDateInput
                              required
                              value={period.to}
                              onChange={(next) =>
                                setPeriod({ ...period, to: next })
                              }
                            />
                          </label>
                        </div>
                      )}
                      <label>
                        <input
                          type="radio"
                          name="inventory-selection"
                          checked={activeSelectionMode === "days"}
                          onChange={() => setSelectionMode("days")}
                        />
                        Enskilda dagar
                      </label>
                      {activeSelectionMode === "days" &&
                        pendingDays.map((day) => (
                          <label className="meal-select-entry" key={day}>
                            <input
                              type="checkbox"
                              checked={selectedDays.includes(day)}
                              onChange={(event) =>
                                setSelectedDays((current) =>
                                  event.target.checked
                                    ? [...current, day]
                                    : current.filter((value) => value !== day),
                                )
                              }
                            />
                            {experienceDate.format(asDate(day))} ·{" "}
                            {mealCount(
                              pending.filter((entry) => entry.date === day)
                                .length,
                            )}
                          </label>
                        ))}
                      <label>
                        <input
                          type="radio"
                          name="inventory-selection"
                          checked={activeSelectionMode === "meals"}
                          onChange={() => setSelectionMode("meals")}
                        />
                        Enskilda måltider
                      </label>
                      {activeSelectionMode === "meals" &&
                        pending.map((entry) => (
                          <label className="meal-select-entry" key={entry.id}>
                            <input
                              type="checkbox"
                              checked={selectedMeals.includes(entry.id)}
                              onChange={(event) =>
                                setSelectedMeals((current) =>
                                  event.target.checked
                                    ? [...current, entry.id]
                                    : current.filter((id) => id !== entry.id),
                                )
                              }
                            />
                            {experienceDate.format(asDate(entry.date))} ·{" "}
                            {recipes.find(
                              (recipe) => recipe.id === entry.recipeId,
                            )?.name || entry.recipeId}
                          </label>
                        ))}
                      {["range", "days", "meals"].includes(
                        activeSelectionMode,
                      ) && (
                        <p className="meal-selection-detail">
                          {selectedEntries.length
                            ? `${selectionPeriod(selectedEntries)} · ${mealCount(selectedEntries.length)}`
                            : "Inga rätter valda."}
                        </p>
                      )}
                    </div>
                  </details>
                  <button
                    type="button"
                    className="primary meal-selection-submit"
                    disabled={!selectedEntries.length}
                    onClick={beginInventory}
                  >
                    Börja inventera · {mealCount(selectedEntries.length)}
                  </button>
                </div>
              ) : (
                <p className="meal-selection-empty" role="status">
                  Inga nya planerade rätter behöver inventeras.
                </p>
              ))}
            {stepIndex === 0 && inventoryMode === "all" && !draft && (
              <ReinventoryChoices
                entries={coveredEntries}
                recipes={recipes}
                selected={reinventorySelected}
                onToggle={(id) =>
                  setReinventorySelected((current) =>
                    current.includes(id)
                      ? current.filter((value) => value !== id)
                      : [...current, id],
                  )
                }
                action={
                  <>
                    <p className="meal-selection-detail">
                      Valda rätters ingredienser kontrolleras mot alla
                      återstående rätter som delar dem. Andra inventeringssvar
                      behålls. Inköpslistan räknas om; inköpshistoriken sparas.
                      Avbrott återställer listan.
                    </p>
                    <button
                      type="button"
                      className="primary"
                      disabled={
                        !reinventorySelected.some((id) =>
                          coveredEntries.some((entry) => entry.id === id),
                        )
                      }
                      onClick={beginReinventory}
                    >
                      Börja inventera på nytt ·{" "}
                      {mealCount(reinventorySelected.length)}
                    </button>
                  </>
                }
              />
            )}
            {draft && !editingDraft && (
              <>
                <details className="weekly-choices meal-draft-overview">
                  <summary>
                    {draft.from
                      ? rangeLabel(draft.from, draft.to)
                      : "Manuella varor"}{" "}
                    · {Object.keys(draft.meals).length}{" "}
                    {Object.keys(draft.meals).length === 1
                      ? "tillfälle"
                      : "tillfällen"}
                  </summary>
                  <ul>
                    {plan.entries
                      .filter((entry) => draft.meals[entry.id])
                      .sort((a, b) => a.date.localeCompare(b.date))
                      .map((entry) => (
                        <li key={entry.id}>
                          {experienceDate.format(asDate(entry.date))} ·{" "}
                          {compactRecipeName(
                            recipes.find((item) => item.id === entry.recipeId),
                            entry.recipeId,
                          )}{" "}
                          · {entry.servings} port.
                        </li>
                      ))}
                  </ul>
                </details>
                {phase === "bought" && (
                  <button
                    type="button"
                    className="secondary meal-reopen-inventory"
                    onClick={() => goToStep(1)}
                  >
                    <ArrowLeft size={17} aria-hidden="true" /> Ändra inventering
                  </button>
                )}
                {stale ? (
                  <div className="notice">
                    <p>
                      Receptets behov har ändrats. Uppdatera listan för att
                      fortsätta.
                    </p>
                    <button
                      className="secondary"
                      onClick={() =>
                        send({
                          type: "generate",
                          from: draft.from,
                          to: draft.to,
                          replace: true,
                        })
                      }
                    >
                      Skapa om listan
                    </button>
                  </div>
                ) : (
                  <p>
                    {phase === "home"
                      ? "Bocka av det som finns hemma. Ange mängden om du har mindre än vad som behövs."
                      : "Bocka av det du har köpt. Du kan bekräfta även ett delvis genomfört inköp."}
                  </p>
                )}
                {bulkState.items.length > 0 && (
                  <div className="meal-bulk-actions">
                    <label className="meal-bulk-toggle">
                      <input
                        type="checkbox"
                        aria-label={phase === "home" ? "Markera alla ingredienser" : "Markera alla varor"}
                        checked={bulkState.checked}
                        ref={(node) => {
                          if (node)
                            node.indeterminate = bulkState.indeterminate;
                        }}
                        aria-checked={
                          bulkState.indeterminate ? "mixed" : bulkState.checked
                        }
                        onChange={() => requestBulk(nextBulkMode)}
                      />
                      <span aria-hidden="true">Alla</span>
                    </label>
                    <span className="meal-bulk-count">
                      {bulkState.fullCount} av {bulkState.items.length}
                    </span>
                  </div>
                )}
                {(phase === "home" ? draft.items : shoppingItems).map(
                  (item) => (
                    <ShoppingItem
                      key={`${draft.id}:${item.key}`}
                      item={item}
                      check={draft.checks[item.key] || {}}
                      phase={phase}
                      setCheck={(field, value) =>
                        queueCheck({
                          type: "check",
                          id: draft.id,
                          key: item.key,
                          field,
                          value,
                        })
                      }
                    />
                  ),
                )}
                {phase === "home" && (
                  <div className="meal-actions meal-finish">
                    <button
                      type="button"
                      className="primary"
                      disabled={stale || Boolean(checkError)}
                      onClick={() =>
                        changeStage(
                          { type: "finalizeInventory", id: draft.id },
                          "Inventeringen är slutförd. Inköpslistan visar det som återstår att köpa.",
                        )
                      }
                    >
                      Slutför inventering och visa inköpslista
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        send({ type: "cancelInventory", id: draft.id })
                      }
                    >
                      Avbryt inventeringen
                    </button>
                  </div>
                )}
                {phase === "bought" && (
                  <>
                    {shoppingItems.length === 0 && (
                      <p className="meal-selection-empty">
                        Alla ingredienser finns hemma. Lägg till andra varor vid
                        behov.
                      </p>
                    )}
                    <section className="meal-manual">
                      <h3>Andra varor · {draft.manual.length}</h3>
                      {draft.manual.map((row) => (
                        <div className="meal-actions" key={row.id}>
                          <label>
                            <input
                              type="checkbox"
                              checked={Boolean(draft.checks[row.id]?.bought)}
                              onChange={(event) =>
                                queueCheck({
                                  type: "check",
                                  id: draft.id,
                                  key: row.id,
                                  field: "bought",
                                  value: event.target.checked,
                                })
                              }
                            />{" "}
                            {row.name}
                            {row.amount && ` · ${row.amount}`}
                            {row.comment && ` · ${row.comment}`}
                          </label>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              setManualKey(row.id);
                              setManualName(row.name);
                              setManualAmount(row.amount);
                              setManualComment(row.comment || "");
                              if (manualDetailsRef.current)
                                manualDetailsRef.current.open = true;
                            }}
                          >
                            Redigera
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() =>
                              send({
                                type: "manual",
                                id: draft.id,
                                key: row.id,
                                remove: true,
                              })
                            }
                          >
                            Ta bort
                          </button>
                        </div>
                      ))}
                      <details
                        ref={manualDetailsRef}
                        className="weekly-choices meal-add-manual"
                      >
                        <summary>Lägg till eller redigera vara</summary>
                        <form
                          className="meal-actions"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            if (
                              await send({
                                type: "manual",
                                id: draft.id,
                                key: manualKey,
                                name: manualName,
                                amount: manualAmount,
                                comment: manualComment,
                              })
                            ) {
                              setManualKey(null);
                              setManualName("");
                              setManualAmount("");
                              setManualComment("");
                            }
                          }}
                        >
                          <input
                            aria-label="Varans namn"
                            placeholder="Lägg till vara"
                            value={manualName}
                            onChange={(event) =>
                              setManualName(event.target.value)
                            }
                          />
                          <input
                            aria-label="Mängd"
                            placeholder="Mängd (valfritt)"
                            value={manualAmount}
                            onChange={(event) =>
                              setManualAmount(event.target.value)
                            }
                          />
                          <input
                            aria-label="Kommentar till varan"
                            placeholder="Kommentar (valfritt)"
                            value={manualComment}
                            onChange={(event) =>
                              setManualComment(event.target.value)
                            }
                          />
                          <button className="secondary">
                            {manualKey ? "Spara vara" : "Lägg till"}
                          </button>
                        </form>
                      </details>
                    </section>
                    <div className="meal-actions">
                      <button
                        type="button"
                        className="primary shopping-action"
                        onClick={
                          canShareText ? shareShoppingList : copyShoppingList
                        }
                      >
                        {canShareText ? (
                          <Share2 size={17} aria-hidden="true" />
                        ) : (
                          <Copy size={17} aria-hidden="true" />
                        )}
                        {canShareText ? "Dela" : "Kopiera"}
                      </button>
                      <details
                        ref={shareMenuRef}
                        className="shopping-share-menu"
                      >
                        <summary
                          className="secondary shopping-action shopping-more-action"
                          aria-label="Fler alternativ för inköpslistan"
                          onClick={(event) => {
                            event.preventDefault();
                            if (shareMenuRef.current.open) closeShareMenu();
                            else {
                              window.history.pushState(
                                {
                                  ...window.history.state,
                                  matrikShareMenu: true,
                                },
                                "",
                                window.location.href,
                              );
                              shareMenuRef.current.open = true;
                            }
                          }}
                        >
                          <Ellipsis size={20} aria-hidden="true" />
                        </summary>
                        <div
                          className="shopping-share-options"
                          onClickCapture={() => closeShareMenu()}
                        >
                          {canShareText && (
                            <button
                              type="button"
                              className="secondary"
                              onClick={copyShoppingList}
                            >
                              Kopiera
                            </button>
                          )}
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              const link = document.createElement("a");
                              link.href = URL.createObjectURL(
                                new Blob([exportText], { type: "text/plain" }),
                              );
                              link.download = "matrik-inkopslista.txt";
                              link.click();
                              setTimeout(
                                () => URL.revokeObjectURL(link.href),
                                1000,
                              );
                            }}
                          >
                            Spara som textfil
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              const blob = new Blob(
                                ["\ufeff", shoppingListCsv(draft)],
                                { type: "text/csv;charset=utf-8" },
                              );
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = "matrik-inkopslista.csv";
                              link.click();
                              setTimeout(() => URL.revokeObjectURL(url), 1000);
                            }}
                          >
                            Spara som CSV
                          </button>
                        </div>
                      </details>
                    </div>
                    <details className="weekly-choices meal-shopping-comment">
                      <summary>Kommentar till inköpet</summary>
                      <label className="field">
                        <span className="sr-only">Kommentar till inköpet</span>
                        <textarea
                          key={draft.id}
                          defaultValue={draft.comment || ""}
                          onBlur={(event) => {
                            if (event.target.value !== (draft.comment || ""))
                              send({
                                type: "comment",
                                id: draft.id,
                                text: event.target.value,
                              });
                          }}
                        />
                      </label>
                    </details>
                    <div className="meal-actions meal-finish">
                      <button
                        className="primary"
                        disabled={stale || Boolean(checkError)}
                        onClick={openFinishDialog}
                      >
                        Bekräfta genomfört inköp
                      </button>
                      <button
                        className="secondary"
                        onClick={() => {
                          if (
                            window.confirm(
                              "Avbryt inköpsplaneringen? Den öppna inköpslistan och dess avbockningar tas bort. Måltidsplaneringen och tidigare bekräftade inköp sparas.",
                            )
                          )
                            send({ type: "discard", id: draft.id });
                        }}
                      >
                        Avbryt inköpsplaneringen
                      </button>
                      {unchecked > 0 && (
                        <small>
                          {unchecked}{" "}
                          {unchecked === 1
                            ? "vara är ännu inte täckt."
                            : "varor är ännu inte täckta."}
                        </small>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            {stepIndex === 0 && plan.history.length > 0 && (
              <details className="meal-history">
                <summary>Avslutade inköp</summary>
                <ul>
                  {plan.history.map((item) => (
                    <li key={item.id}>
                      {item.from
                        ? rangeLabel(item.from, item.to)
                        : shortDate.format(new Date(item.finishedAt))}{" "}
                      · {item.count || item.mealIds?.length || 0}{" "}
                      {(item.count || item.mealIds?.length) === 1
                        ? "tillfälle"
                        : "tillfällen"}{" "}
                      · klart {shortDate.format(new Date(item.finishedAt))}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
      </fieldset>
      <RecipeImageLightbox
        image={fullImage}
        onClose={() => {
          if (window.history.state?.matrikCalendar) window.history.back();
          else setFullImage(null);
        }}
      />
      <dialog
        ref={finishDialogRef}
        className="meal-bulk-dialog meal-finish-dialog"
        aria-labelledby="meal-finish-dialog-title"
        onCancel={() => setFinishDialog(null)}
      >
        {finishDialog && (
          <>
            <h2 id="meal-finish-dialog-title">Bekräfta genomfört inköp</h2>
            <div className="meal-bulk-choices">
              {purchaseState === "none" ? (
                <>
                  <p>Inga varor är markerade som inköpta.</p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(true)}
                  >
                    Ja, allt är inköpt
                    <small>Alla varor registreras som köpta.</small>
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={choosePartialPurchase}
                  >
                    Delvis genomfört inköp
                    <small>
                      Gå tillbaka till listan och markera det du köpt.
                    </small>
                  </button>
                </>
              ) : purchaseState === "all" ? (
                <>
                  <p>
                    {purchaseProgress.total === 1
                      ? "Den enda varan är helt inköpt."
                      : `Samtliga ${purchaseProgress.total} varor är helt inköpta.`}
                    Inköpet kommer att avslutas.
                  </p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(false)}
                  >
                    Bekräfta inköp
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {purchaseProgress.complete} av {purchaseProgress.total}{" "}
                    varor helt inköpta. {purchaseRemaining}{" "}
                    {purchaseRemaining === 1 ? "vara" : "varor"} återstår att
                    köpa.
                    {purchasePartial > 0 && (
                      <>
                        {" "}
                        {purchasePartial}{" "}
                        {purchasePartial === 1
                          ? "vara är delvis inköpt"
                          : "varor är delvis inköpta"}
                        .
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(false)}
                  >
                    Bekräfta markerade inköp
                    <small>
                      Sparade markeringar och exakta mängder registreras. Resten
                      ligger kvar på inköpslistan.
                    </small>
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void confirmPurchase(true)}
                  >
                    Allt är inköpt
                    <small>
                      Även kvarstående behov räknas som köpt. Otillräckliga
                      delmängder ersätts med full mängd; redan tillräckliga
                      exakta mängder bevaras.
                    </small>
                  </button>
                </>
              )}
              <button
                type="button"
                className="meal-bulk-cancel"
                onClick={() => setFinishDialog(null)}
              >
                Avbryt
              </button>
            </div>
          </>
        )}
      </dialog>
      <dialog
        ref={bulkDialogRef}
        className="meal-bulk-dialog"
        aria-labelledby="meal-bulk-dialog-title"
        onCancel={() => setBulkDialog(null)}
        onClose={() => setBulkDialog(null)}
      >
        {bulkDialog && (
          <>
            <h2 id="meal-bulk-dialog-title">Manuellt angivna mängder</h2>
            <p>
              Det finns {bulkDialog.count}{" "}
              {phase === "home"
                ? bulkDialog.count === 1
                  ? "ingrediens"
                  : "ingredienser"
                : bulkDialog.count === 1
                  ? "vara"
                  : "varor"}{" "}
              med manuellt angiven mängd. Hur vill du hantera dessa?
            </p>
            <div className="meal-bulk-choices">
              <button
                type="button"
                className="primary"
                onClick={() => bulkAction(bulkDialog.mode, true)}
              >
                Behåll manuellt angivna mängder
                <small>
                  {bulkDialog.mode === "all"
                    ? `Markera övriga som ${phase === "home" ? "tillräckliga" : "köpta"}. Angivna mängder och deras tillstånd behålls.`
                    : "Avmarkera övriga. Angivna mängder och deras tillstånd behålls."}
                </small>
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => bulkAction(bulkDialog.mode, false)}
              >
                {bulkDialog.mode === "all"
                  ? phase === "home"
                    ? "Markera alla som tillräckliga"
                    : "Markera alla som köpta"
                  : "Avmarkera och återställ alla"}
                <small>
                  {bulkDialog.mode === "all"
                    ? "Markera även dessa och töm mängdfälten. Platshållaren Minst X visas."
                    : "Avmarkera samtliga och ta bort alla angivna mängder."}
                </small>
              </button>
              <button
                type="button"
                className="meal-bulk-cancel"
                onClick={() => setBulkDialog(null)}
              >
                Avbryt
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
