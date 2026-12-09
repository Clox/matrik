import IngredientIcon from "./IngredientIcon.jsx";
import { t } from "./language.jsx";
import { displayLanguage, ingredientName } from "./catalog-language.js";
import { ingredientMatchesSearch } from "./catalog-search.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import MatrikDialog from "./MatrikDialog.jsx";
import { dialogCopy } from "./dialog-copy.js";
import {
  ingredientCost,
  pricePerBase,
  unitMeasure,
} from "../shared/pricing.js";
import {
  measureRelations,
  measureUnits,
  ratesFromRelations,
} from "../shared/price-measure-editor.js";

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
  new Intl.NumberFormat(displayLanguage() === "es" ? "es" : "sv-SE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
const comparison = (reference) => {
  const per = pricePerBase(reference);
  const family = unitMeasure(reference?.unit)?.family;
  if (per === null || !family) return t("Ogiltigt pris");
  return `${money(per * (["mass", "volume"].includes(family) ? 1000 : 1))} kr/${family === "mass" ? "kg" : family === "volume" ? "l" : t(families[family])}`;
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
  const [measureRows, setMeasureRows] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const initialDraft = useRef(null);
  const closingEditor = useRef(false);
  const dirty = () => initialDraft.current && JSON.stringify({ draft, measureDraft, measureRows }) !== JSON.stringify(initialDraft.current);
  const forceCloseEditor = () => {
    if (window.history.state?.matrikPriceEditor) { closingEditor.current = true; window.history.back(); }
    else setEditing(null);
  };
  const closeEditor = () => {
    if (dirty()) setConfirmClose(true);
    else forceCloseEditor();
  };
  useEffect(() => {
    if (!editing) return;
    const keydown = (event) => { if (event.key === "Escape" && !confirmClose) closeEditor(); };
    const back = () => {
      if (closingEditor.current) { closingEditor.current = false; setEditing(null); return; }
      if (window.history.state?.matrikPriceEditor) return;
      if (dirty()) {
        window.history.pushState({ matrikPriceEditor: true }, "", window.location.href);
        setConfirmClose(true);
      } else setEditing(null);
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("popstate", back);
    return () => { window.removeEventListener("keydown", keydown); window.removeEventListener("popstate", back); };
  }, [editing, draft, measureDraft, measureRows, confirmClose]);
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
    if (!ingredientMatchesSearch(ingredient, query))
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
    const price = prices[item.id] || {
      product: "", price: "", amount: "", unit: item.defaultUnit || "g",
      store: "Manuellt", date: new Date().toISOString().slice(0, 10),
      url: "", note: "", kind: "estimated",
    };
    const measure = priceMeasures[item.id] || { rates: {}, note: "" };
    const rows = measureRelations(priceMeasures[item.id]?.rates).map((row) => ({
      ...row, value: String(row.value).replace(".", ","),
    }));
    initialDraft.current = { draft: price, measureDraft: measure, measureRows: rows };
    window.history.pushState({ matrikPriceEditor: true }, "", window.location.href);
    setEditing(item.id);
    setDraft(price);
    setMeasureDraft(measure);
    setMeasureRows(rows);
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
      initialDraft.current = { ...initialDraft.current, draft: reference };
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
      const rates = ratesFromRelations(measureRows);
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
      setMeasureRows(
        measureRelations(measure.rates).map((row) => ({
          ...row,
          value: String(row.value).replace(".", ","),
        })),
      );
      initialDraft.current = { ...initialDraft.current, measureDraft: measure,
        measureRows: measureRelations(measure.rates).map((row) => ({ ...row, value: String(row.value).replace(".", ",") })) };
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="ingredient-prices">
      <p>{t("Referenspriset gäller använd ingrediensmängd. Ungefärliga omräkningar används bara för priset.")}</p>
      <div className="price-summary">
        <span>
          {displayLanguage() === "es" ? `${priced} de ${usedIds.length} utilizados con precio` : `${priced} av ${usedIds.length} använda med pris`}</span>
        <span>{displayLanguage() === "es" ? `${conversionGaps} sin conversión` : `${conversionGaps} med omräkningslucka`}</span>
        <span>{ingredients.length - usedIds.length} {t("oanvända")}</span>
      </div>
      <div className="price-filters">
        <input
          aria-label={t("Sök ingrediens")}
          placeholder={t("Sök namn eller ID")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label={t("Filtrera ingredienser")}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">{t("Alla")}</option>
          <option value="missing">{t("Saknar pris")}</option>
          <option value="conversion">{t("Saknar omräkning")}</option>
          <option value="unused">{t("Används inte")}</option>
        </select>
        <small>{displayLanguage() === "es" ? `${rows.length} ${rows.length === 1 ? "resultado" : "resultados"}` : `${rows.length} visas`}</small>
      </div>
      <div className="price-table-wrap">
        <table className="price-table">
          <thead>
            <tr>
              <th>{t("ID")}</th>
              <th>{t("Ingrediens")}</th>
              <th>{t("Jämförpris")}</th>
              <th>{t("Status")}</th>
              <th>
                <span className="sr-only">{t("Redigera")}</span>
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
                  <td data-label={t("Ingrediens")}>
                    <strong><IngredientIcon ingredientId={item.id} />{ingredientName({ ...item, ingredientId: item.id })}</strong>
                  </td>
                  <td data-label={t("Jämförpris")}>
                    {reference ? comparison(reference) : "—"}
                  </td>
                  <td data-label={t("Status")}>
                    <span
                      className={
                        !reference ||
                        conversion ||
                        reference.kind === "estimated" ||
                        usesEstimate(item.id)
                          ? "price-warning"
                          : "price-ok"
                      }
                    >
                      {!usage.has(item.id)
                        ? t("Oanvänd")
                        : !reference
                          ? t("Saknar pris")
                          : conversion
                            ? t("Omräkning saknas")
                            : reference.kind === "estimated"
                              ? t("Uppskattat pris")
                              : usesEstimate(item.id)
                                ? t("Uppskattad omräkning")
                                : t("Verifierat pris")}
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
        <div className="price-editor-backdrop" onClick={closeEditor}>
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
                onClick={closeEditor}
              >{t("Stäng")}</button>
            </div>
            <section>
              <h3>{t("Grunduppgifter")}</h3>
              <dl>
                <div>
                  <dt>{t("ID")}</dt>
                  <dd>{selected.id}</dd>
                </div>
                <div>
                  <dt>{t("Kanoniskt namn")}</dt>
                  <dd>{selected.name}</dd>
                </div>
                <div>
                  <dt>{t("Standardenhet")}</dt>
                  <dd>{selected.defaultUnit || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Andra namn i recept")}</dt>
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
              <h3>{t("Referenspris")}</h3>
              <div className="price-editor-grid">
                {[
                  ["product", "Produkt"],
                  ["price", "Förpackningspris, kr"],
                  ["amount", "Förpackningsmängd"],
                  ["unit", "Enhet"],
                  ["store", "Butik"],
                  ["url", "Källadress"],
                  ["date", "Datum (ÅÅÅÅ-MM-DD)"],
                  ["note", "Kommentar"],
                ].map(([key, label]) => (
                  <label key={key} className="field">
                    {t(label)}
                    <input
                      required={["price", "amount", "unit"].includes(key)}
                      type={
                        ["price", "amount"].includes(key) ? "number" : "text"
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
                      pattern={
                        key === "date"
                          ? "[0-9]{4}-[0-9]{2}-[0-9]{2}"
                          : undefined
                      }
                      value={draft[key] ?? ""}
                      onChange={(event) =>
                        setDraft({ ...draft, [key]: event.target.value })
                      }
                    />
                  </label>
                ))}
                <label className="field">{t("Underlag")}<select
                    value={draft.kind || "verified"}
                    onChange={(event) =>
                      setDraft({ ...draft, kind: event.target.value })
                    }
                  >
                    <option value="verified">{t("Verifierat produktpris")}</option>
                    <option value="estimated">{t("Uppskattat pris eller proxy")}</option>
                  </select>
                </label>
              </div>
              <p>{t("Jämförpris:")} {comparison(draft)}</p>
              {draft.url && (
                <a href={draft.url} target="_blank" rel="noreferrer">{t("Öppna produktkälla ↗")}</a>
              )}
              <p>
                <button className="primary" disabled={saving}>{t("Spara referenspris")}</button>
              </p>
            </form>
            <form onSubmit={saveMeasure}>
              <h3>{t("Prisrelaterade omräkningar")}</h3>
              <p>{t("Ungefärliga mått används bara för receptets pris. De ändrar inte inventering eller inköpsmängder.")}</p>
              <div className="price-measure-list">
                {measureRows.map((row, index) => (
                  <div className="price-measure-row" key={index}>
                    <span>1</span>
                    <select
                      aria-label={`Från enhet ${index + 1}`}
                      value={row.sourceUnit}
                      onChange={(event) =>
                        setMeasureRows(
                          measureRows.map((current, position) =>
                            position === index
                              ? { ...current, sourceUnit: event.target.value }
                              : current,
                          ),
                        )
                      }
                    >
                      {measureUnits.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                    <span>≈</span>
                    <input
                      aria-label={`Motsvarar mängd ${index + 1}`}
                      type="text"
                      inputMode="decimal"
                      value={row.value}
                      onChange={(event) =>
                        setMeasureRows(
                          measureRows.map((current, position) =>
                            position === index
                              ? { ...current, value: event.target.value }
                              : current,
                          ),
                        )
                      }
                    />
                    <select
                      aria-label={`Till enhet ${index + 1}`}
                      value={row.targetUnit}
                      onChange={(event) =>
                        setMeasureRows(
                          measureRows.map((current, position) =>
                            position === index
                              ? { ...current, targetUnit: event.target.value }
                              : current,
                          ),
                        )
                      }
                    >
                      {measureUnits.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                    <button
                      className="secondary"
                      type="button"
                      aria-label={`Ta bort omräkning ${index + 1}`}
                      onClick={() =>
                        setMeasureRows(
                          measureRows.filter(
                            (_, position) => position !== index,
                          ),
                        )
                      }
                    >{t("Ta bort")}</button>
                  </div>
                ))}
                {!measureRows.length && <p>{t("Ingen prisomräkning registrerad.")}</p>}
              </div>
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  const targetUnit =
                    measureRows[0]?.targetUnit ||
                    (unitMeasure(draft.unit)?.family === "volume" ? "ml" : "g");
                  const usedFamilies = new Set(
                    measureRows.map(
                      (row) => unitMeasure(row.sourceUnit)?.family,
                    ),
                  );
                  const sourceUnit =
                    measureUnits.find(
                      (unit) =>
                        unitMeasure(unit)?.family !==
                          unitMeasure(targetUnit)?.family &&
                        !usedFamilies.has(unitMeasure(unit)?.family),
                    ) || "st";
                  setMeasureRows([
                    ...measureRows,
                    { sourceUnit, targetUnit, value: "" },
                  ]);
                }}
              >{t("Lägg till omräkning")}</button>
              <label className="field">{t("Underlag eller kommentar")}<textarea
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
                <button className="primary" disabled={saving}>{t("Spara omräkningar")}</button>
              </p>
            </form>
            <details className="price-usage">
              <summary>{t("Används i recept (")}{
                  new Set(
                    (usage.get(selected.id) || []).map(
                      ({ recipe }) => recipe.id,
                    ),
                  ).size
                }
                )
              </summary>
              {!usage.has(selected.id) ? (
                <p>{t("Används inte i något recept.")}</p>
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
                      {alternative && <small> {t("· även som alternativ")}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </details>
            {error && (
              <p role="alert" className="price-warning">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
      {confirmClose && <MatrikDialog title={dialogCopy.price.unsavedTitle} confirmLabel={dialogCopy.price.unsavedConfirm} destructive
        onCancel={() => setConfirmClose(false)} onConfirm={() => { setConfirmClose(false); forceCloseEditor(); }}>
        <p>{dialogCopy.price.unsavedBody}</p>
      </MatrikDialog>}
    </section>
  );
}
