import React, {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  amountToBuy,
  asDate,
  cardRecipeId,
  dateKey,
  draftMatches,
  isCovered,
  itemReady,
  mealNeeds,
  shiftDate,
  weekStart,
} from "../shared/meal-plan.js";
import {
  applyIngredientChoice,
  formatAmount,
  packagesToBuy,
} from "../shared/shopping-list.js";
import { grammaticalUnit } from "../shared/ingredient-label.js";
import { currentRecipes } from "../shared/recipe-status.js";
import MealChoices from "./MealChoices.jsx";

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
const weekday = new Intl.DateTimeFormat("sv-SE", { weekday: "short" });
const rangeLabel = (from, to) => (from === to ? from : `${from} – ${to}`);
const quantityText = (amount, unit) =>
  `${formatAmount(amount)} ${grammaticalUnit(unit, amount)}`.trim();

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
  return (
    <article className="weekly-meal meal-entry">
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
        <summary>Datum och portioner</summary>
        <form
          className="meal-actions meal-entry-edit"
          onSubmit={(event) => {
            event.preventDefault();
            edit({ date, servings: Number(servings) });
          }}
        >
          <label className="field">
            <span>Datum</span>
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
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
        <summary>Permanent receptanteckning</summary>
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
        <summary>Erfarenheter av rätten</summary>
        <ul>
          {experiences
            .filter((item) => item.recipeId === entry.recipeId)
            .map((item) => (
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

function ShoppingItem({ item, check, setCheck, phase }) {
  const field = phase === "home" ? "homeQuantity" : "boughtQuantity";
  const checked = Boolean(check[phase]);
  const [quantity, setQuantity] = useState(check[field] ?? "");
  useEffect(() => setQuantity(check[field] ?? ""), [check[field]]);
  const remaining = amountToBuy(item, check);
  const packages = remaining > 0 ? packagesToBuy(item, remaining) : null;
  const commitQuantity = () => {
    const raw = String(quantity).trim();
    if (!raw) return setCheck(field, null);
    const parsed = Number(raw.replace(",", "."));
    if (/^\d+(?:[,.]\d+)?$/.test(raw) && Number.isFinite(parsed))
      setCheck(field, parsed);
  };
  return (
    <article className="weekly-shopping-item meal-shopping-item">
      <div className="weekly-shopping-top">
        <strong>{item.name}</strong>
        <b>
          {item.checkOnly
            ? "Efter behov"
            : quantityText(item.amount, item.unit)}
        </b>
      </div>
      <div className="meal-checks meal-inline-check">
        <label className="meal-check-label">
          <input
            type="checkbox"
            checked={checked}
            onChange={(event) => setCheck(phase, event.target.checked)}
          />{" "}
          {phase === "home" ? "Finns hemma" : "Köpt"}
        </label>
        {checked && !item.checkOnly && (
          <label className="meal-inline-quantity">
            <span className="sr-only">
              Exakt mängd {phase === "home" ? "hemma" : "köpt"}
            </span>
            <input
              inputMode="decimal"
              value={quantity}
              placeholder={`Minst ${formatAmount(item.amount)}`}
              onChange={(event) => setQuantity(event.target.value)}
              onBlur={commitQuantity}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <span>{item.unit}</span>
          </label>
        )}
      </div>
      <p className={remaining === 0 ? "meal-covered" : "meal-to-buy"}>
        {check.needsReview
          ? "Kontrollera den ökade mängden hemma."
          : remaining === 0
            ? phase === "home"
              ? "Tillräckligt hemma"
              : "Färdighandlat"
            : remaining === null
              ? "Behöver kontrolleras"
              : `${phase === "home" ? "Att köpa" : "Kvar att köpa"}: ${quantityText(remaining, item.unit)}${packages ? ` (${packages.count} × ${packages.size})` : ""}`}
      </p>
      {item.checkSources?.length > 0 && (
        <p className="weekly-hint">
          Kontrollera också mängden som används efter behov.
        </p>
      )}
      <details className="meal-sources">
        <summary>Visa vilka rätter varan behövs till</summary>
        <ul>
          {item.sources.map((source, index) => (
            <li key={index}>
              {source.recipeName} · {source.day} ·{" "}
              {source.checkOnly
                ? "efter behov"
                : quantityText(source.amount, source.unit)}
            </li>
          ))}
        </ul>
        {item.notes.length > 0 && <p>{item.notes.join(" · ")}</p>}
      </details>
    </article>
  );
}

export default function MealCalendar({
  recipes,
  csrf,
  json,
  showLegacy,
  refreshRecipes,
}) {
  const today = dateKey(new Date());
  const [date, setDate] = useState(today);
  const [period, setPeriod] = useState({
    from: today,
    to: shiftDate(weekStart(today), 6),
  });
  const [plan, setPlan] = useState(null);
  const [view, setView] = useState("calendar");
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [advance, setAdvance] = useState(
    () => localStorage.getItem("matrik.autoAdvance") === "true",
  );
  const [phase, setPhase] = useState("home");
  const [manualName, setManualName] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualComment, setManualComment] = useState("");
  const [manualKey, setManualKey] = useState(null);
  const [undoId, setUndoId] = useState(null);
  const [selectedMeals, setSelectedMeals] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const saving = useRef(false);
  const periodInitialized = useRef(false);
  const active = useMemo(() => currentRecipes(recipes), [recipes]);
  const needs = useMemo(
    () => mealNeeds(recipes, plan?.entries || []),
    [recipes, plan?.entries],
  );

  async function loadPlan() {
    try {
      const current = await json("/api/meal-plan");
      setPlan((previous) =>
        !previous || current.revision > previous.revision ? current : previous,
      );
      if (!periodInitialized.current) {
        const upcoming = current.entries.filter((entry) => entry.date >= today);
        const last = upcoming.reduce(
          (max, entry) => (!max || entry.date > max ? entry.date : max),
          today,
        );
        setPeriod({ from: today, to: last });
        periodInitialized.current = true;
      }
      setLoadError("");
    } catch (failure) {
      setLoadError(failure.message);
    }
  }

  useEffect(() => {
    loadPlan();
    const onVisible = () => {
      if (!document.hidden && !saving.current) loadPlan();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(onVisible, 15000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);

  async function send(action, success = "") {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/meal-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({ revision: plan.revision, action }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.plan) setPlan(result.plan);
        else if (response.status === 409) await refreshRecipes();
        throw new Error(result.error || `Fel ${response.status}`);
      }
      setPlan((previous) =>
        previous.revision > result.revision ? previous : result,
      );
      setMessage(success);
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
      setError(failure.message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function add(rawCode) {
    const id = cardRecipeId(rawCode);
    const recipe = active.find((item) => item.id === id);
    if (!recipe) {
      setError("Hittade inget aktivt recept med det kort-ID:t.");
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
      navigator.vibrate?.(80);
    }
  }

  function acceptScan(value) {
    if (saving.current) return null;
    const id = cardRecipeId(value);
    if (!active.some((recipe) => recipe.id === id)) return false;
    add(id);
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

  const start = weekStart(date);
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(start, index));
  const entries = plan.entries.filter((entry) => entry.date === date);
  const draft = plan.draft;
  const stale = draft && !draftMatches(plan, needs);
  const unchecked = draft?.items.filter(
    (item) => !itemReady(item, draft.checks[item.key]),
  ).length;
  const pending = plan.entries.filter(
    (entry) =>
      entry.date >= today &&
      !isCovered(plan, needs, entry) &&
      !draft?.meals[entry.id],
  );
  const maxPending = pending.reduce(
    (max, entry) => (!max || entry.date > max ? entry.date : max),
    null,
  );
  const proposed = [0, 3, 7, 14].filter(
    (days) =>
      days === 0 || (maxPending && shiftDate(today, days - 1) <= maxPending),
  );
  const selectPeriod = (days) =>
    setPeriod({
      from: today,
      to: days === 0 ? today : shiftDate(today, days - 1),
    });
  const exportText = draft
    ? [
        ...draft.items
          .filter((item) => amountToBuy(item, draft.checks[item.key]) !== 0)
          .map(
            (item) =>
              `${item.name}: ${item.checkOnly ? "efter behov" : quantityText(amountToBuy(item, draft.checks[item.key]), item.unit)}`,
          ),
        ...draft.manual
          .filter((row) => !draft.checks[row.id]?.bought)
          .map(
            (row) =>
              `${row.name}${row.amount ? `: ${row.amount}` : ""}${row.comment ? ` (${row.comment})` : ""}`,
          ),
      ].join("\n")
    : "";

  return (
    <div className="meal-calendar">
      <header className="meal-header">
        <h1>Måltidsplan</h1>
        <nav className="meal-actions meal-tabs" aria-label="Måltidsplan">
          <button
            className={view === "calendar" ? "primary" : "secondary"}
            aria-pressed={view === "calendar"}
            onClick={() => setView("calendar")}
          >
            Kalender
          </button>
          <button
            className={view === "shopping" ? "primary" : "secondary"}
            aria-pressed={view === "shopping"}
            onClick={() => {
              setScan(false);
              setView("shopping");
            }}
          >
            Inventering och inköp
          </button>
        </nav>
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
      <fieldset className="meal-fieldset" disabled={busy}>
        {view === "calendar" ? (
          <section className="paper meal-calendar-panel">
            <div className="meal-actions meal-week-nav">
              <button
                type="button"
                className="secondary"
                aria-label="Förra veckan"
                onClick={() => setDate(shiftDate(date, -7))}
              >
                ←
              </button>
              <strong>
                {shortDate.format(asDate(start))} –{" "}
                {shortDate.format(asDate(days[6]))}{" "}
                {asDate(days[6]).getFullYear()}
              </strong>
              <button
                type="button"
                className="secondary"
                aria-label="Nästa vecka"
                onClick={() => setDate(shiftDate(date, 7))}
              >
                →
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setDate(today)}
              >
                Idag
              </button>
            </div>
            <div className="meal-week">
              {days.map((day) => {
                const meals = plan.entries.filter(
                  (entry) => entry.date === day,
                );
                const covered = meals.filter((entry) =>
                  isCovered(plan, needs, entry),
                ).length;
                return (
                  <button
                    type="button"
                    key={day}
                    aria-pressed={date === day}
                    className={`meal-day ${covered && covered === meals.length ? "meal-day-covered" : ""}`}
                    onClick={() => setDate(day)}
                  >
                    <span>{weekday.format(asDate(day))}</span>
                    <strong>{asDate(day).getDate()}</strong>
                    <small>
                      {!meals.length
                        ? "–"
                        : covered === meals.length
                          ? "Klart"
                          : covered
                            ? `${covered}/${meals.length} klara`
                            : meals.some((entry) => draft?.meals[entry.id])
                              ? "Inköp väntar"
                              : `${meals.length} ${meals.length === 1 ? "rätt" : "rätter"}`}
                    </small>
                  </button>
                );
              })}
            </div>
            <h2 className="meal-date-heading">
              {fullDate.format(asDate(date))}
            </h2>
            <form
              className="meal-actions meal-add"
              onSubmit={(event) => {
                event.preventDefault();
                add(code);
              }}
            >
              <label className="field">
                <span>Datum</span>
                <input
                  type="date"
                  value={date}
                  required
                  onChange={(event) => {
                    if (event.target.value) setDate(event.target.value);
                  }}
                />
              </label>
              <label className="field">
                <span>Kort-ID</span>
                <input
                  value={code}
                  placeholder="M039 eller D001"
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
            <label className="field meal-default-servings">
              <span>Standardportioner för hushållet</span>
              <input
                type="number"
                min="1"
                max="100"
                value={plan.settings?.servings || 4}
                onChange={(event) => {
                  const servings = Number(event.target.value);
                  if (
                    Number.isInteger(servings) &&
                    servings >= 1 &&
                    servings <= 100
                  )
                    send({ type: "settings", servings });
                }}
              />
            </label>
            {scan && (
              <Suspense fallback={<p role="status">Startar QR-läsaren…</p>}>
                <CardScanner accept={acceptScan} close={() => setScan(false)} />
              </Suspense>
            )}
            {!entries.length && (
              <p className="weekly-empty">Inga rätter planerade för dagen.</p>
            )}
            {entries.map((entry) => (
              <MealEntry
                key={entry.id}
                entry={entry}
                recipe={recipes.find((item) => item.id === entry.recipeId)}
                covered={isCovered(plan, needs, entry)}
                pending={Boolean(draft?.meals[entry.id])}
                send={send}
                allEntries={plan.entries}
                recipes={recipes}
                experiences={plan.experiences || []}
                recipeNote={plan.recipeNotes?.[entry.recipeId]}
              />
            ))}
            <button
              type="button"
              className="secondary meal-shopping-link"
              onClick={() => {
                setScan(false);
                setPeriod({ from: date, to: shiftDate(weekStart(date), 6) });
                setView("shopping");
              }}
            >
              Gå till inköp från valt datum
            </button>
          </section>
        ) : (
          <section className="paper meal-shopping-panel">
            <h2>{phase === "home" ? "Inventering" : "Inköpslista"}</h2>
            <div className="meal-actions meal-period-shortcuts">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setPeriod({ from: today, to: maxPending || today });
                }}
              >
                Alla kommande
              </button>
              {proposed.map((days) => (
                <button
                  type="button"
                  className="secondary"
                  key={days}
                  onClick={() => selectPeriod(days)}
                >
                  {days === 0 ? "Idag" : `Kommande ${days} dagar`}
                </button>
              ))}
            </div>
            <p>
              {draft
                ? "Lägg till fler måltider på samma lista:"
                : "Välj måltider för inventering:"}
            </p>
            <form
              className="meal-actions meal-period"
              onSubmit={(event) => {
                event.preventDefault();
                send({ type: "generate", ...period });
              }}
            >
              <label className="field">
                <span>Från och med</span>
                <input
                  type="date"
                  required
                  value={period.from}
                  onChange={(event) =>
                    setPeriod({
                      from: event.target.value,
                      to:
                        period.to < event.target.value
                          ? event.target.value
                          : period.to,
                    })
                  }
                />
              </label>
              <label className="field">
                <span>Till och med</span>
                <input
                  type="date"
                  required
                  min={period.from}
                  value={period.to}
                  onChange={(event) =>
                    setPeriod({ ...period, to: event.target.value })
                  }
                />
              </label>
              <button
                className="primary"
                disabled={
                  !pending.some(
                    (entry) =>
                      entry.date >= period.from && entry.date <= period.to,
                  )
                }
              >
                {draft ? "Lägg till måltider" : "Börja inventera"}
              </button>
            </form>
            {pending.length > 0 && (
              <details className="weekly-choices">
                <summary>Välj enskilda måltider</summary>
                {pending.map((entry) => (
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
                    />{" "}
                    {entry.date} ·{" "}
                    {
                      recipes.find((recipe) => recipe.id === entry.recipeId)
                        ?.name
                    }
                  </label>
                ))}
                <button
                  type="button"
                  className="secondary"
                  disabled={!selectedMeals.length}
                  onClick={async () => {
                    if (
                      await send({ type: "generate", mealIds: selectedMeals })
                    )
                      setSelectedMeals([]);
                  }}
                >
                  Lägg valda på listan
                </button>
              </details>
            )}
            {draft && (
              <>
                <p>
                  <strong>
                    {draft.from
                      ? rangeLabel(draft.from, draft.to)
                      : "Manuella varor"}
                  </strong>{" "}
                  · {Object.keys(draft.meals).length} tillfällen
                </p>
                <details className="weekly-choices">
                  <summary>Visa och justera måltiderna</summary>
                  {plan.entries
                    .filter((entry) => draft.meals[entry.id])
                    .map((entry) => (
                      <MealEntry
                        key={entry.id}
                        entry={entry}
                        recipe={recipes.find(
                          (item) => item.id === entry.recipeId,
                        )}
                        covered={false}
                        pending
                        send={send}
                        allEntries={plan.entries}
                        recipes={recipes}
                        experiences={plan.experiences || []}
                        recipeNote={plan.recipeNotes?.[entry.recipeId]}
                      />
                    ))}
                </details>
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
                      ? "Bocka av det som finns hemma. Skriv en exakt mängd bara om du vet den."
                      : "Bocka av det du har köpt. Du kan bekräfta även ett delvis genomfört inköp."}
                  </p>
                )}
                <div className="meal-actions meal-tabs">
                  <button
                    type="button"
                    className={phase === "home" ? "primary" : "secondary"}
                    onClick={() => setPhase("home")}
                  >
                    Inventera
                  </button>
                  <button
                    type="button"
                    className={phase === "bought" ? "primary" : "secondary"}
                    onClick={() => setPhase("bought")}
                  >
                    Handla
                  </button>
                </div>
                {phase === "bought" && (
                  <div className="meal-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        send({ type: "bulk", id: draft.id, mode: "all" })
                      }
                    >
                      Markera alla
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        send({ type: "bulk", id: draft.id, mode: "none" })
                      }
                    >
                      Avmarkera alla
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        send({ type: "bulk", id: draft.id, mode: "invert" })
                      }
                    >
                      Invertera
                    </button>
                  </div>
                )}
                {draft.items.map((item) => (
                  <ShoppingItem
                    key={`${draft.id}:${item.key}`}
                    item={item}
                    check={draft.checks[item.key] || {}}
                    phase={phase}
                    setCheck={(field, value) =>
                      send({
                        type: "check",
                        id: draft.id,
                        key: item.key,
                        field,
                        value,
                      })
                    }
                  />
                ))}
                {phase === "home" && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => setPhase("bought")}
                  >
                    Visa inköpslistan
                  </button>
                )}
                <section className="meal-manual">
                  <h3>Andra varor</h3>
                  {draft.manual.map((row) => (
                    <div className="meal-actions" key={row.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(draft.checks[row.id]?.bought)}
                          onChange={(event) =>
                            send({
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
                      onChange={(event) => setManualName(event.target.value)}
                    />
                    <input
                      aria-label="Mängd"
                      placeholder="Mängd (valfritt)"
                      value={manualAmount}
                      onChange={(event) => setManualAmount(event.target.value)}
                    />
                    <input
                      aria-label="Kommentar till varan"
                      placeholder="Kommentar (valfritt)"
                      value={manualComment}
                      onChange={(event) => setManualComment(event.target.value)}
                    />
                    <button className="secondary">
                      {manualKey ? "Spara vara" : "Lägg till"}
                    </button>
                  </form>
                </section>
                <div className="meal-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => navigator.clipboard.writeText(exportText)}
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
                      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
                    }}
                  >
                    Exportera text
                  </button>
                </div>
                <label className="field">
                  <span>Kommentar till inköpet</span>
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
                <div className="meal-actions meal-finish">
                  <button
                    className="primary"
                    disabled={stale}
                    onClick={() =>
                      send(
                        { type: "finish", id: draft.id },
                        "Inköpet registrerades. Kvarstående varor ligger kvar på listan.",
                      )
                    }
                  >
                    Bekräfta genomfört inköp
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Vill du ta bort den öppna listan och dess avbockningar?",
                        )
                      )
                        send({ type: "discard", id: draft.id });
                    }}
                  >
                    Ta bort listan
                  </button>
                  {unchecked > 0 && (
                    <small>{unchecked} varor är ännu inte täckta.</small>
                  )}
                </div>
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
      {showLegacy && (
        <button className="meal-legacy" onClick={showLegacy}>
          Öppna tidigare veckoplan
        </button>
      )}
    </div>
  );
}
