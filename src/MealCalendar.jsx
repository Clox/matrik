import { householdRecipes } from "../shared/catalog-privacy.js";
import { purchaseCost } from "../shared/pricing.js";
import IngredientIcon from "./IngredientIcon.jsx";
import { t, translate } from "./language.jsx";
import React, {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Coins, Copy, Ellipsis, History, Share2, UserRound, X } from "lucide-react";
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
  remainingPurchase,
  shoppingList,
} from "../shared/shopping-list.js";
import { formatKitchenQuantity } from "../shared/quantity-engine.js";
import { grammaticalUnit } from "../shared/ingredient-label.js";
import {
  shareShoppingListText,
  shoppingListText,
  shoppingListCsv,
} from "../shared/shopping-export.js";
import { currentRecipes } from "../shared/recipe-status.js";
import MealChoices from "./MealChoices.jsx";
import BackNavigation from "./BackNavigation.jsx";
import MiniCalendar from "./MiniCalendar.jsx";
import DateField from "./DateField.jsx";
import { localeDate } from "./locale-date.js";
import { catalogText, displayLanguage, displayMeasure, ingredientName, recipeName } from "./catalog-language.js";
import { ingredientMatchesSearch, rankRecipeMatches } from "./catalog-search.js";
import MatrikDialog from "./MatrikDialog.jsx";
import { dialogCopy } from "./dialog-copy.js";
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
import { apiResponseError, readApiJson, validateMealPlanUpdate } from "./api-response.js";
import { localQueueKey, mealPlanUrl } from "./household-context.js";
import { planCost, roundedKronor } from "../shared/pricing.js";
import { calendarDays } from "../shared/calendar-window.js";
import { calendarColumns, calendarMonths } from "../shared/calendar-layout.js";
import { savedInventoryEnd, inventoryWindow as selectedInventoryWindow, withinInventoryWindow } from "../shared/inventory-period.js";
import { validServings } from "../shared/portions.js";
import { quickUndoReturnDate } from "./quick-undo-date.js";
import { swipeDayOffset } from "./day-swipe.js";

