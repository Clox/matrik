import React, { useState } from "react";
import {
  ingredientCost,
  pricePerBase,
  unitMeasure,
} from "../shared/pricing.js";

const baseLabel = {
  mass: "g",
  volume: "ml",
  count: "st",
  slice: "skiva",
  clove: "klyfta",
  can: "burk",
  bag: "påse",
  kit: "kit",
};
export default function IngredientPrices({
  ingredients,
  recipes,
  prices,
  json,
  csrf,
  onSaved,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [error, setError] = useState("");
  const used = new Map();
  for (const recipe of recipes)
    for (const line of recipe.ingredients || []) {
      for (const item of [line, ...(line.alternatives || [])]) {
        if (!used.has(item.ingredientId)) used.set(item.ingredientId, []);
        used.get(item.ingredientId).push({ ...item, recipe });
      }
    }
  const needsConversion = (id) =>
    prices[id] &&
    (used.get(id) || []).some(
      ({ unit }) =>
        ingredientCost(prices[id], 1, unit, id).status === "conversion-needed",
    );
  const rows = ingredients.filter((ingredient) => {
    if (!used.has(ingredient.id)) return false;
    if (
      !`${ingredient.id} ${ingredient.name}`
        .toLowerCase()
        .includes(query.toLowerCase())
    )
      return false;
    if (filter === "missing" && prices[ingredient.id]) return false;
    if (filter === "conversion" && !needsConversion(ingredient.id))
      return false;
    return true;
  });
  async function save(event) {
    event.preventDefault();
    setError("");
    try {
      const { reference } = await json(`/api/ingredients/${editing}/price`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify(draft),
      });
      onSaved(editing, reference);
      setEditing(null);
    } catch (failure) {
      setError(failure.message);
    }
  }
  return (
    <section className="ingredient-prices">
      <p>
        Referenspriser används för alla recept med samma ingrediens-ID.
        Beräkningen avser använd mängd, inte inköpta förpackningar.
      </p>
      <div className="price-filters">
        <input
          aria-label="Sök ingrediens"
          placeholder="Sök ingrediens eller ID"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Visa prisstatus"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">Alla</option>
          <option value="missing">Saknar pris</option>
          <option value="conversion">Behöver omräkning</option>
        </select>
      </div>
      <p>
        {rows.length} ingredienser visas ·{" "}
        {
          ingredients.filter((item) => used.has(item.id) && prices[item.id])
            .length
        }{" "}
        med pris av {used.size} använda.
      </p>
      <div className="price-list">
        {rows.map((item) => {
          const reference = prices[item.id];
          const perBase = pricePerBase(reference);
          return (
            <div className="price-row" key={item.id}>
              <div>
                <strong>{item.name}</strong> <small>#{item.id}</small>
                {reference ? (
                  <>
                    <div>
                      {reference.product} · {reference.price} kr /{" "}
                      {reference.amount} {reference.unit}
                    </div>
                    <small>
                      {perBase === null
                        ? "Ogiltigt pris"
                        : `${(perBase * (unitMeasure(reference.unit)?.family === "mass" || unitMeasure(reference.unit)?.family === "volume" ? 1000 : 1)).toFixed(2)} kr/${unitMeasure(reference.unit)?.family === "mass" ? "kg" : unitMeasure(reference.unit)?.family === "volume" ? "l" : baseLabel[unitMeasure(reference.unit)?.family]}`}
                    </small>
                    <small>
                      {" "}
                      · {reference.store} · {reference.date}
                    </small>
                    {reference.url && (
                      <a href={reference.url} target="_blank" rel="noreferrer">
                        {" "}
                        Källa ↗
                      </a>
                    )}
                    {reference.note && (
                      <small className="price-note">{reference.note}</small>
                    )}
                    {needsConversion(item.id) && (
                      <div className="price-warning">
                        Enhetsomräkning behöver kompletteras
                      </div>
                    )}
                  </>
                ) : (
                  <span className="price-warning">Saknar pris</span>
                )}
              </div>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setEditing(item.id);
                  setDraft(
                    reference || {
                      product: "",
                      price: "",
                      amount: "",
                      unit: item.defaultUnit || "g",
                      store: "Manuellt",
                      date: new Date().toISOString().slice(0, 10),
                      url: "",
                      note: "",
                    },
                  );
                }}
              >
                Ändra
              </button>
            </div>
          );
        })}
      </div>
      {editing && (
        <form className="paper price-editor" onSubmit={save}>
          <h2>
            Pris för {ingredients.find((item) => item.id === editing)?.name}
          </h2>
          {[
            ["product", "Referensprodukt"],
            ["price", "Pris, kr"],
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
                min={["price", "amount"].includes(key) ? "0" : undefined}
                step="any"
                value={draft[key] ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, [key]: event.target.value })
                }
              />
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          <div className="meal-actions">
            <button className="primary">Spara pris</button>
            <button
              type="button"
              className="secondary"
              onClick={() => setEditing(null)}
            >
              Avbryt
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
