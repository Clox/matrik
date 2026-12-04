import React, {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  applyMealPlanAction,
  allPurchaseChecks,
  amountToBuy,
  asDate,
  bulkSelection,
  cardRecipeId,
  dateKey,
  draftMatches,
  enteredCardRecipeId,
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
} from "../shared/shopping-list.js";
import { grammaticalUnit } from "../shared/ingredient-label.js";
import { shoppingListText } from "../shared/shopping-export.js";
import { currentRecipes } from "../shared/recipe-status.js";
import MealChoices from "./MealChoices.jsx";
import RecipeImageLightbox from "./RecipeImageLightbox.jsx";
import { displayImageStyle, recipeImageUrl } from "./recipe-display-image.js";
import { beginSync, clearSyncError } from "./sync-state.js";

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
const monthStart = (value) => `${value.slice(0, 7)}-01`;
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
const statusIcon = { done: "✓", pending: "🛒", planned: "" };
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
          Ta bort tillfället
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
        Välj färdighandlade måltider vars aktuella behov ska kontrolleras igen.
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
          {sourcesOpen ? "⌄" : "›"}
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
            ← Tidigare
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
            <button
              type="button"
              className={`meal-calendar-day ${meals.length ? "" : "is-empty"} ${day === today ? "is-today" : ""}`}
              aria-current={day === today ? "date" : undefined}
              data-month-start={
                asDate(day).getDate() === 1 ? "true" : undefined
              }
              style={
                asDate(day).getDate() === 1
                  ? { gridColumnStart: ((asDate(day).getDay() + 6) % 7) + 1 }
                  : undefined
              }
              key={day}
              onClick={() => openDay(day)}
              aria-label={`${fullDate.format(asDate(day))}: ${meals.length ? meals.map((entry) => recipes.find((item) => item.id === entry.recipeId)?.name || entry.recipeId).join(", ") : "Inga planerade rätter"}`}
            >
              {meals.length > 0 && (
                <span className="meal-calendar-images" aria-hidden="true">
                  {meals.map((entry) => (
                    <span className="meal-calendar-image" key={entry.id}>
                      <img
                        src={recipeImageUrl(entry.recipeId)}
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
                  {asDate(day).getDate() === 1 && (
                    <b> · {monthTitle.format(asDate(day)).split(" ")[0]}</b>
                  )}
                </span>
                {day === today && (
                  <span className="meal-calendar-today-label">Idag</span>
                )}
              </span>
              <span className="meal-calendar-day-meals">
                {meals.map((entry) => {
                  const recipe = recipes.find(
                    (item) => item.id === entry.recipeId,
                  );
                  const status = mealStatus(plan, needs, draft, entry);
                  return (
                    <span
                      key={entry.id}
                      className={`meal-calendar-meal is-${status}`}
                      title={`${recipe?.name || entry.recipeId} · ${statusText[status]}`}
                    >
                      <span className="meal-calendar-meal-name">
                        {recipe?.name || entry.recipeId}
                      </span>
                      {status !== "planned" && (
                        <span
                          className="meal-calendar-meal-status"
                          aria-label={statusText[status]}
                        >
                          {statusIcon[status]}
                        </span>
                      )}
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>
      <div className="meal-actions meal-calendar-bottom">
        <button type="button" className="secondary" onClick={onMore}>
          Visa nästa månad ↓
        </button>
        <button type="button" className="secondary" onClick={onShopping}>
          Till inventering och inköp →
        </button>
      </div>
    </>
  );
}

export default function MealCalendar({
  recipes,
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
  const [fullImage, setFullImage] = useState(null);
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
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("Maträtt");
  const codeInput = useRef(null);
  useEffect(() => {
    if (!recipeRequest) return;
    setDate(recipeRequest.date || dateKey(new Date()));
    setCode(recipeRequest.id);
    setCategory(recipeRequest.type || "Maträtt");
    setCalendarMode("quick");
    onRecipeRequestConsumed();
  }, [recipeRequest]);
  const [scan, setScan] = useState(false);
  const [advance, setAdvance] = useState(
    () => localStorage.getItem("matrik.autoAdvance") === "true",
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
  const [bulkDialog, setBulkDialog] = useState(null);
  const [finishDialog, setFinishDialog] = useState(null);
  const bulkDialogRef = useRef(null);
  const finishDialogRef = useRef(null);
  const lastBulkIntent = useRef(null);
  const saving = useRef(false);
  const confirmedPlan = useRef(null);
  const pendingChecks = useRef([]);
  const pendingTransition = useRef(null);
  const checkFlush = useRef(null);
  const periodInitialized = useRef(false);
  const active = useMemo(() => currentRecipes(recipes), [recipes]);
  const needs = useMemo(
    () => mealNeeds(recipes, plan?.entries || []),
    [recipes, plan?.entries],
  );

  function persistChecks() {
    if (pendingChecks.current.length)
      localStorage.setItem(
        "matrik.pendingMealChecks",
        JSON.stringify({
          draftId: confirmedPlan.current?.draft?.id,
          actions: pendingChecks.current,
        }),
      );
    else localStorage.removeItem("matrik.pendingMealChecks");
  }

  function showOptimistic(base = confirmedPlan.current) {
    if (!base) return;
    try {
      let current = pendingChecks.current.reduce(
        (state, action) => applyMealPlanAction(state, action, recipes),
        base,
      );
      if (pendingTransition.current)
        current = applyMealPlanAction(
          current,
          pendingTransition.current,
          recipes,
        );
      setPlan(current);
    } catch (failure) {
      setPlan(base);
      setCheckError(
        `Osparade ändringar kunde inte tillämpas: ${failure.message}`,
      );
    }
  }

  function flushChecks() {
    if (!pendingChecks.current.length) return Promise.resolve(true);
    if (checkFlush.current) return checkFlush.current;
    const finishSync = beginSync(() => flushChecks());
    const task = (async () => {
      let conflicts = 0;
      while (pendingChecks.current.length) {
        const action = pendingChecks.current[0];
        if (
          !confirmedPlan.current?.draft ||
          confirmedPlan.current.draft.id !== action.id
        )
          throw new Error(
            "Den aktiva listan har ändrats. Osparade kryssningar finns kvar för återförsök.",
          );
        const response = await fetch("/api/meal-plan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-matrik-csrf": csrf,
          },
          body: JSON.stringify({
            revision: confirmedPlan.current.revision,
            action,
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
        persistChecks();
        showOptimistic();
      }
      setCheckError("");
      clearSyncError();
      finishSync();
      return true;
    })()
      .catch((failure) => {
        finishSync(failure);
        setCheckError(`Ändringarna är inte sparade: ${failure.message}`);
        return false;
      })
      .finally(() => {
        checkFlush.current = null;
      });
    checkFlush.current = task;
    return task;
  }

  function queueCheck(action) {
    if (!confirmedPlan.current?.draft) return;
    pendingChecks.current.push(action);
    persistChecks();
    showOptimistic();
    if (!saving.current && !pendingTransition.current) void flushChecks();
  }

  async function loadPlan() {
    try {
      const current = await json("/api/meal-plan");
      if (!confirmedPlan.current) {
        try {
          const saved = JSON.parse(
            localStorage.getItem("matrik.pendingMealChecks") || "null",
          );
          if (
            saved?.draftId === current.draft?.id &&
            Array.isArray(saved.actions)
          )
            pendingChecks.current = saved.actions;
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
    loadPlan();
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
    if (
      finishDialog &&
      finishDialogRef.current &&
      !finishDialogRef.current.open
    )
      finishDialogRef.current.showModal();
    if (!finishDialog && finishDialogRef.current?.open)
      finishDialogRef.current.close();
  }, [finishDialog]);

  async function send(action, success = "") {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    let finishSync;
    try {
      if (!(await flushChecks())) return false;
      finishSync = beginSync();
      const response = await fetch("/api/meal-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({
          revision: confirmedPlan.current.revision,
          action,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.plan) {
          confirmedPlan.current = result.plan;
          showOptimistic();
        } else if (response.status === 409) await refreshRecipes();
        throw new Error(result.error || `Fel ${response.status}`);
      }
      if (result.revision >= confirmedPlan.current.revision) {
        confirmedPlan.current = result;
        showOptimistic();
      }
      setMessage(success);
      clearSyncError();
      finishSync();
      finishSync = null;
      if (
        action.type === "generate" &&
        !draftMatches(result, mealNeeds(recipes, result.entries))
      ) {
        try {
          await refreshRecipes();
        } catch {
          setError("Listan sparades. Receptregistret kunde inte uppdateras.");
        }
      }
      return result;
    } catch (failure) {
      finishSync?.(failure);
      setError(failure.message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function changeStage(action, success = "") {
    if (saving.current || pendingTransition.current || checkError) return false;
    try {
      applyMealPlanAction(plan, action, recipes);
    } catch (failure) {
      setError(failure.message);
      return false;
    }
    pendingTransition.current = action;
    saving.current = true;
    setBusy(true);
    showOptimistic();
    window.scrollTo(0, 0);
    setError("");
    if (!(await flushChecks())) {
      pendingTransition.current = null;
      saving.current = false;
      setBusy(false);
      showOptimistic();
      return false;
    }
    const finishSync = beginSync();
    try {
      let result;
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch("/api/meal-plan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-matrik-csrf": csrf,
          },
          body: JSON.stringify({
            revision: confirmedPlan.current.revision,
            action,
          }),
        });
        result = await response.json();
        if (response.status === 409 && result.plan) {
          confirmedPlan.current = result.plan;
          showOptimistic();
          continue;
        }
        if (!response.ok)
          throw new Error(result.error || `Fel ${response.status}`);
        break;
      }
      if (
        !result?.revision ||
        result.revision <= confirmedPlan.current.revision
      )
        throw new Error("Kunde inte synkronisera steget. Försök igen.");
      confirmedPlan.current = result;
      pendingTransition.current = null;
      showOptimistic();
      setMessage(success);
      clearSyncError();
      finishSync();
      return result;
    } catch (failure) {
      finishSync(failure);
      pendingTransition.current = null;
      showOptimistic();
      setError(`Stegbytet sparades inte: ${failure.message}`);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
      if (pendingChecks.current.length) void flushChecks();
    }
  }

  async function add(rawCode, fromScan = false) {
    const id = fromScan
      ? cardRecipeId(rawCode)
      : enteredCardRecipeId(rawCode, category);
    const recipe = active.find((item) => item.id === id);
    if (!recipe) {
      setError("Hittade inget aktivt recept med det kortnumret.");
      return;
    }
    const saved = await send(
      { type: "add", date, recipeId: id },
      `${recipe.name} lades till ${shortDate.format(asDate(date))}.`,
    );
    if (saved) {
      setCode("");
      setUndoId(saved.entries.at(-1)?.id);
      if (advance) setDate((current) => shiftDate(current, 1));
      if (!fromScan) requestAnimationFrame(() => codeInput.current?.focus());
      navigator.vibrate?.(80);
    }
  }

  function acceptScan(value) {
    if (saving.current) return null;
    const id = cardRecipeId(value);
    if (!active.some((recipe) => recipe.id === id)) return false;
    add(id, true);
    return true;
  }

  if (!plan)
    return (
      <section className="paper">
        <h1>Måltidsplan</h1>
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
    } else if (index === 1 && phase === "bought") {
      void changeStage({ type: "reopenInventory", id: draft.id });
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
      "Inköpet registrerades. Kvarstående varor ligger kvar på listan.",
    );
    if (!saved) setFinishDialog(true);
  };
  const { pending, shortcuts } = inventoryCandidates(plan, needs, today);
  const coveredEntries = plan.entries
    .filter(
      (entry) => isCovered(plan, needs, entry) && !plan.draft?.meals[entry.id],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const openReinventory = (entryId) => {
    setReinventorySelected([entryId]);
    setEditingDraft(Boolean(plan.draft));
    onViewChange("shopping");
    window.scrollTo(0, 0);
  };
  const beginReinventory = async () => {
    const ids = reinventorySelected.filter((id) =>
      coveredEntries.some((entry) => entry.id === id),
    );
    if (!ids.length) return;
    if (
      await send({ type: "generate", mealIds: ids, reinventoryMealIds: ids })
    ) {
      setReinventorySelected([]);
      window.scrollTo(0, 0);
    }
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
        <h1>{view === "calendar" ? "Måltidsplan" : "Inventering och inköp"}</h1>
      </header>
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
          <button
            type="button"
            className="secondary"
            onClick={() => void flushChecks()}
          >
            Försök spara igen
          </button>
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
                  setDate(day);
                  setEditingEntryId(null);
                  setCalendarMode("day");
                  requestAnimationFrame(() => window.scrollTo(0, 0));
                }}
                onPlan={() => {
                  setDate(today);
                  setCalendarMode("quick");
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
                    setScan(false);
                    setCalendarMode("overview");
                    requestAnimationFrame(() =>
                      window.scrollTo(0, overviewScroll.current),
                    );
                  }}
                >
                  ← Kalenderöversikt
                </button>
                <h2 className="meal-date-heading">
                  {fullDate.format(asDate(date))}
                </h2>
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
                                onClick={() =>
                                  setFullImage({
                                    src: recipeImageUrl(entry.recipeId),
                                    name: recipe?.name || entry.recipeId,
                                  })
                                }
                              >
                                <img
                                  src={recipeImageUrl(entry.recipeId)}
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
                                  {statusIcon[status]} {statusText[status]}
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
                                    onClick={() => onOpenRecipe(entry.recipeId)}
                                  >
                                    Visa recept
                                  </button>
                                  <button
                                    type="button"
                                    className="secondary"
                                    onClick={() => {
                                      setEditingEntryId(entry.id);
                                      setCalendarMode("edit");
                                    }}
                                  >
                                    Redigera måltid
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
                        onClick={() => setCalendarMode("quick")}
                      >
                        + Lägg till rätt
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => onViewChange("shopping")}
                      >
                        Till inventering och inköp →
                      </button>
                    </div>
                  </div>
                )}
                {calendarMode === "edit" && (
                  <div className="meal-edit-view">
                    <button
                      type="button"
                      className="meal-back-overview"
                      onClick={() => setCalendarMode("day")}
                    >
                      ← Till dagvyn
                    </button>
                    {entries
                      .filter((entry) => entry.id === editingEntryId)
                      .map((entry) => (
                        <MealEntry
                          key={entry.id}
                          entry={entry}
                          recipe={recipes.find(
                            (item) => item.id === entry.recipeId,
                          )}
                          covered={isCovered(plan, needs, entry)}
                          pending={Boolean(draft?.meals[entry.id])}
                          send={send}
                          allEntries={plan.entries}
                          recipes={recipes}
                          experiences={plan.experiences || []}
                          recipeNote={plan.recipeNotes?.[entry.recipeId]}
                          onReinventory={openReinventory}
                        />
                      ))}
                  </div>
                )}
                {calendarMode === "quick" && (
                  <>
                    <form
                      className="meal-actions meal-add"
                      onSubmit={(event) => {
                        event.preventDefault();
                        add(code);
                      }}
                    >
                      <label className="field">
                        <span>Datum</span>
                        <SwedishDateInput
                          value={date}
                          required
                          onChange={setDate}
                        />
                      </label>
                      <fieldset className="meal-category" aria-label="Korttyp">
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
                      </fieldset>
                      <label className="field meal-code-field">
                        <span>Kortnummer</span>
                        <input
                          ref={codeInput}
                          value={code}
                          placeholder="T.ex. 39"
                          inputMode="numeric"
                          autoCapitalize="characters"
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) => setCode(event.target.value)}
                        />
                      </label>
                      <button className="primary" disabled={!code.trim()}>
                        Lägg till rätt
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setScan(!scan)}
                      >
                        {scan ? "Stäng kamera" : "Skanna QR"}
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
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setDate(shiftDate(date, 1))}
                      >
                        Nästa dag →
                      </button>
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
                      <Suspense
                        fallback={<p role="status">Startar QR-läsaren…</p>}
                      >
                        <CardScanner
                          accept={acceptScan}
                          close={() => setScan(false)}
                        />
                      </Suspense>
                    )}
                    {!entries.length && (
                      <p className="weekly-empty">
                        Inga rätter planerade för dagen.
                      </p>
                    )}
                    {entries.map((entry) => (
                      <MealEntry
                        key={entry.id}
                        entry={entry}
                        recipe={recipes.find(
                          (item) => item.id === entry.recipeId,
                        )}
                        covered={isCovered(plan, needs, entry)}
                        pending={Boolean(draft?.meals[entry.id])}
                        send={send}
                        allEntries={plan.entries}
                        recipes={recipes}
                        experiences={plan.experiences || []}
                        recipeNote={plan.recipeNotes?.[entry.recipeId]}
                        onReinventory={openReinventory}
                      />
                    ))}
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
                    {index < stepIndex ? "✓" : index + 1}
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
            {editingDraft && draft && (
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
            {!draft &&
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
                        <strong>Alla planerade rätter</strong>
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
            {!draft && (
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
                  <button
                    type="button"
                    className="primary"
                    disabled={!reinventorySelected.length}
                    onClick={beginReinventory}
                  >
                    Börja inventera på nytt ·{" "}
                    {mealCount(reinventorySelected.length)}
                  </button>
                }
              />
            )}
            {draft && !editingDraft && (
              <>
                {pending.length > 0 && (
                  <p className="meal-extra-pending">
                    {mealCount(pending.length)} till kan läggas till.{" "}
                    <button type="button" onClick={() => goToStep(0)}>
                      Gå till Urval
                    </button>
                  </p>
                )}
                <details className="weekly-choices meal-draft-overview">
                  <summary>
                    {draft.from
                      ? rangeLabel(draft.from, draft.to)
                      : "Manuella varor"}{" "}
                    · {Object.keys(draft.meals).length} tillfällen
                  </summary>
                  <ul>
                    {plan.entries
                      .filter((entry) => draft.meals[entry.id])
                      .sort((a, b) => a.date.localeCompare(b.date))
                      .map((entry) => (
                        <li key={entry.id}>
                          {experienceDate.format(asDate(entry.date))} ·{" "}
                          {recipes.find((item) => item.id === entry.recipeId)
                            ?.name || entry.recipeId}{" "}
                          · {entry.servings} port.
                        </li>
                      ))}
                  </ul>
                  <button
                    type="button"
                    className="meal-edit-inventory"
                    onClick={() => goToStep(0)}
                  >
                    Ändra måltidsurval och portioner
                  </button>
                </details>
                {phase === "bought" && (
                  <button
                    type="button"
                    className="secondary meal-reopen-inventory"
                    onClick={() => goToStep(1)}
                  >
                    ← Ändra inventering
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
                      {phase === "home"
                        ? "Markera alla ingredienser"
                        : "Markera alla varor"}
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
                      onClick={() => {
                        if (
                          window.confirm(
                            draft.rollback
                              ? "Avbryt den påbörjade inventeringen? Den tidigare aktiva inköpslistan återställs."
                              : "Avbryt inventeringen? Den öppna listan och dess avbockningar tas bort. Måltidsplaneringen och tidigare inköp sparas.",
                          )
                        )
                          send({ type: "cancelInventory", id: draft.id });
                      }}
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
                        className="secondary"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(exportText);
                            setMessage("Inköpslistan kopierades.");
                            setError("");
                          } catch {
                            setError("Kunde inte kopiera inköpslistan.");
                          }
                        }}
                      >
                        Kopiera lista
                      </button>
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
                        Exportera text
                      </button>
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
                          {unchecked} {unchecked === 1 ? "vara är" : "varor är"}{" "}
                          ännu inte täckta.
                        </small>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            {plan.history.length > 0 && (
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
        onClose={() => setFullImage(null)}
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
                    Samtliga {purchaseProgress.total} varor är helt inköpta.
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
