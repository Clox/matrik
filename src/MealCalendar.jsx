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

function MealEntry({ entry, recipe, covered, send }) {
  const [comment, setComment] = useState(entry.comment);
  const [date, setDate] = useState(entry.date);
  const [servings, setServings] = useState(entry.servings);
  useEffect(() => setComment(entry.comment), [entry.comment]);
  useEffect(() => setDate(entry.date), [entry.date]);
  useEffect(() => setServings(entry.servings), [entry.servings]);
  const edit = (change) => send({ type: "edit", id: entry.id, change });
  return (
    <article className="weekly-meal meal-entry">
      <div className="weekly-meal-head">
        <div>
          <strong>{recipe?.name || "Recept saknas"}</strong>
          <span>
            {entry.recipeId} · {entry.servings} port. ·{" "}
            {covered ? "Färdighandlad" : "Inköp kvar"}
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
    </article>
  );
}

function ShoppingItem({ item, check, setCheck }) {
  const [quantity, setQuantity] = useState(check.quantity ?? "");
  useEffect(() => setQuantity(check.quantity ?? ""), [check.quantity]);
  const remaining = amountToBuy(item, check);
  const ready = itemReady(item, check);
  const packages = remaining > 0 ? packagesToBuy(item, remaining) : null;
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
      <div className="meal-checks">
        <label>
          <input
            type="checkbox"
            checked={Boolean(check.home)}
            onChange={(event) => setCheck("home", event.target.checked)}
          />{" "}
          Finns hemma
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(check.bought)}
            disabled={remaining === 0}
            onChange={(event) => setCheck("bought", event.target.checked)}
          />{" "}
          Köpt
        </label>
        {!item.checkOnly && (
          <details className="meal-quantity">
            <summary>
              {check.quantity == null
                ? "Ange mängd hemma"
                : `Hemma: ${quantityText(check.quantity, item.unit)}`}
            </summary>
            <form
              className="meal-actions"
              onSubmit={(event) => {
                event.preventDefault();
                const value = String(quantity).trim();
                const parsed = Number(value.replace(",", "."));
                if (
                  !value ||
                  (/^\d+(?:[,.]\d+)?$/.test(value) && Number.isFinite(parsed))
                ) {
                  setCheck("quantity", value ? parsed : null);
                } else {
                  const input = event.currentTarget.elements.quantity;
                  input.setCustomValidity("Ange en mängd, till exempel 2,5.");
                  input.reportValidity();
                }
              }}
            >
              <label className="field">
                <span>Mängd hemma {item.unit && `(${item.unit})`}</span>
                <input
                  name="quantity"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(event) => {
                    event.target.setCustomValidity("");
                    setQuantity(event.target.value);
                  }}
                />
              </label>
              <button className="secondary">Spara</button>
            </form>
          </details>
        )}
      </div>
      <p className={ready ? "meal-covered" : "meal-to-buy"}>
        {check.bought
          ? "Köpt"
          : remaining === 0
            ? "Tillräckligt hemma"
            : remaining === null
              ? "Kontrollera hemma eller köp"
              : `Att köpa: ${quantityText(remaining, item.unit)}${packages ? ` (${packages.count} × ${packages.size})` : ""}`}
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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const saving = useRef(false);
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
      return true;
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
    if (saved) setCode("");
  }

  function acceptScan(value) {
    const id = cardRecipeId(value);
    if (!active.some((recipe) => recipe.id === id)) return false;
    setScan(false);
    setCode(id);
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
                send={send}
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
            <h2>Inköpslista</h2>
            {!draft ? (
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
                <button className="primary">Skapa inköpslista</button>
              </form>
            ) : (
              <>
                <p>
                  <strong>{rangeLabel(draft.from, draft.to)}</strong> ·{" "}
                  {Object.keys(draft.meals).length} tillfällen
                </p>
                {stale ? (
                  <div className="notice">
                    <p>
                      Matplanen eller receptens behov har ändrats. En ny lista
                      ersätter avbockningarna.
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
                    Bocka av varor som finns hemma eller ange mängden du har.
                    Kryssa i <strong>Köpt</strong> när resten är handlat.
                  </p>
                )}
                {draft.items.map((item) => (
                  <ShoppingItem
                    key={`${draft.id}:${item.key}`}
                    item={item}
                    check={draft.checks[item.key] || {}}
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
                <div className="meal-actions meal-finish">
                  <button
                    className="primary"
                    disabled={stale || Boolean(unchecked)}
                    onClick={() =>
                      send(
                        { type: "finish", id: draft.id },
                        "Inköpet markerades som klart i kalendern.",
                      )
                    }
                  >
                    Markera inköpet som klart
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
                    <small>
                      {unchecked}{" "}
                      {unchecked === 1 ? "vara återstår" : "varor återstår"}
                    </small>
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
                      {rangeLabel(item.from, item.to)} · {item.count}{" "}
                      {item.count === 1 ? "tillfälle" : "tillfällen"} · klart{" "}
                      {shortDate.format(new Date(item.finishedAt))}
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
