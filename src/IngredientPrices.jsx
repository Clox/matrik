import React, { useMemo, useState } from "react";
import { Pencil } from "lucide-react";
import {
  ingredientCost,
  pricePerBase,
  unitMeasure,
} from "../shared/pricing.js";

const families = {
  mass: "g",
  volume: "ml",
  count: "st",
  slice: "skiva",
  clove: "klyfta",
  can: "burk",
  bag: "påse",
  kit: "kit",
};
const money = (value) =>
  new Intl.NumberFormat("sv-SE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
const comparison = (reference) => {
  const per = pricePerBase(reference);
  const family = unitMeasure(reference?.unit)?.family;
  if (per === null || !family) return "Ogiltigt pris";
  return `${money(per * (["mass", "volume"].includes(family) ? 1000 : 1))} kr/${family === "mass" ? "kg" : family === "volume" ? "l" : families[family]}`;
};
export default function IngredientPrices({
  ingredients,
  recipes,
  prices,
  priceMeasures = {},
  json,
  csrf,
  onSaved,
  onMeasureSaved,
  onOpenRecipe,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [measureDraft, setMeasureDraft] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const usage = useMemo(() => {
    const used = new Map();
    for (const recipe of recipes)
      for (const line of recipe.ingredients || [])
        for (const item of [line, ...(line.alternatives || [])]) {
          if (!item.ingredientId) continue;
          if (!used.has(item.ingredientId)) used.set(item.ingredientId, []);
          used
            .get(item.ingredientId)
            .push({ recipe, item, alternative: item !== line });
        }
    return used;
  }, [recipes]);
  const lacksConversion = (id) =>
    Boolean(prices[id]) &&
    (usage.get(id) || []).some(
      ({ item }) =>
        ingredientCost(prices[id], 1, item.unit, id, priceMeasures).status ===
        "conversion-needed",
    );
  const usesEstimate = (id) =>
    Boolean(priceMeasures[id]) &&
    (usage.get(id) || []).some(
      ({ item }) =>
        unitMeasure(item.unit)?.family !==
        unitMeasure(prices[id]?.unit)?.family,
    );
  const rows = ingredients.filter((ingredient) => {
    const id = ingredient.id;
    if (
      !`${id} ${ingredient.name}`
        .toLocaleLowerCase("sv")
        .includes(query.toLocaleLowerCase("sv"))
    )
      return false;
    if (filter === "missing" && (!usage.has(id) || prices[id])) return false;
    if (filter === "conversion" && !lacksConversion(id)) return false;
    if (filter === "unused" && usage.has(id)) return false;
    return true;
  });
  const usedIds = ingredients.filter((item) => usage.has(item.id));
  const priced = usedIds.filter((item) => prices[item.id]).length;
  const conversionGaps = usedIds.filter((item) =>
    lacksConversion(item.id),
  ).length;
  const selected = ingredients.find((item) => item.id === editing);
  function open(item) {
    setEditing(item.id);
    setDraft(
      prices[item.id] || {
        product: "",
        price: "",
        amount: "",
        unit: item.defaultUnit || "g",
        store: "Manuellt",
        date: new Date().toISOString().slice(0, 10),
        url: "",
        note: "",
        kind: "estimated",
      },
    );
    setMeasureDraft(priceMeasures[item.id] || { rates: {}, note: "" });
    setError("");
  }
  async function savePrice(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { reference } = await json(`/api/ingredients/${editing}/price`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify(draft),
      });
      onSaved(editing, reference);
      setDraft(reference);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }
  async function saveMeasure(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const rates = Object.fromEntries(
        Object.entries(measureDraft.rates || {}).filter(
          ([, value]) => value !== "" && value != null,
        ),
      );
      const { measure } = await json(
        `/api/ingredients/${editing}/price-measure`,
        {
          method: "PUT",
          headers: {
            "content-type": "application/json",
            "x-matrik-csrf": csrf,
          },
          body: JSON.stringify({ ...measureDraft, rates }),
        },
      );
      onMeasureSaved(editing, measure);
      setMeasureDraft(measure);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="ingredient-prices">
      <p>
        Referenspriset gäller använd ingrediensmängd. Ungefärliga omräkningar
        används bara för priset.
      </p>
      <div className="price-summary">
        <span>
          {priced} av {usedIds.length} använda med pris
        </span>
        <span>{conversionGaps} med omräkningslucka</span>
        <span>{ingredients.length - usedIds.length} oanvända</span>
      </div>
      <div className="price-filters">
        <input
          aria-label="Sök ingrediens"
          placeholder="Sök namn eller ID"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Filtrera ingredienser"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">Alla</option>
          <option value="missing">Saknar pris</option>
          <option value="conversion">Saknar omräkning</option>
          <option value="unused">Används inte</option>
        </select>
        <small>{rows.length} visas</small>
      </div>
      <div className="price-table-wrap">
        <table className="price-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Ingrediens</th>
              <th>Jämförpris</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Redigera</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const reference = prices[item.id],
                conversion = lacksConversion(item.id);
              return (
                <tr key={item.id}>
                  <td data-label="ID">#{item.id}</td>
                  <td data-label="Ingrediens">
                    <strong>{item.name}</strong>
                  </td>
                  <td data-label="Jämförpris">
                    {reference ? comparison(reference) : "—"}
                  </td>
                  <td data-label="Status">
                    <span
                      className={
                        reference && !conversion ? "price-ok" : "price-warning"
                      }
                    >
                      {!usage.has(item.id)
                        ? "Oanvänd"
                        : !reference
                          ? "Saknar pris"
                          : conversion
                            ? "Omräkning saknas"
                            : reference.kind === "estimated"
                              ? "Uppskattat pris"
                              : usesEstimate(item.id)
                                ? "Uppskattad omräkning"
                                : "Verifierat pris"}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="price-edit-button"
                      aria-label={`Redigera ${item.name}`}
                      onClick={() => open(item)}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selected && (
        <div className="price-editor-backdrop" onClick={() => setEditing(null)}>
          <section
            className="paper price-editor"
            role="dialog"
            aria-modal="true"
            aria-label={`Ingrediens ${selected.name}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="price-editor-heading">
              <h2>
                {selected.name} <small>#{selected.id}</small>
              </h2>
              <button
                type="button"
                className="secondary"
                onClick={() => setEditing(null)}
              >
                Stäng
              </button>
            </div>
            <section>
              <h3>Grunduppgifter</h3>
              <dl>
                <div>
                  <dt>ID</dt>
                  <dd>{selected.id}</dd>
                </div>
                <div>
                  <dt>Kanoniskt namn</dt>
                  <dd>{selected.name}</dd>
                </div>
                <div>
                  <dt>Standardenhet</dt>
                  <dd>{selected.defaultUnit || "—"}</dd>
                </div>
                <div>
                  <dt>Andra namn i recept</dt>
                  <dd>
                    {[
                      ...new Set(
                        (usage.get(selected.id) || [])
                          .map(({ item }) => item.name)
                          .filter((name) => name && name !== selected.name),
                      ),
                    ].join(", ") || "—"}
                  </dd>
                </div>
              </dl>
            </section>
            <form onSubmit={savePrice}>
              <h3>Referenspris</h3>
              <div className="price-editor-grid">
                {[
                  ["product", "Produkt"],
                  ["price", "Förpackningspris, kr"],
                  ["amount", "Förpackningsmängd"],
                  ["unit", "Enhet"],
                  ["store", "Butik"],
                  ["url", "Källadress"],
                  ["date", "Datum"],
                  ["note", "Kommentar"],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      required={["price", "amount", "unit"].includes(key)}
                      type={
                        ["price", "amount"].includes(key)
                          ? "number"
                          : key === "date"
                            ? "date"
                            : "text"
                      }
                      min={
                        key === "amount"
                          ? "0.000001"
                          : key === "price"
                            ? "0"
                            : undefined
                      }
                      step={
                        key === "price" || key === "amount" ? "any" : undefined
                      }
                      value={draft[key] ?? ""}
                      onChange={(event) =>
                        setDraft({ ...draft, [key]: event.target.value })
                      }
                    />
                  </label>
                ))}
                <label>
                  Underlag
                  <select
                    value={draft.kind || "verified"}
                    onChange={(event) =>
                      setDraft({ ...draft, kind: event.target.value })
                    }
                  >
                    <option value="verified">Verifierat produktpris</option>
                    <option value="estimated">
                      Uppskattat pris eller proxy
                    </option>
                  </select>
                </label>
              </div>
              <p>Jämförpris: {comparison(draft)}</p>
              {draft.url && (
                <a href={draft.url} target="_blank" rel="noreferrer">
                  Öppna produktkälla ↗
                </a>
              )}
              <p>
                <button className="primary" disabled={saving}>
                  Spara referenspris
                </button>
              </p>
            </form>
            <form onSubmit={saveMeasure}>
              <h3>Prisrelaterade omräkningar</h3>
              <p>
                Värdena anger samma mängd i en gemensam måttenhet. Exempel: g =
                1 och skiva = 20 betyder 20 g per skiva.
              </p>
              <div className="price-editor-grid">
                {Object.entries(families).map(([family, label]) => (
                  <label key={family}>
                    {label} / basenhet
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={measureDraft.rates?.[family] ?? ""}
                      onChange={(event) =>
                        setMeasureDraft({
                          ...measureDraft,
                          rates: {
                            ...measureDraft.rates,
                            [family]: event.target.value,
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label>
                Underlag eller kommentar
                <textarea
                  value={measureDraft.note || ""}
                  onChange={(event) =>
                    setMeasureDraft({
                      ...measureDraft,
                      note: event.target.value,
                    })
                  }
                />
              </label>
              <p>
                <button className="primary" disabled={saving}>
                  Spara omräkningar
                </button>
              </p>
            </form>
            <section>
              <h3>Används i recept</h3>
              {!usage.has(selected.id) ? (
                <p>Används inte i något recept.</p>
              ) : (
                <ul>
                  {[
                    ...new Map(
                      usage
                        .get(selected.id)
                        .map(({ recipe, alternative }) => [
                          recipe.id,
                          { recipe, alternative },
                        ]),
                    ).values(),
                  ].map(({ recipe, alternative }) => (
                    <li key={recipe.id}>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => onOpenRecipe?.(recipe.id)}
                      >
                        {recipe.id} · {recipe.name}
                      </button>
                      {alternative && <small> · även som alternativ</small>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {error && (
              <p role="alert" className="price-warning">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