const CardScanner = lazy(() => import("./CardScanner.jsx"));
const shortDate = localeDate({
  day: "numeric",
  month: "short",
});
const feedbackDate = localeDate({ day: "numeric", month: "long" });
const fullDate = localeDate({
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const experienceDate = localeDate({
  day: "numeric",
  month: "short",
  year: "numeric",
});
const weekday = localeDate({ weekday: "short" });
const fullWeekday = localeDate({ weekday: "long" });
const monthTitle = localeDate({
  month: "long",
  year: "numeric",
});
const costDate = localeDate({
  day: "numeric",
  month: "long",
  year: "numeric",
});
const costMonth = localeDate({ month: "long" });
const compactCostMonth = localeDate({ month: "short" });
function compactCostRangeLabel(from, to, today) {
  const first = asDate(from);
  const last = asDate(to);
  const month = (date) => compactCostMonth.format(date);
  const year = last.getFullYear() !== asDate(today).getFullYear()
    ? ` ${last.getFullYear()}`
    : "";
  if (first.getFullYear() === last.getFullYear() && first.getMonth() === last.getMonth())
    return `${first.getDate()}–${last.getDate()} ${month(last)}${year}`;
  return `${first.getDate()} ${month(first)} – ${last.getDate()} ${month(last)}${year}`;
}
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
  recipeName(recipe, true) || fallback;
const sameValue = (left, right) =>
  JSON.stringify(left) === JSON.stringify(right);
const canUndoRegistration = (plan, registration) => {
  if (!plan || !registration) return false;
  const entry = plan.entries.find((item) => item.id === registration.id);
  return Boolean(entry && entry.date === registration.date && entry.recipeId === registration.recipeId && entry.servings === registration.servings && !entry.comment && sameValue(entry.choices, {}) && !plan.bought?.[entry.id] && !plan.coverage?.[entry.id] && !plan.draft?.meals?.[entry.id]);
};
function actionDependency(plan, action) {
  const entry = plan.entries.find((item) => item.id === action.id) || null;
  const draft = plan.draft;
  if (action.type === "privateIngredient")
    return action.operation === "remove" ? { line: (plan.privateIngredients?.[action.recipeId] || []).find(l => l.id === action.id) || null } : {};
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
const calendarNavigation = {
  date: null,
  anchor: null,
  days: 30,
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
  planned: "Ej inventerad",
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
const mealCount = (count) => `${count} ${count === 1 ? t("rätt") : t("rätter")}`;
const selectionPeriod = (entries) => {
  if (!entries.length) return "";
  const dates = entries.map((entry) => entry.date).sort();
  return experienceDate.formatRange(asDate(dates[0]), asDate(dates.at(-1)));
};
const quantityText = (amount, unit) => {
  if (amount == null) return "";
  return formatKitchenQuantity(amount, unit, null, displayLanguage());
};
const validSwedishDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(asDate(value)) === value;
function closeDialogOnBackdrop(event, close) {
  if (event.target !== event.currentTarget) return;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
}

function PlannedMealCard({ entry, recipe, status, send, onOpenRecipe, onRemove, onReinventory }) {
  const [servings, setServings] = useState(String(entry.servings));
  const [servingError, setServingError] = useState("");
  const [moveDate, setMoveDate] = useState(entry.date);
  const [copyDate, setCopyDate] = useState(shiftDate(entry.date, 1));
  const [comment, setComment] = useState(entry.comment || "");
  const [action, setAction] = useState("");
  const menu = useRef(null);
  const card = useRef(null);
  const content = useRef(null);
  useEffect(() => {
    const panel = card.current;
    const information = content.current;
    if (!panel || !information) return;
    const resize = () => {
      const gap = 9;
      const padding = parseFloat(getComputedStyle(panel).paddingLeft) + parseFloat(getComputedStyle(panel).paddingRight);
      const available = panel.clientWidth - padding - gap - 154;
      const width = Math.max(0, Math.min(information.offsetHeight * 4 / 3, available, 240));
      panel.style.setProperty("--meal-image-width", `${Math.floor(width)}px`);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(panel);
    observer.observe(information);
    resize();
    return () => observer.disconnect();
  }, []);
  useEffect(() => setServings(String(entry.servings)), [entry.servings]);
  useEffect(() => setComment(entry.comment || ""), [entry.comment]);
  useEffect(() => setCopyDate(shiftDate(entry.date, 1)), [entry.date]);
  useEffect(() => {
    const close = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown") {
        if (!menu.current?.contains(event.target)) menu.current?.removeAttribute("open");
        if (!card.current?.contains(event.target)) setAction("");
        return;
      }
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
    if (!validServings(servings)) {
      setServings(String(entry.servings));
      setServingError(servings ? t("Ange ett heltal mellan 1 och 100.") : t("Föregående portionsantal återställdes."));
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
    <article className="meal-quick-card planned-meal-card" ref={card} id={`meal-entry-${entry.id}`}>
      <div className="meal-quick-card-main">
        <span className="meal-quick-thumbnail"><img src={recipeImageUrl(recipe || entry.recipeId, "thumb")} alt="" loading="lazy" style={displayImageStyle(recipe?.webImageFocus)} /></span>
        <div className="meal-quick-content" ref={content}>
          <button type="button" className="meal-quick-title" onClick={() => onOpenRecipe(entry)}>
            {recipeName(recipe) || entry.recipeId}
          </button>
          <div className="meal-quick-meta">
            <button type="button" className="meal-quick-recipe" onClick={() => onOpenRecipe(entry)}><small>{entry.recipeId}</small><span>{t("Visa recept")}</span></button>
            <span className={`meal-day-status is-${status}`}><StatusIcon status={status} /> {t(statusText[status])}</span>
          </div>
          <div className="meal-quick-controls">
            <label className="meal-quick-servings"><span>{t("Portioner")}</span>
              <input type="text" inputMode="numeric" autoComplete="off" aria-label={`${t("Portioner för")} ${recipeName(recipe) || entry.recipeId}`} value={servings}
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
              <summary aria-label={`${t("Fler åtgärder för")} ${recipeName(recipe) || entry.recipeId}`}><Ellipsis size={19} aria-hidden="true" /></summary>
              <div>
                <button type="button" onClick={() => choose("move")}>{t("Flytta till annan dag")}</button>
                <button type="button" onClick={() => choose("copy")}>{t("Kopiera till annan dag")}</button>
                <button type="button" onClick={() => choose("choices")}>{t("Anpassa ingredienser")}</button>
                <button type="button" onClick={() => choose("comment")}>{t("Kommentar")}</button>
                {status === "done" && onReinventory && <button type="button" onClick={() => { closeMenu(); onReinventory(entry.id); }}>{t("Inventera på nytt")}</button>}
              </div>
            </details>
            <button type="button" className="secondary meal-quick-remove" aria-label={`${t("Ta bort")} ${recipeName(recipe) || entry.recipeId} ${t("från planeringen")}`} title={t("Ta bort från planeringen")} onClick={() => onRemove(entry, recipe)}><X size={18} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      {entry.comment && action !== "comment" && <p className="meal-day-comment">{entry.comment}</p>}
      {servingError && <small className="notice" role="alert">{servingError}</small>}
      {action === "move" && <form className="meal-quick-action" onSubmit={(event) => { event.preventDefault(); void send({ type: "edit", id: entry.id, change: { date: moveDate } }); closeMenu(); }}>
        <div className="field"><span>{t("Flytta till")}</span><DateField aria-label={t("Flytta till")} required value={moveDate} onChange={(event) => setMoveDate(event.target.value)} /></div>
        <button className="secondary" disabled={moveDate === entry.date}>{t("Flytta")}</button>
      </form>}
      {action === "copy" && <form className="meal-quick-action" onSubmit={(event) => { event.preventDefault(); void send({ type: "copy", id: entry.id, date: copyDate }, t("Rätten kopierades utan inköpsstatus.")); closeMenu(); }}>
        <div className="field"><span>{t("Kopiera till")}</span><DateField aria-label={t("Kopiera till")} required value={copyDate} onChange={(event) => setCopyDate(event.target.value)} /></div>
        <button className="secondary" disabled={copyDate === entry.date}>{t("Kopiera")}</button>
      </form>}
      {action === "choices" && recipe && <div className="meal-quick-action"><MealChoices defaultOpen entry={entry} recipe={recipe} updateChoice={(index, patch) => void send({ type: "edit", id: entry.id, change: { choices: applyIngredientChoice(entry, recipe, index, patch).choices } })} /></div>}
      {action === "comment" && <form className="meal-quick-action" onSubmit={(event) => { event.preventDefault(); void send({ type: "edit", id: entry.id, change: { comment: comment.trim() } }); closeMenu(); }}>
        <label>{t("Kommentar")} <textarea rows="2" maxLength="2000" value={comment} onChange={(event) => setComment(event.target.value)} /></label>
        <button className="secondary" disabled={comment.trim() === (entry.comment || "")}>{t("Spara kommentar")}</button>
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
  onRemove,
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
          <strong>{recipeName(recipe) || t("Recept saknas")}</strong>
          <span>
            {entry.recipeId} · {entry.servings} {t("port. ·")}{" "}
            {covered
              ? t("Färdighandlad")
              : pending
                ? t("Inköp väntar")
                : t("Planerad, inte färdighandlad")}
          </span>
        </div>
      </div>
      {covered && onReinventory && (
        <button
          type="button"
          className="secondary meal-reinventory-link"
          onClick={() => onReinventory(entry.id)}
        >{t("Inventera på nytt")}</button>
      )}
      <form
        className="meal-comment"
        onSubmit={(event) => {
          event.preventDefault();
          edit({ comment: comment.trim() });
        }}
      >
        <label className="field">
          <span>{t("Kommentar")}</span>
          <textarea
            rows="2"
            maxLength="2000"
            value={comment}
            placeholder={t("Skriv en kommentar till tillfället")}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        {comment !== entry.comment && (
          <button className="secondary">{t("Spara kommentar")}</button>
        )}
      </form>
      <details className="weekly-choices">
        <summary className="meal-summary">
          <span className="meal-summary-heading">
            <span className="meal-summary-title">{t("Datum och portioner")}</span>
            <span className="meal-summary-count">{entry.servings} {t("port.")}</span>
          </span>
        </summary>
        <form
          className="meal-actions meal-entry-edit"
          onSubmit={(event) => {
            event.preventDefault();
            edit({ date, servings: Number(servings) });
          }}
        >
          <div className="field">
            <span>{t("Datum")}</span>
            <DateField aria-label={t("Datum")} required value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <label className="field">
            <span>{t("Portioner")}</span>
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
          >{t("Spara")}</button>
        </form>
        <button
          type="button"
          className="secondary"
          onClick={() =>
            send(
              { type: "copy", id: entry.id, date },
              t("Rätten kopierades utan inköpsstatus."),
            )
          }
        >{t("Kopiera")}</button>
        <label className="field">
          <span>{t("Byt plats med")}</span>
          <select
            value=""
            onChange={(event) =>
              event.target.value &&
              send({ type: "swap", id: entry.id, otherId: event.target.value })
            }
          >
            <option value="">{t("Välj rätt")}</option>
            {allEntries
              .filter((item) => item.id !== entry.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.date} ·{" "}
                  {recipeName(recipes.find((recipe) => recipe.id === item.recipeId))}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>{t("Byt recept")}</span>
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
                {recipeName(item)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="secondary"
          onClick={() => onRemove(entry, recipe)}
        >{t("Ta bort från dagen")}</button>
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
            <span className="meal-summary-title">{t("Permanent receptanteckning")}</span>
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
            <span>{t("Anteckning för alla tillfällen")}</span>
            <textarea
              rows="2"
              maxLength="2000"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button className="secondary" disabled={note === (recipeNote || "")}>{t("Spara receptanteckning")}</button>
        </form>
      </details>
      <details className="weekly-choices">
        <summary className="meal-summary">
          <span className="meal-summary-heading">
            <span className="meal-summary-title">{t("Erfarenheter av rätten")}</span>
            {latestExperience && (
              <span className="meal-summary-preview">
                {experienceDate.format(asDate(latestExperience.date))} ·{" "}
                {latestExperience.text.replace(/\s+/g, " ").trim()}
              </span>
            )}
            <span className="meal-summary-count">
              {recipeExperiences.length}{t("st")}</span>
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
            <span>{t("Ny erfarenhet efter tillagning")}</span>
            <textarea name="experience" rows="2" maxLength="2000" />
          </label>
          <button className="secondary">{t("Spara erfarenhet")}</button>
        </form>
      </details>
    </article>
  );
}

function ReinventoryChoices({ entries, recipes, selected, onToggle, action }) {
  if (!entries.length) return null;
  return (
    <details className="weekly-choices meal-reinventory">
      <summary>{t("Inventera på nytt")}{selected.length ? ` · ${mealCount(selected.length)} valda` : ""}
      </summary>
      <p>{t("Välj färdighandlade måltider. Gemensamma varor räknas för alla återstående rätter.")}</p>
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
              <small>{entry.servings} {t("port.")}</small>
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
      setError(t("Välj minst en måltid, eller avbryt inventeringen."));
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      for (const entry of candidates.filter((item) =>
        selected.includes(item.id),
      )) {
        const count = Number(servings[entry.id] ?? entry.servings);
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
      <p>{t("Välj måltiderna som ska ingå och ändra portionsantal vid behov.")}</p>
      {pending.length > 0 && (
        <div
          className="meal-draft-quick-options"
          aria-label={t("Lägg till planerade rätter")}
        >
          <p>{mealCount(pending.length)} {t("till kan läggas till.")}</p>
          <div>
            {[
              { id: "all", label: t("Alla planerade rätter"), entries: pending },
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
                  aria-label={`${t("Portioner för")} ${recipeName(recipes.find((recipe) => recipe.id === entry.recipeId)) || entry.recipeId}`}
                  disabled={submitting || !selected.includes(entry.id)}
                  value={servings[entry.id] ?? entry.servings}
                  onChange={(event) =>
                    setServings((current) => ({
                      ...current,
                      [entry.id]: event.target.value,
                    }))
                  }
                />
                <span>{t("port.")}</span>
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
          >{t("Fortsätt till inventering")}</button>
          <button
            type="button"
            className="secondary"
            disabled={submitting}
            onClick={close}
          >{t("Tillbaka utan ändringar")}</button>
        </div>
      </form>
    </section>
  );
}

function ShoppingItem({ item, check, setCheck, phase }) {
  const field = phase === "home" ? "homeQuantity" : "boughtQuantity";
  const checked = Boolean(check[phase]);
  const shownQuantity = (value) => value == null ? "" : String(displayMeasure(value, item.unit).amount);
  const storedQuantity = (value) => displayLanguage() === "es" && item.unit === "dl" ? value / 100 : displayLanguage() === "es" && item.unit === "cl" ? value / 10 : value;
  const [quantity, setQuantity] = useState(() => shownQuantity(check[field]));
  const [quantityFocused, setQuantityFocused] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  useEffect(() => {
    if (!quantityFocused) setQuantity(shownQuantity(check[field]));
  }, [check[field], quantityFocused, item.unit, displayLanguage()]);
  const rawQuantity = String(quantity).trim();
  const exactQuantity = /^\d+(?:[,.]\d+)?$/.test(rawQuantity)
    ? storedQuantity(Number(rawQuantity.replace(",", ".")))
    : null;
  const previewCheck =
    checked && (!rawQuantity || exactQuantity !== null)
      ? { ...check, [field]: rawQuantity ? exactQuantity : null }
      : check;
  const displayCheck = phase === "home"
    ? { ...previewCheck, carriedHomeQuantity: 0, carriedBoughtQuantity: 0 }
    : previewCheck;
  const remaining = amountToBuy(item, displayCheck);
  const purchaseNeed = amountToBuy(item, {
    ...check,
    bought: false,
    boughtQuantity: null,
  });
  const homeRemaining = amountToBuy(item, {
    ...displayCheck,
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
  const packages = remaining > 0 ? packagesToBuy(item, remainingPurchase(item, remaining)) : null;
  const targetAmount = phase === "home" ? item.amount : purchaseNeed == null ? null : remainingPurchase(item, purchaseNeed);
  const targetText = quantityText(targetAmount, item.unit);
  const quantityPlaceholder = `${t("Minst")} ${formatAmount(displayMeasure(targetAmount, item.unit).amount)}`;
  const commitQuantity = () => {
    if (!rawQuantity) {
      if (check[field] != null) setCheck(field, null);
      return;
    }
    if (exactQuantity !== null) {
      if (exactQuantity !== check[field]) setCheck(field, exactQuantity);
    } else setQuantity(shownQuantity(check[field]));
  };
  return (
    <article className="weekly-shopping-item meal-shopping-item">
      <div className={`meal-item-row${sourcesOpen ? " is-expanded" : ""}`}>
        <label className="meal-item-name" title={ingredientName(item)}>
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
            aria-label={`${phase === "home" ? t("Finns hemma") : t("Köpt")}: ${ingredientName(item)}`}
          />
          <IngredientIcon ingredientId={item.ingredientId} /><strong>{ingredientName(item)}</strong>
        </label>
        <div className="meal-item-amount">
          {checked && !item.checkOnly ? (
            <label className="meal-inline-quantity">
              <span className="sr-only">{t("Exakt mängd")} {phase === "home" ? t("hemma") : t("köpt")}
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
                title={rawQuantity ? `/ ${targetText}` : displayMeasure(1, item.unit).unit}
              >
                {rawQuantity ? `/ ${targetText}` : displayMeasure(1, item.unit).unit}
              </span>
            </label>
          ) : (
            <span
              className="meal-item-need"
              title={item.checkOnly ? t("Efter behov") : targetText}
            >
              {item.checkOnly ? t("Efter behov") : targetText}
            </span>
          )}
          {phase !== "home" && !item.checkOnly && purchaseNeed != null && targetAmount !== purchaseNeed && <small>{t("Behov")}: {quantityText(purchaseNeed, item.unit)}</small>}
        </div>
        <button
          type="button"
          className="meal-source-toggle"
          aria-label={`${t("Visa rätter för")} ${ingredientName(item)}`}
          aria-expanded={sourcesOpen}
          onClick={() => setSourcesOpen((open) => !open)}
        >
          <UiIcon name={sourcesOpen ? "down" : "right"} />
        </button>
      </div>
      {phase === "home" && checked && !item.checkOnly && item.profile?.step > 0 &&
        ["count","slice","clove"].includes(item.family) && <div className="quantity-shortcuts">
          {[0,0.25,0.5,1].filter(n=>n<=item.amount && (n===0 || n>=item.profile.minimum)).map(n=>
            <button type="button" className="secondary" key={n} onClick={()=>{setQuantity(shownQuantity(n));setCheck(field,n);}}>
              {quantityText(n,item.unit)}
            </button>)}
        </div>}
      {check.needsReview && (
        <small className="meal-item-review">{t("Kontrollera den ökade mängden hemma.")}</small>
      )}
      {sourcesOpen && (
        <div className="meal-sources">
          {phase === "home" && checked && homeRemaining > 0 && (
            <p>{quantityText(homeRemaining, item.unit)} {t("kvar att handla")}</p>
          )}
          {phase === "bought" && (
            <p>
              {remaining === 0
                ? t("Klart")
                : remaining === null
                  ? t("Kontrollera")
                  : `${quantityText(remaining, item.unit)} ${t("kvar")}${packages ? ` · ${packages.count} × ${packages.size}` : ""}`}
            </p>
          )}
          <strong>{t("Totalt behov:")}{" "}
            {item.checkOnly
              ? t("efter behov")
              : quantityText(item.amount, item.unit)}
          </strong>
          {item.checkSources?.length > 0 && (
            <p>{t("Kontrollera också mängden som används efter behov.")}</p>
          )}
          <ul>
            {item.sources.map((source, index) => (
              <li key={index}>
                {recipeName({ id: source.recipeId, name: source.recipeName }) || source.recipeName} · {shortDate.format(asDate(source.day))} ·{" "}
                {source.checkOnly
                  ? t("efter behov")
                  : quantityText(source.amount, source.unit)}
              </li>
            ))}
          </ul>
          {item.notes.length > 0 && <p>{item.notes.map(note => catalogText(note)).join(" · ")}</p>}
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
  onMore,
  onEarlier,
  onToday,
}) {
  const gridRef = useRef(null);
  const [columns, setColumns] = useState(2);
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const update = () => setColumns(calendarColumns(grid.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div className="meal-calendar-toolbar">
        <div className="meal-actions">
          <button type="button" className="secondary icon-action" onClick={onEarlier}>
            <ArrowUp size={18} aria-hidden="true" />{t("Tidigare")}</button>
          <button type="button" className="secondary" onClick={onToday}>{t("Idag")}</button>
        </div>
      </div>
      <div ref={gridRef} className="meal-calendar-months">
        {calendarMonths(days, columns).map((month) => <section key={month.key}>
          <h3 className="meal-calendar-month-heading">{monthTitle.format(asDate(month.days[0]))}</h3>
          <div className="meal-calendar-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: month.offset }, (_, i) => <span key={`space-${i}`} aria-hidden="true" />)}
        {month.days.map((day) => {
          const meals = plan.entries.filter((entry) => entry.date === day);
          return (
            <React.Fragment key={day}>
              <button
                type="button"
                className={`meal-calendar-day ${meals.length ? "" : "is-empty"} ${day === today ? "is-today" : ""} ${day < today ? "is-past" : ""}`}
                aria-current={day === today ? "date" : undefined}
                data-month-start={asDate(day).getDate() === 1 ? "true" : undefined}
                onClick={() => openDay(day)}
                aria-label={`${fullDate.format(asDate(day))}: ${
                  meals.length
                    ? meals
                        .map((entry) =>
                          `${compactRecipeName(
                            recipes.find((item) => item.id === entry.recipeId),
                            entry.recipeId,
                          )}, ${entry.servings} ${t("portioner")}`,
                        )
                        .join(", ")
                    : t("Inga planerade rätter")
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
                    <span className="meal-calendar-today-label">{t("Idag")}</span>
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
                        className={`meal-calendar-meal${day < today ? "" : ` is-${status}`}`}
                        title={day < today ? compactRecipeName(recipe, entry.recipeId) : `${compactRecipeName(recipe, entry.recipeId)} · ${t(statusText[status])}`}
                      >
                        <span className="meal-calendar-meal-name">
                          {compactRecipeName(recipe, entry.recipeId)}
                        </span>
                        <span className="meal-calendar-portions" aria-label={`${entry.servings} ${t("portioner")}`}><UserRound size={13} aria-hidden="true" />{entry.servings}</span>
                        {day >= today && status !== "planned" && (
                          <span
                            className="meal-calendar-meal-status"
                            aria-label={t(statusText[status])}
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
                      {meals.length === 3 ? t("rätt") : t("rätter")}
                    </span>
                  )}
                </span>
              </button>
            </React.Fragment>
          );
        })}
          </div>
        </section>)}
      </div>
      <div className="meal-actions meal-calendar-bottom">
        <button type="button" className="secondary icon-action" onClick={onMore}>
          <ArrowDown size={18} aria-hidden="true" />{t("Senare")}</button>
      </div>
    </>
  );
}

export default function MealCalendar({
  recipes: baseRecipes,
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
  const currentDate = useRef(date);
  const manualDateChanges = useRef(0);
  function recordDateChange(nextDate, automatic = false) {
    if (nextDate === currentDate.current) return;
    currentDate.current = nextDate;
    if (!automatic) manualDateChanges.current += 1;
  }
  const [calendarAnchor, setCalendarAnchor] = useState(
    calendarNavigation.anchor || today,
  );
  const [calendarDayCount, setCalendarDayCount] = useState(
    calendarNavigation.days,
  );
  const [inventoryEnd, setInventoryEnd] = useState(() => savedInventoryEnd(today, window.localStorage.getItem("matrik-inventory-period-type")));
  const [inventoryMode, setInventoryMode] = useState("new");
  const [costPeriod, setCostPeriod] = useState("visible");
  const [costRange, setCostRange] = useState({ from: today, to: today });
  const [plan, setPlan] = useState(null);
  const recipes = useMemo(() => householdRecipes(baseRecipes, plan), [baseRecipes, plan?.privateIngredients]);
  const [calendarMode, setCalendarMode] = useState(
    calendarNavigation.overviewSignal !== null &&
      calendarNavigation.overviewSignal !== overviewSignal
      ? "overview"
      : calendarNavigation.mode,
  );
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [cookedOverride, setCookedOverride] = useState(null);
  const [ingredientKeys, setIngredientKeys] = useState([]);
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [preserveManualQuantities, setPreserveManualQuantities] = useState(true);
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
    recordDateChange(nextDate);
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
      const requestedMode = hash.get("view");
      const mode = requestedMode === "quick" || requestedMode === "edit" ? "day" : requestedMode;
      let nextDate = hash.get("date");
      if (mode === "day" && requestedMode !== "day") {
        hash.set("view", "day");
        const url = new URL(window.location.href);
        url.hash = hash.toString();
        window.history.replaceState(window.history.state, "", url);
      }
      if (
        mode === "day" &&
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
        mode !== "day" ||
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
      recordDateChange(nextDate);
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
  const prependScroll = useRef(null);
  useLayoutEffect(() => {
    if (prependScroll.current == null) return;
    const before = prependScroll.current;
    prependScroll.current = null;
    window.scrollTo(0, before.scrollY + document.documentElement.scrollHeight - before.height);
  }, [calendarAnchor, calendarDayCount, view, calendarMode]);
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
      days: calendarDayCount,
      mode: calendarMode,
      overviewScroll: overviewScroll.current,
      overviewSignal,
    });
  }, [date, calendarAnchor, calendarDayCount, calendarMode]);
  const [editingDraft, setEditingDraft] = useState(false);
  const stepHistory = useRef({ ready: false, restoring: null, last: null });
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("Maträtt");
  const [addServings, setAddServings] = useState("");
  useEffect(() => {
    if (plan && !addServings) setAddServings(String(plan.settings?.servings || 4));
  }, [plan?.settings?.servings]);
  const codeInput = useRef(null);
  const addForm = useRef(null);
  const lastRegisteredScan = useRef(null);
  const daySwipe = useRef(null);
  const beginDaySwipe = (event) => {
    const touch = event.touches[0];
    const interactive = event.target.closest("button, input, textarea, select, summary, a, [contenteditable], .date-field-popover, .meal-scan-view");
    daySwipe.current = !touch || touch.clientX < 24 || touch.clientX > window.innerWidth - 24 || interactive || code.trim() || document.activeElement?.matches("input, textarea, select, [contenteditable]") || document.querySelector(".meal-day-menu[open], dialog[open], .meal-scan-view")
      ? null
      : { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };
  const endDaySwipe = (event) => {
    const start = daySwipe.current;
    daySwipe.current = null;
    if (!start || event.changedTouches.length !== 1 || window.getSelection()?.toString()) return;
    const touch = event.changedTouches[0];
    const offset = swipeDayOffset(start, { x: touch.clientX, y: touch.clientY }, Date.now() - start.time);
    if (offset) setQuickDate(shiftDate(currentDate.current, offset));
  };
  function setQuickDate(nextDate, preserveFeedback = false, automatic = false) {
    if (!validSwedishDate(nextDate)) return;
    if (!preserveFeedback && !undoRegistration) { setMessage(""); setUndoRegistration(null); }
    recordDateChange(nextDate, automatic);
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    if (hash.get("view") === "day") {
      hash.set("date", nextDate);
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
    }
    setDate(nextDate);
  }
  function advanceQuickDate(preserveFeedback = false, automatic = false) {
    const nextDate = shiftDate(date, 1);
    if (scan) {
      scannerReturnDate.current = nextDate;
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      hash.set("date", nextDate);
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
    }
    setQuickDate(nextDate, preserveFeedback === true, automatic);
  }
  function retreatQuickDate() {
    setQuickDate(shiftDate(date, -1));
  }
  useEffect(() => {
    if (!recipeRequest) return;
    recordDateChange(recipeRequest.date || dateKey(new Date()));
    setDate(recipeRequest.date || dateKey(new Date()));
    setCode(recipeRequest.id);
    if (recipeRequest.servings) setAddServings(String(recipeRequest.servings));
    setCategory(recipeRequest.type || "Maträtt");
    navigateCalendar("day", recipeRequest.date || dateKey(new Date()));
    onRecipeRequestConsumed();
  }, [recipeRequest]);
  const [scan, setScan] = useState(false);
  const [scanRegistrationCount, setScanRegistrationCount] = useState(0);
  const [manualName, setManualName] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualComment, setManualComment] = useState("");
  const [manualKey, setManualKey] = useState(null);
  const manualDetailsRef = useRef(null);
  const [undoRegistration, setUndoRegistration] = useState(null);
  const dayContent = useRef(null);
  const [dateStuck, setDateStuck] = useState(false);
  useEffect(() => {
    if (calendarMode !== "day") return;
    const update = () => {
      const bounds = dayContent.current?.getBoundingClientRect();
      setDateStuck(Boolean(bounds && bounds.top <= 0));
    };
    update();
    const frame = requestAnimationFrame(update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [calendarMode, Boolean(plan)]);
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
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
  const active = useMemo(() => currentRecipes(recipes), [recipes]);
  const exactCodeId = resolvedCardRecipeId(code, category, active);
  const numericCode = /^\d+$/.test(code.trim());
  const overlappingCode = numericCode && active.some((item) => item.id === enteredCardRecipeId(code, "Maträtt")) && active.some((item) => item.id === enteredCardRecipeId(code, "Dessert"));
  const nameMatches = code.trim().length > 1 && !exactCodeId
    ? rankRecipeMatches(active, code.trim()).slice(0, 8)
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
          if (!id) throw new Error(t("En väntande åtgärd saknar beständigt ID."));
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
        `${t("Osparade ändringar kunde inte tillämpas:")} ${failure.message}`,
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
              ? t("Personen")
              : action.type === "rating"
                ? t("Omdömet")
                : t("Samma uppgifter");
          throw new Error(
            `${subject} ${t("ändrades på en annan enhet. Granska den väntande ändringen i Planering och välj vilken version som ska gälla.")}`,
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
            t("Samma vara ändrades på en annan enhet. Den lokala ändringen finns kvar; granska den innan du försöker igen."),
          );
        }
        if (
          (action.type === "check" && !confirmedPlan.current?.draft) ||
          (action.type === "check" &&
            confirmedPlan.current.draft.id !== action.id)
        )
          throw new Error(
            t("Den aktiva listan har ändrats. Osparade kryssningar finns kvar för återförsök."),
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
        const result = await readApiJson(response, "/api/meal-plan", t);
        if (response.status === 409 && result.plan) {
          confirmedPlan.current = result.plan;
          showOptimistic();
          if (++conflicts < 5) continue;
        }
        if (!response.ok)
          throw apiResponseError(response, result, "/api/meal-plan", t);
        validateMealPlanUpdate(result, confirmedPlan.current.revision, t);
        conflicts = 0;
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
          setCheckError(`${t("Ändringarna är inte sparade:")} ${failure.message}`);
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
    ) {
      if (!nonBlocking) setError(!confirmedPlan.current
        ? t("Planeringen är inte inläst ännu. Försök igen om en stund.")
        : checkConflictRef.current
          ? t("Lös synkroniseringskonflikten innan du fortsätter.")
          : t("En ändring sparas redan. Försök igen om en stund."));
      return false;
    }
    if (!nonBlocking) {
      saving.current = true;
      setBusy(true);
    }
    setError("");
    setMessage("");
    setUndoRegistration(null);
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
        throw new Error(t("För många nya poster i en åtgärd."));
      pendingChecks.current.push(queued);
      enqueued = true;
      showOptimistic();
      await persistChecks();
      if (nonBlocking) void flushChecks();
      else {
        const synced = await flushChecks();
        setMessage(synced ? success : t("Ändringen sparades lokalt och väntar på synkronisering."));
      }
      return projected;
    } catch (failure) {
      if (enqueued) {
        setCheckError(
          `${t("Ändringen visas lokalt men kön kunde inte sparas:")} ${failure.message}`,
        );
      } else {
        setError(`${t("Ändringen kunde inte sparas lokalt:")} ${failure.message}`);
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

  async function add(rawCode, goForward = false) {
    if (addingRef.current) return;
    const portions = Number(addServings);
    if (!validServings(addServings)) {
      setError(t("Ange ett giltigt antal portioner."));
      return;
    }
    const id = active.some((item) => item.id === rawCode) ? rawCode : resolvedCardRecipeId(rawCode, category, active);
    const recipe = active.find((item) => item.id === id);
    if (!recipe) {
      setError(t("Hittade inget aktivt recept med det kortnumret."));
      return;
    }
    const registeredDate = date;
    const navigationVersion = manualDateChanges.current;
    addingRef.current = true;
    setAdding(true);
    try {
      const saved = await send(
        { type: "add", date, recipeId: id, servings: portions },
        "",
        true,
      );
      if (!saved) return;
      setMessage(`${compactRecipeName(recipe, id)} ${t("tillagd")}`);
      lastRegisteredScan.current = id;
      if (scan) setScanRegistrationCount((count) => count + 1);
      setCode("");
      setAddServings(String(plan.settings?.servings || 4));
      const added = saved.entries.at(-1);
      const autoAdvancedTo = goForward && manualDateChanges.current === navigationVersion && currentDate.current === registeredDate
        ? shiftDate(registeredDate, 1)
        : null;
      if (added) setUndoRegistration({ id: added.id, date: registeredDate, recipeId: id, servings: portions, autoAdvancedTo, navigationVersion });
      if (autoAdvancedTo) {
        advanceQuickDate(true, true);
        requestAnimationFrame(() => requestAnimationFrame(() => addForm.current?.scrollIntoView({ block: "center" })));
      }
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  function requestRemoval(entry, recipe) {
    setConfirmation({
      title: t(dialogCopy.meal.removeTitle),
      body: <><strong>{recipeName(recipe) || entry.recipeId}</strong><br />{fullDate.format(asDate(entry.date))}{plan?.draft?.meals?.[entry.id] && <p>{t(dialogCopy.meal.activeShopping)}</p>}</>,
      confirmLabel: t(dialogCopy.meal.removeConfirm),
      destructive: true,
      onConfirm: () => void send({ type: "remove", id: entry.id }, t("Rätten togs bort från dagen.")),
    });
  }

  async function undoAddedMeal() {
    const registration = undoRegistration;
    if (!registration) return;
    if (!canUndoRegistration(plan, registration)) {
      setUndoRegistration(null);
      setMessage("");
      setError(t("Registreringen har ändrats och kan inte längre ångras här."));
      return;
    }
    const returnDate = quickUndoReturnDate(registration, currentDate.current, manualDateChanges.current);
    const saved = await send({ type: "remove", id: registration.id }, t("Registreringen ångrades."));
    if (saved && returnDate && quickUndoReturnDate(registration, currentDate.current, manualDateChanges.current)) {
      if (scan) scannerReturnDate.current = returnDate;
      setQuickDate(returnDate, true, true);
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
        <h1>{view === "calendar" ? t("Planering") : t("Inköp")}</h1>
        {loadError ? (
          <>
            <p role="alert">{loadError}</p>
            <button
              className="secondary"
              onClick={() => {
                setLoadError("");
                loadPlan();
              }}
            >{t("Försök igen")}</button>
          </>
        ) : (
          <p role="status">{t("Hämtar måltidsplanen…")}</p>
        )}
      </section>
    );

  const feedbackPanel = message && <div className="meal-feedback" role="status">
    <span>{message}</span>
    {canUndoRegistration(plan, undoRegistration) && <span className="meal-feedback-detail">{feedbackDate.format(asDate(undoRegistration.date))} · <button type="button" onClick={() => void undoAddedMeal()}>{t("Ångra")}</button></span>}
  </div>;

  const days = calendarDays(calendarAnchor, calendarDayCount);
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
        t("Inventeringen är slutförd. Inköpslistan visar det som återstår att köpa."),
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
        ? t("Inköpet registrerades. Alla varor är inköpta.")
        : t("Inköpet registrerades. Kvarstående varor ligger kvar på listan."),
    );
    if (!saved) setFinishDialog(true);
  };
  const todayEntries = plan.entries.filter((entry) => entry.date === today);
  const cookedToday = (
    cookedOverride ??
    plan.cookedToday?.[today] ??
    []
  ).filter((id) => todayEntries.some((entry) => entry.id === id));
  const { pending } = inventoryCandidates(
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
  const inventoryWindow = selectedInventoryWindow(today, inventoryEnd);
  const validInventoryWindow = Boolean(inventoryWindow);
  const periodRemainingEntries = validInventoryWindow ? remainingEntries.filter(
    (entry) => withinInventoryWindow(entry, inventoryWindow),
  ) : [];
  const periodPending = pending.filter((entry) => periodRemainingEntries.some((row) => row.id === entry.id));
  const newScopeEntries = periodRemainingEntries.filter((entry) =>
    periodPending.some((row) => row.id === entry.id) || Boolean(plan.draft?.meals[entry.id]),
  );
  const remainingIngredients = shoppingList(
    recipes,
    periodRemainingEntries.map((entry) => ({ ...entry, day: entry.date })),
  );
  const sortedRemainingIngredients = [...remainingIngredients].sort((a, b) => a.name.localeCompare(b.name, "sv"));
  const visibleIngredients = sortedRemainingIngredients.filter((item) => ingredientMatchesSearch(item, ingredientSearch));
  const selectedIngredientKeys = ingredientKeys.filter((key) => remainingIngredients.some((item) => item.key === key));
  const coveredEntries = plan.entries
    .filter(
      (entry) =>
        entry.date >= today &&
        !cookedToday.includes(entry.id) &&
        isCovered(plan, needs, entry) &&
        !plan.draft?.meals[entry.id],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const openReinventory = async (entryId) => {
    if (!coveredEntries.some((entry) => entry.id === entryId) || cookedToday.includes(entryId)) return;
    if (
      await send({
        type: "generate",
        mealIds: [entryId],
        reinventoryMealIds: [entryId],
        reinventoryScope: "selected",
        today,
        cookedMealIds: cookedToday,
      })
    ) {
      setEditingDraft(false);
      onViewChange("shopping");
      window.scrollTo(0, 0);
    }
  };
  const beginFullReinventory = async () => {
    const ids = periodRemainingEntries.map((entry) => entry.id);
    if (!ids.length) return;
    if (
      await send({
        type: "generate",
        mealIds: ids,
        reinventoryMealIds: ids.filter((id) =>
          coveredEntries.some((entry) => entry.id === id),
        ),
        reinventoryScope: "all",
        from: inventoryWindow.from,
        to: inventoryWindow.to,
        today,
        cookedMealIds: cookedToday,
      })
    ) {
      setEditingDraft(false);
      window.scrollTo(0, 0);
    }
  };
  const beginIngredientCheck = async () => {
    if (!selectedIngredientKeys.length) return;
    const ids = [...new Set(remainingIngredients.filter((item) => selectedIngredientKeys.includes(item.key)).flatMap((item) => item.sources.map((source) => source.entryId)))];
    if (
      await send({
        type: "generate",
        mealIds: ids,
        reinventoryMealIds: ids.filter((id) =>
          coveredEntries.some((entry) => entry.id === id),
        ),
        reinventoryScope: "ingredient",
        ingredientKeys: selectedIngredientKeys,
        from: inventoryWindow.from,
        to: inventoryWindow.to,
        today,
        cookedMealIds: cookedToday,
      })
    ) {
      setEditingDraft(false);
      window.scrollTo(0, 0);
    }
  };
  const selectedEntries = newScopeEntries;
  const ingredientScopeIds = new Set(remainingIngredients
    .filter((item) => selectedIngredientKeys.includes(item.key))
    .flatMap((item) => item.sources.map((source) => source.entryId)));
  const scopeEntries = inventoryMode === "all" ? periodRemainingEntries
    : inventoryMode === "ingredient" ? periodRemainingEntries.filter((entry) => ingredientScopeIds.has(entry.id))
      : newScopeEntries;
  const costFrom =
    costPeriod === "visible"
      ? calendarAnchor
      : costPeriod === "week"
      ? weekStart(date)
      : costPeriod === "month"
        ? monthStart(calendarAnchor)
        : costPeriod === "custom"
          ? costRange.from
          : today;
  const costTo =
    costPeriod === "visible"
      ? shiftDate(calendarAnchor, calendarDayCount - 1)
      : costPeriod === "week"
      ? shiftDate(costFrom, 6)
      : costPeriod === "month"
        ? shiftDate(shiftMonth(costFrom, 1), -1)
        : costPeriod === "custom"
          ? costRange.to
          : "9999-12-31";
  const costPeriodLabel =
    !costFrom || (costPeriod === "custom" && !costTo)
      ? t("Välj datumintervall")
      : costPeriod === "month"
        ? monthTitle
            .format(asDate(costFrom))
            .replace(/^./, (letter) => letter.toLocaleUpperCase(displayLanguage() === "es" ? "es" : "sv-SE"))
        : costPeriod === "visible"
          ? compactCostRangeLabel(costFrom, costTo, today)
        : costPeriod === "upcoming"
          ? `${t("Från")} ${costDate.format(asDate(costFrom))}`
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
  const beginInventory = async () => {
    if (!selectedEntries.length) return;
    if (
      await send({
        type: "generate",
        mealIds: selectedEntries.map((entry) => entry.id),
        today,
        cookedMealIds: cookedToday,
      })
    ) {
      setEditingDraft(false);
      window.scrollTo(0, 0);
    }
  };
  const exportOptions = displayLanguage() === "es" ? {
    name: ingredientName,
    asNeeded: "según se necesite",
    headers: ["Producto", "Falta", "Unidad", "Comentario"],
    measure: (amount, unit) => { const shown = displayMeasure(amount, unit); return `${formatAmount(shown.amount)} ${shown.unit}`.trim(); },
    csvMeasure: (amount, unit) => { const shown = displayMeasure(amount, unit); return { amount: formatAmount(shown.amount), unit: shown.unit }; },
  } : {};
  const exportText = shoppingListText(draft, exportOptions);
  const shareText = shareShoppingListText(draft, exportOptions);
  const canShareText = supportsTextShare(navigator, shareText);
  const copyShoppingList = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setMessage(t("Inköpslistan kopierades."));
      setError("");
    } catch {
      setError(t("Kunde inte kopiera inköpslistan."));
    }
  };
  const shareShoppingList = async () => {
    try {
      await navigator.share({ text: shareText });
    } catch (failure) {
      if (failure.name !== "AbortError")
        setError(t("Kunde inte dela inköpslistan."));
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
      setPreserveManualQuantities(true);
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
        <h1>{view === "calendar" ? t("Planering") : t("Inköp")}</h1>
        {view === "shopping" && <button type="button" className="secondary meal-history-button" aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}><History size={17} aria-hidden="true" /> {t("Inköpshistorik")}</button>}
      </header>
      {view === "shopping" && historyOpen && <section className="paper meal-history-panel" aria-label={t("Inköpshistorik")}>
        {plan.history.length ? <ul>{plan.history.map((item) => <li key={item.id}>
          {item.from ? rangeLabel(item.from, item.to) : shortDate.format(new Date(item.finishedAt))} · {item.count || item.mealIds?.length || 0} {(item.count || item.mealIds?.length) === 1 ? t("tillfälle") : t("tillfällen")} {t("· klart")} {shortDate.format(new Date(item.finishedAt))}
        </li>)}</ul> : <p>{t("Inga avslutade inköp ännu.")}</p>}
      </section>}
      {view === "calendar" && (
        <details className="paper cost-summary">
          <summary>
            <Coins size={18} aria-hidden="true" />
            <span className="cost-summary-label">
              <strong>{t("Planeringskostnad")}</strong>
              <small>
                {costPeriodLabel} ·{" "}
                {calendarCost.complete
                  ? `${t("ca")} ${roundedKronor(calendarCost.known)} kr`
                  : `${t("känt delbelopp ca")} ${roundedKronor(calendarCost.known)} kr`}
              </small>
            </span>
            <ChevronDown
              size={17}
              className="cost-summary-chevron"
              aria-hidden="true"
            />
          </summary>
          <div className="price-filters">
            <label>{t("Period")}{" "}
              <select
                value={costPeriod}
                onChange={(event) => setCostPeriod(event.target.value)}
              >
                <option value="visible">{t("Visade dagar")}</option>
                <option value="week">{t("Vecka för vald dag")}</option>
                <option value="month">{t("Månad för första dagen")}</option>
                <option value="upcoming">{t("Alla kommande")}</option>
                <option value="custom">{t("Eget intervall")}</option>
              </select>
            </label>
            {costPeriod === "custom" && (
              <>
                <div className="field"><span>{t("Från")}</span>
                  <DateField aria-label={t("Från")}
                    value={costRange.from}
                    onChange={(event) =>
                      setCostRange({ ...costRange, from: event.target.value })
                    }
                  />
                </div>
                <div className="field"><span>{t("Till")}</span>
                  <DateField aria-label={t("Till")}
                    value={costRange.to}
                    onChange={(event) =>
                      setCostRange({ ...costRange, to: event.target.value })
                    }
                  />
                </div>
              </>
            )}
          </div>
          <p>
            {costFrom}–{costPeriod === "upcoming" ? t("framåt") : costTo} ·{" "}
            {calendarCost.meals} {t("måltider ·")} {calendarCost.portions}{t("portioner.")}</p>
          {calendarCost.complete ? (
            <p>{t("Ca")} {roundedKronor(calendarCost.known)} {t("kr totalt · ca")}{" "}
              {roundedKronor(calendarCost.perPortion || 0)} {t("kr/portion.")}</p>
          ) : (
            <p>{t("Känt delbelopp: ca")} {roundedKronor(calendarCost.known)} {t("kr. Fullständig kostnad saknas för")} {calendarCost.gaps.length}{" "}{t("ingrediensrader.")}</p>
          )}
        </details>
      )}
      {(error || loadError) && (
        <p className="notice" role="alert">
          {error || loadError}
        </p>
      )}
      {message && !(view === "calendar" && calendarMode === "day") && feedbackPanel}
      {checkError && (
        <div className="notice" role="alert">
          <span>{checkError}</span>{" "}
          {checkConflict ? (
            <span className="meal-actions">
              <button
                type="button"
                className="primary"
                onClick={() => resolveCheckConflict(true)}
              >{t("Behåll min ändring")}</button>
              <button
                type="button"
                className="secondary"
                onClick={() => resolveCheckConflict(false)}
              >{t("Använd serverns värde")}</button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary"
              onClick={() => void flushChecks()}
            >{t("Försök spara igen")}</button>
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
                openDay={(day) => {
                  overviewScroll.current = window.scrollY;
                  navigateCalendar("day", day);
                  requestAnimationFrame(() => window.scrollTo(0, 0));
                }}
                onMore={() => setCalendarDayCount((count) => count + 30)}
                onEarlier={() => {
                  prependScroll.current = { height: document.documentElement.scrollHeight, scrollY: window.scrollY };
                  setCalendarAnchor((first) => shiftDate(first, -30));
                  setCalendarDayCount((count) => count + 30);
                }}
                onToday={() => {
                  prependScroll.current = null;
                  setCalendarAnchor(today);
                  setCalendarDayCount(30);
                  window.scrollTo(0, 0);
                }}
              />
            ) : (
              <>
                <BackNavigation
                  onClick={() => {
                    closeCalendarLevel(true);
                    requestAnimationFrame(() =>
                      window.scrollTo(0, overviewScroll.current),
                    );
                  }}
                >{t("Kalenderöversikt")}</BackNavigation>
                {calendarMode === "day" && (
                  <div className="meal-day-content" ref={dayContent} onTouchStart={beginDaySwipe} onTouchEnd={endDaySwipe} onTouchCancel={() => { daySwipe.current = null; }}>
                    <div className={`meal-quick-date meal-day-sticky${dateStuck ? " is-stuck" : ""}`}>
                      <button type="button" className="secondary meal-quick-date-arrow" aria-label={t("Föregående dag")} title={t("Föregående dag")} onClick={retreatQuickDate}><ChevronLeft size={20} aria-hidden="true" /></button>
                      <div className="field"><span>{fullWeekday.format(asDate(date))}</span><DateField aria-label={t("Datum")} required value={date} onChange={(event) => setQuickDate(event.target.value)} /></div>
                      <button type="button" className="secondary meal-quick-date-arrow" aria-label={t("Nästa dag")} title={t("Nästa dag")} onClick={advanceQuickDate}><ChevronRight size={20} aria-hidden="true" /></button>
                    </div>
                    <section
                      className="meal-quick-existing"
                      aria-label={t("Redan planerat")}
                    >
                      <h3>{t("Redan planerat")}</h3>
                      {entries.length ? (
                        entries.map((entry) => <PlannedMealCard key={entry.id} entry={entry} recipe={recipes.find((item) => item.id === entry.recipeId)} status={mealStatus(plan, needs, draft, entry)} send={send} onOpenRecipe={onOpenRecipe} onRemove={requestRemoval} onReinventory={coveredEntries.some((item) => item.id === entry.id) ? openReinventory : null} />)
                      ) : (
                        <p>{t("Inga rätter planerade för dagen.")}</p>
                      )}
                    </section>
                    <h3>{t("Lägg till rätt")}</h3>
                    {feedbackPanel}
                    <form
                      ref={addForm}
                      className="meal-actions meal-add"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void add(code, event.nativeEvent.submitter?.value === "next");
                      }}
                    >
                      <div className="meal-add-base-row">
                        <div className="field meal-code-field">
                          <label htmlFor="meal-card-number">{t("Namn eller kortnummer")}</label>
                          <div className="meal-code-input-row">
                            <input id="meal-card-number" ref={codeInput} value={code} placeholder={t("M001, tacos…")} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(event) => setCode(event.target.value)} />
                            <QrScanButton label={t("Skanna kortnummer med QR-kamera")} onClick={() => { lastRegisteredScan.current = null; navigateCalendar("day", date, null, { scan: true }); }} />
                          </div>
                        </div>
                        <label className="field meal-add-servings"><span>{t("Portioner")}</span><input type="text" inputMode="numeric" autoComplete="off" value={addServings} onChange={(event) => setAddServings(event.target.value)} /></label>
                      </div>
                      {overlappingCode && <fieldset className="meal-category" aria-label={t("Korttyp")}>
                        <legend>{t("Korttyp")}</legend>
                        <label>
                          <input
                            type="radio"
                            name="meal-card-category"
                            value="Maträtt"
                            checked={category === "Maträtt"}
                            onChange={() => setCategory("Maträtt")}
                          />{t("Maträtt")}</label>
                        <label>
                          <input
                            type="radio"
                            name="meal-card-category"
                            value="Dessert"
                            checked={category === "Dessert"}
                            onChange={() => setCategory("Dessert")}
                          />{t("Dessert")}</label>
                      </fieldset>}
                      {nameMatches.length > 0 && <div className="meal-search-results" role="listbox" aria-label={t("Receptträffar")}>{nameMatches.map(({ recipe: item, reason, ingredient }) => <button key={item.id} type="button" role="option" aria-selected={code === item.id} onClick={() => { setCode(item.id); setCategory(item.id.startsWith("D") ? "Dessert" : "Maträtt"); }}>{item.id} · {recipeName(item)}{reason === "ingredient" && <small className="search-match-reason">{t("Ingrediens")}: {ingredientName(ingredient)}</small>}</button>)}</div>}
                      {identifiedRecipe && <small className="meal-identified">{t("Vald rätt:")} <strong>{recipeName(identifiedRecipe)}</strong> ({identifiedRecipe.id})</small>}
                      <div className="meal-add-buttons">
                        <button className="primary" value="stay" disabled={!identifiedRecipe || busy || adding || !validServings(addServings)}>{t("Lägg till")}</button>
                        <button className="primary icon-action" value="next" disabled={!identifiedRecipe || busy || adding || !validServings(addServings)}>{t("Lägg till och gå vidare")}<ArrowRight size={17} aria-hidden="true" /></button>
                      </div>
                    </form>
                    {scan && (
                      <div
                        className="meal-scan-view"
                        role="dialog"
                        aria-modal="true"
                        aria-label={t("Skanna kort")}
                      >
                        <header>
                          <BackNavigation onClick={() => closeCalendarLevel()}>{t("Registrering")}</BackNavigation>
                          <strong>{fullDate.format(asDate(date))}</strong>
                        </header>
                        {feedbackPanel}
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
                            : t("Inga rätter planerade ännu")}
                        </p>
                        <Suspense
                          fallback={<p role="status">{t("Startar QR-läsaren…")}</p>}
                        >
                          <CardScanner
                            accept={acceptScan}
                            successMessage="Kortnumret är avläst. Välj hur du vill lägga till rätten."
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
                                  t("Okänd rätt"),
                                )}`
                              : t("Rikta kameran mot ett kort")}
                          </strong>
                          <label className="field"><span>{t("Portioner")}</span><input type="text" inputMode="numeric" autoComplete="off" value={addServings} onChange={(event) => setAddServings(event.target.value)} /></label>
                          <div className="meal-add-buttons">
                            <button type="button" className="primary" disabled={!identifiedRecipe || busy || adding || !validServings(addServings)} onClick={() => void add(code)}>{t("Lägg till")}</button>
                            <button type="button" className="primary icon-action" disabled={!identifiedRecipe || busy || adding || !validServings(addServings)} onClick={() => void add(code, true)}>{t("Lägg till och gå vidare")}<ArrowRight size={17} aria-hidden="true" /></button>
                          </div>
                          <button
                            type="button"
                            className="secondary icon-action"
                            onClick={advanceQuickDate}
                          >{t("Nästa dag")}<ArrowRight size={18} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        ) : (
          <section className="paper meal-shopping-panel">
            <nav className="meal-steps" aria-label={t("Steg i inköpsflödet")}>
              {["shoppingSelectStep", "shoppingInventoryStep", "shoppingListStep"].map((key, index) => (
                <button
                  key={key}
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
                  {translate(displayLanguage(), key)}
                </button>
              ))}
            </nav>
            <details className="cost-summary meal-flow-cost-summary">
              <summary>
                <Coins size={18} aria-hidden="true" />
                <span className="cost-summary-label">
                  <strong>{t("Planeringskostnad")}</strong>
                  <small>
                    {shoppingCost.meals} {shoppingCost.meals === 1 ? t("måltid") : t("måltider")} · {shoppingCost.complete ? `${t("ca")} ${roundedKronor(shoppingCost.known)} kr` : `${t("känt delbelopp ca")} ${roundedKronor(shoppingCost.known)} kr`}
                  </small>
                </span>
                <ChevronDown size={17} className="cost-summary-chevron" aria-hidden="true" />
              </summary>
              <p>
                {t(draft
                  ? "Uppskattat värde av ingredienserna i den pågående listans måltider, inte vad du behöver betala i butiken."
                  : "Uppskattat värde av ingredienserna i de valda måltiderna, inte vad du behöver betala i butiken.")}
              </p>
              {draft && (()=>{ const estimate=purchaseCost(draft.items.map(item=>({item,remaining:amountToBuy(item,draft.checks[item.key] || {})})),prices,priceMeasures);
                return <p>{t("Återstående inköp, uppskattat")}: {estimate.complete ? "" : t("känt delbelopp ")}{roundedKronor(estimate.known)} kr{!estimate.complete && ` · ${estimate.gaps.length} ${t("saknar pris eller mängd")}`}</p>; })()}
              {!shoppingCost.complete && <p>{t("Fullständig kostnad saknas för")} {shoppingCost.gaps.length} {t("ingrediensrader.")}</p>}
              {draft && (draft.inventoryMealIds?.length ?? remainingEntries.length) !== shoppingCost.meals && <p>{t("Inventeringen omfattar")} {draft.inventoryMealIds?.length ?? remainingEntries.length} {t("återstående rätter; kostnaden ovan avser måltiderna i den pågående listan.")}</p>}
            </details>
            <h2 className="meal-shopping-step-title">
              {!draft || editingDraft
                ? t("Urval")
                : phase === "home"
                  ? t("Inventering")
                  : t("Inköpslista")}
            </h2>
            {stepIndex === 0 && <div className="meal-selection-common">
              <section className="meal-inventory-period" aria-labelledby="meal-inventory-period-title">
              <h3 id="meal-inventory-period-title">{t("Inventeringsperiod")}</h3>
              <p>{t("Välj sista dagen.")}</p>
              <MiniCalendar today={today} end={inventoryEnd} recipes={recipes} mealEntries={plan.entries} plan={{ ...plan, cookedToday: { ...plan.cookedToday, [today]: cookedToday } }} needs={needs} draft={draft} onSelect={(end) => {
                setInventoryEnd(end);
                window.localStorage.setItem("matrik-inventory-period-type", `custom:${end}`);
              }} />
              <p className="meal-period-summary" role="status"><span>{validInventoryWindow
                ? inventoryEnd === null ? t("Idag och alla kommande datum") : rangeLabel(today, inventoryEnd)
                : t("Välj ett slutdatum från och med idag.")}</span>
                {inventoryEnd !== null && <button type="button" className="meal-period-all" onClick={() => {
                  setInventoryEnd(null);
                  window.localStorage.setItem("matrik-inventory-period-type", "all");
                }}>{t("Alla kommande")}</button>}
              </p>
              </section>
            {validInventoryWindow && todayEntries.length > 0 && (
              <section className="meal-cooked-today">
                <h3>{t("Vilka rätter har redan lagats idag?")}</h3>
                {todayEntries.map((entry) => <label className="meal-select-entry" key={entry.id}>
                  <input type="checkbox" checked={cookedToday.includes(entry.id)} onChange={(event) => setCookedOverride((current) => event.target.checked ? [...new Set([...(current ?? cookedToday), entry.id])] : (current ?? cookedToday).filter((id) => id !== entry.id))} />
                  {recipeName(recipes.find((recipe) => recipe.id === entry.recipeId)) || entry.recipeId}
                </label>)}
              </section>
            )}
            </div>}
            {stepIndex === 0 && <div className="meal-inventory-choice">
              <h3 id="meal-inventory-choice-title">{t("Vad vill du inventera?")}</h3>
              <div className="meal-selection-options meal-flow-options" role="radiogroup" aria-labelledby="meal-inventory-choice-title">
                <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "new"} onChange={() => setInventoryMode("new")} /><span><strong>{t("Inventera nya måltider")}</strong><small>{t("Nya måltider; tidigare behov kvarstår. Färdighandlade behöver inte inventeras igen.")}</small></span></label>
                <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "all"} onChange={() => setInventoryMode("all")} /><span><strong>{t("Inventera allt på nytt")}</strong><small>{t("Även tidigare färdighandlade måltider inom perioden.")}</small></span></label>
                <label className="meal-selection-option"><input type="radio" name="inventory-flow" checked={inventoryMode === "ingredient"} onChange={() => setInventoryMode("ingredient")} /><span><strong>{t("Kontrollera specifika ingredienser")}</strong><small>{t("Välj vilka ingredienser du vill kontrollera.")}</small></span></label>
              </div>
            </div>}
            {stepIndex === 0 && inventoryMode === "all" && periodRemainingEntries.length > 0 && (
              <p className="meal-inventory-mode-note">{t("Alla återstående måltider inventeras, även tidigare färdighandlade. Inköpslistan räknas om. Genomförda inköp sparas och Avbryt återställer föregående lista.")}</p>
            )}
            {stepIndex === 0 && inventoryMode === "all" && !periodRemainingEntries.length && <p className="meal-selection-empty" role="status">{t("Inga återstående måltider finns i perioden.")}</p>}
            {stepIndex === 0 && inventoryMode === "ingredient" && (
              <div className="meal-selection">
                <p>{t("Välj ingredienser från återstående rätter. Bara de valda ingrediensernas inventeringssvar ersätts; genomförda inköp sparas.")}</p>
                {remainingIngredients.length > 0 ? (
                    <div className="meal-ingredient-picker">
                      <label className="field"><span>{t("Sök ingredienser")}</span><input type="search" value={ingredientSearch} onChange={(event) => setIngredientSearch(event.target.value)} placeholder={t("Sök bland ingredienser…")} /></label>
                      <div className="meal-ingredient-picker-status"><strong>{selectedIngredientKeys.length} {t("valda")}</strong>{selectedIngredientKeys.length > 0 && <button type="button" className="secondary" onClick={() => setIngredientKeys([])}>{t("Avmarkera alla")}</button>}</div>
                      {selectedIngredientKeys.length > 0 && <div className="meal-ingredient-picker-selected" aria-label={t("Valda ingredienser")}>{selectedIngredientKeys.map((key) => {
                        const item = remainingIngredients.find((row) => row.key === key);
                        return <button type="button" key={key} className="secondary" aria-label={`${t("Avmarkera")} ${ingredientName(item)}`} onClick={() => setIngredientKeys((current) => current.filter((value) => value !== key))}>{ingredientName(item)} <X size={14} aria-hidden="true" /></button>;
                      })}</div>}
                      <div className="meal-ingredient-picker-list" role="group" aria-label={t("Ingredienser att kontrollera")}>
                        {visibleIngredients.map((item) => <label key={item.key} className="meal-ingredient-picker-row"><input type="checkbox" checked={selectedIngredientKeys.includes(item.key)} onChange={(event) => setIngredientKeys((current) => event.target.checked ? [...new Set([...current, item.key])] : current.filter((key) => key !== item.key))} /><span><strong><IngredientIcon ingredientId={item.ingredientId} />{ingredientName(item)}</strong><small>{item.checkOnly ? t("Efter behov") : quantityText(item.amount, item.unit)}</small></span></label>)}
                        {!visibleIngredients.length && <p>{t("Inga ingredienser matchar sökningen.")}</p>}
                      </div>
                    </div>
                  ) : <p>{t("Inga ingredienser att kontrollera.")}</p>}
              </div>
            )}
            {stepIndex === 0 && inventoryMode === "new" && !newScopeEntries.length && <p className="meal-selection-empty" role="status">{t("Inga nya planerade rätter behöver inventeras i perioden.")}</p>}
            {stepIndex === 0 && scopeEntries.length > 0 && <details className="meal-scope-summary">
              <summary>{scopeEntries.length} {scopeEntries.length === 1 ? t("måltid omfattas") : t("måltider omfattas")}</summary>
              <ul>{scopeEntries.map((entry) => <li key={entry.id}>{experienceDate.format(asDate(entry.date))} · {recipeName(recipes.find((recipe) => recipe.id === entry.recipeId)) || entry.recipeId} · {entry.servings} {t("port.")}</li>)}</ul>
            </details>}
            {stepIndex === 0 && <button type="button" className="primary meal-selection-submit" disabled={inventoryMode === "ingredient" ? !selectedIngredientKeys.length : !scopeEntries.length} onClick={inventoryMode === "all" ? beginFullReinventory : inventoryMode === "ingredient" ? beginIngredientCheck : beginInventory}>{t("Fortsätt till inventering")}</button>}
            {draft && !editingDraft && (
              <>
                <details className="weekly-choices meal-draft-overview">
                  <summary>
                    {draft.from
                      ? rangeLabel(draft.from, draft.to)
                      : t("Manuella varor")}{" "}
                    · {Object.keys(draft.meals).length}{" "}
                    {Object.keys(draft.meals).length === 1
                      ? t("tillfälle")
                      : t("tillfällen")}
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
                          · {entry.servings}{t("port.")}</li>
                      ))}
                  </ul>
                </details>
                {phase === "bought" && (
                  <BackNavigation className="meal-reopen-inventory" onClick={() => goToStep(1)}>{t("Ändra inventering")}</BackNavigation>
                )}
                {stale ? (
                  <div className="notice">
                    <p>{t("Receptets behov har ändrats. Uppdatera listan för att fortsätta.")}</p>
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
                    >{t("Skapa om listan")}</button>
                  </div>
                ) : (
                  <p>
                    {phase === "home"
                      ? t("Bocka av det som finns hemma. Ange mängden om du har mindre än vad som behövs.")
                      : t("Bocka av det du har köpt. Du kan bekräfta även ett delvis genomfört inköp.")}
                  </p>
                )}
                {bulkState.items.length > 0 && (
                  <div className="meal-bulk-actions">
                    <label className="meal-bulk-toggle">
                      <input
                        type="checkbox"
                        aria-label={phase === "home" ? t("Markera alla ingredienser") : t("Markera alla varor")}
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
                      <strong aria-hidden="true">{t("Alla")}</strong>
                    </label>
                    <span className="meal-bulk-count">
                      {bulkState.fullCount} {t("av")} {bulkState.items.length}
                    </span>
                  </div>
                )}
                {(phase === "home" ? bulkState.items : shoppingItems).map(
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
                          t("Inventeringen är slutförd. Inköpslistan visar det som återstår att köpa."),
                        )
                      }
                    >{t("Slutför inventering och visa inköpslista")}</button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        send({ type: "cancelInventory", id: draft.id })
                      }
                    >{t("Avbryt inventeringen")}</button>
                  </div>
                )}
                {phase === "bought" && (
                  <>
                    {shoppingItems.length === 0 && (
                      <p className="meal-selection-empty">{t("Alla ingredienser finns hemma. Lägg till andra varor vid behov.")}</p>
                    )}
                    <section className="meal-manual">
                      <h3>{t("Andra varor ·")} {draft.manual.length}</h3>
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
                          >{t("Redigera")}</button>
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
                          >{t("Ta bort")}</button>
                        </div>
                      ))}
                      <details
                        ref={manualDetailsRef}
                        className="weekly-choices meal-add-manual"
                      >
                        <summary>{t("Lägg till eller redigera vara")}</summary>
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
                            aria-label={t("Varans namn")}
                            placeholder={t("Lägg till vara")}
                            value={manualName}
                            onChange={(event) =>
                              setManualName(event.target.value)
                            }
                          />
                          <input
                            aria-label={t("Mängd")}
                            placeholder={t("Mängd (valfritt)")}
                            value={manualAmount}
                            onChange={(event) =>
                              setManualAmount(event.target.value)
                            }
                          />
                          <input
                            aria-label={t("Kommentar till varan")}
                            placeholder={t("Kommentar (valfritt)")}
                            value={manualComment}
                            onChange={(event) =>
                              setManualComment(event.target.value)
                            }
                          />
                          <button className="secondary">
                            {manualKey ? t("Spara vara") : t("Lägg till")}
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
                        {canShareText ? t("Dela") : t("Kopiera")}
                      </button>
                      <details
                        ref={shareMenuRef}
                        className="shopping-share-menu"
                      >
                        <summary
                          className="secondary shopping-action shopping-more-action"
                          aria-label={t("Fler alternativ för inköpslistan")}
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
                            >{t("Kopiera")}</button>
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
                          >{t("Spara som textfil")}</button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              const blob = new Blob(
                                ["\ufeff", shoppingListCsv(draft, exportOptions)],
                                { type: "text/csv;charset=utf-8" },
                              );
                              const url = URL.createObjectURL(blob);
                              const link = document.createElement("a");
                              link.href = url;
                              link.download = "matrik-inkopslista.csv";
                              link.click();
                              setTimeout(() => URL.revokeObjectURL(url), 1000);
                            }}
                          >{t("Spara som CSV")}</button>
                        </div>
                      </details>
                    </div>
                    <details className="weekly-choices meal-shopping-comment">
                      <summary>{t("Kommentar till inköpet")}</summary>
                      <label className="field">
                        <span className="sr-only">{t("Kommentar till inköpet")}</span>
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
                      >{t("Bekräfta genomfört inköp")}</button>
                      <button
                        className="secondary"
                        onClick={() => setConfirmation({ title: t(dialogCopy.meal.discardTitle), body: t(dialogCopy.meal.discardBody), confirmLabel: t(dialogCopy.meal.discardConfirm), destructive: true, onConfirm: () => void send({ type: "discard", id: draft.id }) })}
                      >{t("Avbryt inköpsplaneringen")}</button>
                      {unchecked > 0 && (
                        <small>
                          {unchecked}{" "}
                          {unchecked === 1
                            ? t("vara är ännu inte täckt.")
                            : t("varor är ännu inte täckta.")}
                        </small>
                      )}
                    </div>
                  </>
                )}
              </>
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
      {confirmation && <MatrikDialog title={confirmation.title} confirmLabel={confirmation.confirmLabel} destructive={confirmation.destructive}
        onCancel={() => setConfirmation(null)} onConfirm={() => { setConfirmation(null); confirmation.onConfirm(); }}>
        {confirmation.body}
      </MatrikDialog>}
      <dialog
        ref={finishDialogRef}
        className="meal-bulk-dialog meal-finish-dialog"
        aria-labelledby="meal-finish-dialog-title"
        onCancel={() => setFinishDialog(null)}
        onClose={() => setFinishDialog(null)}
        onClick={(event) => closeDialogOnBackdrop(event, () => setFinishDialog(null))}
      >
        {finishDialog && (
          <>
            <h2 id="meal-finish-dialog-title">{t("Bekräfta genomfört inköp")}</h2>
            <div className="meal-bulk-choices">
              {purchaseState === "none" ? (
                <>
                  <p>{t("Inga varor är markerade som inköpta.")}</p>
                  <p className="meal-finish-help">{t("Vid delinköp, markera först de varor du har köpt.")}</p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(true)}
                  >{t("Ja, allt är inköpt")}</button>
                </>
              ) : purchaseState === "all" ? (
                <>
                  <p>
            {purchaseProgress.total === 1
                      ? t("Den enda varan är helt inköpt.")
                      : `${t("Samtliga")} ${purchaseProgress.total} ${t("varor är helt inköpta.")}`} {t("Inköpet kommer att avslutas.")}</p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(false)}
                  >{t("Bekräfta inköp")}</button>
                </>
              ) : (
                <>
                  <p>
                    {purchaseProgress.complete} {t("av")} {purchaseProgress.total} {t("varor helt inköpta.")} {purchaseRemaining}{" "}
                    {purchaseRemaining === 1 ? t("vara") : t("varor")} {t("återstår att köpa.")}{purchasePartial > 0 && (
                      <>
                        {" "}
                        {purchasePartial}{" "}
                        {purchasePartial === 1
                          ? t("vara är delvis inköpt")
                          : t("varor är delvis inköpta")}
                        .
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmPurchase(false)}
                  >{t("Bekräfta markerade inköp")}<small>{t("Sparade markeringar och exakta mängder registreras. Resten ligger kvar på inköpslistan.")}</small>
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void confirmPurchase(true)}
                  >{t("Allt är inköpt")}<small>{t("Även kvarstående behov räknas som köpt. Otillräckliga delmängder ersätts med full mängd; redan tillräckliga exakta mängder bevaras.")}</small>
                  </button>
                </>
              )}
              <button
                type="button"
                className="meal-bulk-cancel"
                onClick={() => setFinishDialog(null)}
              >{t("Avbryt")}</button>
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
        onClick={(event) => closeDialogOnBackdrop(event, () => setBulkDialog(null))}
      >
        {bulkDialog && (
          <>
            <h2 id="meal-bulk-dialog-title">{t("Manuellt angivna mängder")}</h2>
            <label className="meal-bulk-preserve"><input type="checkbox" checked={preserveManualQuantities} onChange={(event) => setPreserveManualQuantities(event.target.checked)} /> {t("Behåll angivna mängder och deras markeringar")}</label>
            <div className="meal-bulk-choices">
              <button
                type="button"
                className="primary"
                onClick={() => bulkAction("all", preserveManualQuantities)}
              >
                {preserveManualQuantities ? t("Markera övriga") : t("Markera alla")}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => bulkAction("none", preserveManualQuantities)}
              >
                {preserveManualQuantities ? t("Avmarkera övriga") : t("Avmarkera alla")}
              </button>
              <button
                type="button"
                className="meal-bulk-cancel"
                onClick={() => setBulkDialog(null)}
              >{t("Avbryt")}</button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
