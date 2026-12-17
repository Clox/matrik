import React, { useState } from "react";
import { checkRecipe, checkIngredient } from "../shared/recipe-quality.js";
import { defaultQuantityConfig } from "../shared/quantity-engine.js";
import { exceptionCodes, exceptionDraft } from "../shared/quality-exceptions.js";

function Issues({ issues, entries = [], onChange, kind, record, config }) {
  const [reasons, setReasons] = useState({});
  const keyOf = i => i.code + "|" + (i.ingredientId || "") + "|" + (i.detail || i.message || "");
  const remove = key => onChange(entries.filter(e => keyOf(e) !== key));
  return <>
    {issues.map((issue, index) => {
      const key = keyOf(issue);
      return <div className="quality-issue" key={key + "|" + index}>
        <p><strong>{issue.severity === "error" ? "Fel" : issue.severity === "exception" ? "Undantag" : "Varning"}</strong>
          {issue.ingredientId ? " · " + issue.ingredientId : ""} · {issue.message}
          {issue.reason ? " " + issue.reason + " (" + issue.reviewedAt + ")" : ""}
          {issue.staleException ? " Tidigare beslut behöver omprövas." : ""}</p>
        {issue.severity === "warning" && exceptionCodes.has(issue.code) && <div className="quality-actions">
          <label>Motivering till undantag
            <input value={reasons[key] || ""} onChange={e => setReasons(r => ({ ...r, [key]: e.target.value }))} />
          </label>
          <button type="button" className="secondary" disabled={(reasons[key] || "").trim().length < 10}
            onClick={() => onChange([...entries.filter(e => keyOf(e) !== key),
              exceptionDraft(issue, reasons[key], kind, record, config)])}>Godkänn undantag</button>
        </div>}
        {issue.severity === "exception" && <button type="button" className="secondary" onClick={() => remove(key)}>Ta bort undantag</button>}
      </div>;
    })}
    {entries.filter(e => !issues.some(i => keyOf(i) === keyOf(e))).map(e =>
      <p key={keyOf(e)}>Tidigare beslut · {e.code} · {e.reason}{" "}
        <button type="button" className="secondary" onClick={() => remove(keyOf(e))}>Ta bort</button></p>)}
  </>;
}

export default function QualityReview({ recipe, catalog, onChange, onSaveIngredient }) {
  const config = catalog.quantity?.config || defaultQuantityConfig;
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState("");
  const item = draft?.id === selected ? draft : catalog.ingredientOptions.find(i => i.id === selected);
  return <section className="paper quality-review" aria-label="Kvalitetskontroll">
    <h3>Kvalitetskontroll</h3>
    <Issues issues={checkRecipe(recipe, { config, allowNewIngredients: true })}
      entries={recipe.qualityExceptions || []} kind="recipe" record={recipe} config={config}
      onChange={entries => onChange(entries)} />
    <label>Ingrediensens kvalitetsundantag
      <select value={selected} onChange={e => { setSelected(e.target.value); setDraft(null); setMessage(""); }}>
        <option value="">Välj ingrediens</option>
        {[...new Set((recipe.ingredients || []).map(l => l.ingredientId).filter(Boolean))].map(id =>
          <option key={id} value={id}>{catalog.ingredientOptions.find(i => i.id === id)?.name || id}</option>)}
      </select>
    </label>
    {item && <>
      <Issues issues={checkIngredient(item, config)} entries={item.qualityExceptions || []}
        kind="ingredient" record={item} config={config}
        onChange={entries => setDraft({ ...item, qualityExceptions: entries })} />
      {draft && <button type="button" onClick={async () => {
        try {
          await onSaveIngredient(item.id, item.qualityExceptions || [],
            catalog.ingredientOptions.find(i => i.id === item.id)?.qualityExceptions || []);
          setDraft(null); setMessage("Ingrediensens beslut har sparats.");
        } catch (error) { setMessage(error.message); }
      }}>Spara ingrediensens beslut</button>}
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}
