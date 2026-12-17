import { CulinaryAdmin, policyNames, profileNames } from "./CulinaryAdmin.jsx";
import React, { useEffect, useMemo, useState } from "react";
import {
  calculateQuantity,
  formatQuantity,
  purchaseQuantity,
  setQuantityConfig,
  defaultQuantityConfig,
  formatKitchenQuantity,
  profileFor,
} from "../shared/quantity-engine.js";
import { packagesToBuy } from "../shared/shopping-list.js";
import { measure } from "../shared/quantity-engine.js";
import { ingredientCost } from "../shared/pricing.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";

export default function QuantityAdmin({ catalog, csrf, json, onSaved }) {
  const [revision, setRevision] = useState(catalog.quantity?.revision || 0);
  const [draft, setDraft] = useState(() =>
    structuredClone(catalog.quantity?.config || defaultQuantityConfig),
  );
  const [profile, setProfile] = useState("half");
  const [ingredient, setIngredient] = useState(
    catalog.ingredientOptions[0]?.id || "",
  );
  const [query, setQuery] = useState("");
  const [recipeId, setRecipeId] = useState(catalog.recipes[0]?.id || "");
  const [lineId, setLineId] = useState("");
  const [fromAmount, setFromAmount] = useState("1");
  const [toAmount, setToAmount] = useState("");
  const [conversion, setConversion] = useState({
    ingredientId: "",
    from: "",
    to: "",
    factor: "",
    kind: "estimated",
    source: "",
    approved: false,
  });
  const [overrideRecipe, setOverrideRecipe] = useState("");
  const [overrideIngredient, setOverrideIngredient] = useState("");
  const [overrideProfile, setOverrideProfile] = useState("half");
  const [servings, setServings] = useState(3);
  const [home, setHome] = useState(0);
  const [packageSize, setPackageSize] = useState("");
  const [advanced, setAdvanced] = useState(() =>
    JSON.stringify({ instructions: draft.instructions, annotations: draft.annotations || {}, ingredientReviews: draft.ingredientReviews }, null, 2),
  );
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState(null);
  async function loadVersions() {
    try {
      setVersions(await json("/api/admin/quantity-config/versions"));
    } catch (error) {
      setMessage(error.message);
    }
  }
  function restoreDraft(config) {
    setDraft(structuredClone(config));
    setAdvanced(JSON.stringify({ instructions: config.instructions, annotations: config.annotations || {}, ingredientReviews: config.ingredientReviews }, null, 2));
    setMessage("Tidigare version inläst som utkast.");
  }

  const selectedRecipe = catalog.recipes.find((r) => r.id === recipeId);
  const selectedLine =
    selectedRecipe?.ingredients.find((l) => l.ingredientId === lineId) ||
    selectedRecipe?.ingredients[0];
  useEffect(() => setPreview(false), [draft]);
  const errors = validateQuantityConfig(draft);
  let result = null;
  try {
    if (selectedLine && !errors.length)
      result = calculateQuantity(
        selectedLine,
        Number(servings),
        selectedRecipe.servings,
        selectedRecipe,
        draft,
      );
  } catch {}
  const affected = useMemo(
    () =>
      catalog.recipes.filter((r) =>
        r.ingredients.some((l) => l.ingredientId === ingredient),
      ),
    [catalog.recipes, ingredient],
  );
  const changeProfile = (key, value) =>
    setDraft((d) => ({
      ...d,
      culinary: { ...d.culinary, legacyProfiles: [...new Set([...(d.culinary.legacyProfiles || []), profile])] },
      profiles: {
        ...d.profiles,
        [profile]: { ...d.profiles[profile], [key]: value },
      },
    }));
  const current = draft.profiles[profile];
  const estimated = result
    ? ingredientCost(
        catalog.prices?.[selectedLine.ingredientId],
        result.practical,
        selectedLine.unit,
        selectedLine.ingredientId,
        catalog.priceMeasures,
      )
    : null;
  const changedProfiles = Object.keys(draft.profiles).filter(
    (id) =>
      JSON.stringify(draft.profiles[id]) !==
      JSON.stringify(catalog.quantity?.config?.profiles[id]),
  );
  const changedRuleIngredients = useMemo(() => {
    const saved = catalog.quantity?.config || defaultQuantityConfig;
    const ids = new Set();
    for (const recipe of catalog.recipes) for (const line of recipe.ingredients) {
      const before = profileFor(line, recipe, saved), after = profileFor(line, recipe, draft);
      if (JSON.stringify(before) !== JSON.stringify(after)) ids.add(line.ingredientId);
    }
    return ids;
  }, [catalog, draft]);
  const changedIngredients = catalog.ingredientOptions.filter(
    (i) =>
      changedRuleIngredients.has(i.id) ||
      draft.ingredients[i.id] !== catalog.quantity?.config?.ingredients[i.id] ||
      JSON.stringify(draft.culinary?.ingredients[i.id]) !== JSON.stringify(catalog.quantity?.config?.culinary?.ingredients[i.id]) ||
      changedProfiles.includes(draft.ingredients[i.id]),
  );
  const impact = useMemo(() => {
    if (!preview) return [];
    const saved = catalog.quantity?.config || defaultQuantityConfig;
    return catalog.recipes.filter(r => r.ingredients.some(l => [1,3,6,12].some(n => {
      const a = calculateQuantity(l, n, r.servings, r, saved);
      const b = calculateQuantity(l, n, r.servings, r, draft);
      return a.practical !== b.practical || a.profile !== b.profile ||
        formatKitchenQuantity(a.practical, l.unit, profileFor(l, r, saved)) !==
        formatKitchenQuantity(b.practical, l.unit, profileFor(l, r, draft));
    }))).map(r => r.name);
  }, [preview, draft, catalog]);
  function addConversion() {
    const next = { ...conversion, factor: Number(toAmount) / Number(fromAmount) };
    const config = { ...draft, conversions: [...draft.conversions, next] };
    const problems = validateQuantityConfig(config);
    if (problems.length) return setMessage(problems.join(" "));
    setDraft(config);
    setFromAmount("1"); setToAmount("");
    setConversion({
      ingredientId: "",
      from: "",
      to: "",
      factor: "",
      kind: "estimated",
      source: "",
      approved: false,
    });
    setMessage("Omräkningen finns i utkastet.");
  }
  function applyAdvanced() {
    try {
      const data = JSON.parse(advanced);
      const next = data.instructions ? { ...draft, instructions: data.instructions, annotations: data.annotations || {},
        ingredientReviews: data.ingredientReviews || draft.ingredientReviews } : { ...draft, instructions: data };
      const problems = validateQuantityConfig(next);
      if (problems.length) throw new Error(problems.join(" "));
      setDraft(next);
      setMessage("Avancerade ändringar tillagda i förhandsgranskningen.");
    } catch (e) {
      setMessage(e.message);
    }
  }
  async function save() {
    if (errors.length || !preview) return;
    setBusy(true);
    try {
      const saved = await json("/api/admin/quantity-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({ revision, config: draft }),
      });
      setQuantityConfig(saved.config);
      setRevision(saved.revision);
      onSaved(saved);
      setPreview(false);
      setMessage("Ny version aktiverad.");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="quantity-admin">
      <section className="paper">
        <h2>Mängdprofiler</h2>
        <p>
          Version {revision}. Ändringar aktiveras först efter
          förhandsgranskning.
        </p>
        <label>
          Profil
          <select value={profile} onChange={(e) => setProfile(e.target.value)}>
            {Object.keys(draft.profiles).map((id) => (
              <option key={id} value={id}>{profileNames[id] || id}</option>
            ))}
          </select>
        </label>
        <button
          className="secondary"
          onClick={() => {
            const id = window.prompt("Namn på ny profil (a–z)");
            if (
              !id ||
              !/^[a-z][a-z0-9_-]{0,40}$/.test(id) ||
              draft.profiles[id]
            )
              return setMessage("Ogiltigt eller befintligt namn.");
            setDraft((d) => ({
              ...d,
              profiles: { ...d.profiles, [id]: structuredClone(current) },
            }));
            setProfile(id);
          }}
        >
          Kopiera till ny profil
        </button>
        <details><summary>Tekniska profilinställningar</summary>
        {current && (
          <div className="quantity-fields">
            {["step", "minimum", "tolerance", "purchaseStep"].map((k) => (
              <label key={k}>
                {
                  {
                    step: "Avrundningssteg",
                    minimum: "Minsta mängd",
                    tolerance: "Relativ tolerans (0–1)",
                    purchaseStep: "Inköpssteg",
                  }[k]
                }
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={current[k]}
                  onChange={(e) => changeProfile(k, Number(e.target.value))}
                />
              </label>
            ))}
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(current.alwaysRound)}
                onChange={(e) => changeProfile("alwaysRound", e.target.checked)}
              />
              Avrunda även utanför toleransen
            </label>
            <label>
              Riktning
              <select
                value={current.direction}
                onChange={(e) => changeProfile("direction", e.target.value)}
              >
                <option value="nearest">Närmaste</option>
                <option value="up">Upp</option>
                <option value="down">Ned</option>
              </select>
            </label>
            {["family", "baseUnit", "allowedUnits", "preferred"].map((k) => (
              <label key={k}>
                {
                  {
                    family: "Familj",
                    baseUnit: "Grundenhet",
                    allowedUnits: "Tillåtna enheter",
                    preferred: "Föredragna enheter",
                  }[k]
                }
                <input
                  value={
                    Array.isArray(current[k])
                      ? current[k].join(", ")
                      : current[k]
                  }
                  onChange={(e) =>
                    changeProfile(
                      k,
                      Array.isArray(current[k])
                        ? e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean)
                        : e.target.value,
                    )
                  }
                />
              </label>
            ))}
          </div>
        )}
        {draft.roundingBands?.[profile] && <fieldset>
          <legend>Avrundningsintervall i profilens basenhet</legend>
          {draft.roundingBands[profile].map((band, index) => <div className="quantity-fields" key={index}>
            {["below", "step", "deviation"].filter(k => k !== "below" || band.below != null).map(k =>
              <label key={k}>{{ below: "Under", step: "Steg", deviation: "Högsta relativa avvikelse" }[k]}
                <input type="number" min="0" step="any" value={band[k]} onChange={e => setDraft(d => ({
                  ...d, roundingBands: { ...d.roundingBands, [profile]: d.roundingBands[profile].map((b, n) =>
                    n === index ? { ...b, [k]: Number(e.target.value) } : b) }
                }))} />
              </label>)}
          </div>)}
        </fieldset>}
        </details>
        <label>
          Sök ingrediens
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label>
          Ingrediens
          <select
            value={ingredient}
            onChange={(e) => setIngredient(e.target.value)}
          >
            {catalog.ingredientOptions
              .filter(
                (i) =>
                  (i.name + " " + i.id)
                    .toLowerCase()
                    .includes(query.toLowerCase()) || i.id === ingredient,
              )
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Tilldelad profil
          <select
            value={draft.ingredients[ingredient] || ""}
            onChange={(e) => {
              const value = e.target.value;
              setDraft((d) => {
                const ingredients = { ...d.ingredients };
                if (value) ingredients[ingredient] = value;
                else delete ingredients[ingredient];
                return { ...d, ingredients };
              });
            }}
          >
            <option value="">Automatisk efter enhet</option>
            {Object.keys(draft.profiles).map((id) => (
              <option key={id} value={id}>{profileNames[id] || id}</option>
            ))}
          </select>
        </label>
        <p>Berörda recept {affected.map((r) => r.id).join(", ") || "Inga"}</p>
      </section>
      <CulinaryAdmin {...{ draft, setDraft, catalog, ingredient }} />
      <section className="paper">
        <h2>Simulering</h2>
        <label>
          Recept
          <select
            value={recipeId}
            onChange={(e) => {
              setRecipeId(e.target.value);
              setLineId("");
            }}
          >
            {catalog.recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} · {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ingrediensrad
          <select
            value={selectedLine?.ingredientId || ""}
            onChange={(e) => setLineId(e.target.value)}
          >
            {selectedRecipe?.ingredients.map((l) => (
              <option key={l.ingredientId} value={l.ingredientId}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <div className="quantity-fields">
          <label>
            Portioner
            <input
              type="number"
              min="1"
              max="100"
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </label>
          <label>
            Finns hemma
            <input
              type="number"
              min="0"
              step="any"
              value={home}
              onChange={(e) => setHome(e.target.value)}
            />
          </label>
        </div>
        <label>Förpackningsstorlek, om känd
          <input value={packageSize} placeholder="500 g" onChange={e => setPackageSize(e.target.value)} />
        </label>
        {result && (
          <dl>
            <dt>Ingrediens</dt><dd>{selectedLine.name}</dd>
            <dt>Vald profil</dt><dd>{profileNames[result.profile] || result.profile}</dd>
            <dt>Köksregel</dt><dd>{profileFor(selectedLine, selectedRecipe, draft).culinary?.policy || "Profilens egen regel"}</dd>
            <dt>Precision</dt><dd>{{permissive:"Tillåtande",normal:"Normal",high:"Hög"}[result.precisionLevel] || "Exakt"}</dd>
            <dt>Användning</dt><dd>{{normal:"Matlagning",frying:"Stekning",baking:"Bakning",dessert:"Dessert"}[result.usage] || "Fast"}</dd>
            <dt>Avrundningsregel</dt><dd>{result.decision?.step ? formatQuantity(result.decision.step) : "Exakt"}</dd>
            <dt>Tillämpad regel</dt><dd>{{fixed:"Fast mängd", original:"Grundrecept", exact:"Exakt", rounded:"Avrundning"}[result.rule]}</dd>
            <dt>Ursprunglig enhet</dt><dd>{selectedLine.unit}</dd>
            <dt>Ursprunglig mängd</dt><dd>{formatQuantity(result.base, "sv", 12)} {selectedLine.unit}</dd>
            <dt>Exakt skalad mängd</dt><dd>{formatQuantity(result.exact, "sv", 12)} {selectedLine.unit}</dd>
            <dt>Referensförpackning eller mått</dt><dd>{(() => {
              const reference = profileFor(selectedLine, selectedRecipe, draft).culinary?.reference;
              const source = selectedLine.quantityReference?.source || reference?.source ||
                draft.culinary?.packages.find(p => p.id === reference?.packageId)?.source;
              return <>{reference ? `${reference.baseAmount} g per ${reference.unit}` : "Ingen"}{" "}
                {source && /^https:\/\//.test(source) && <a href={source} target="_blank" rel="noreferrer">Källa</a>}</>;
            })()}</dd>
            {[
              ["Praktisk mängd", result.practical],
              ["Inventeringsbehov", result.practical],
              ["Registrerad tillgång", Math.max(0, Number(home) || 0)],
              ["Återstående behov", Math.max(0, result.practical - Number(home))],
              ["Inköpsmängd", purchaseQuantity(Math.max(0, result.practical - Number(home)), selectedLine.unit, draft.profiles[result.profile])],
            ].map(([label, n]) => <React.Fragment key={label}>
              <dt>{label}</dt><dd>{formatKitchenQuantity(n, selectedLine.unit, profileFor(selectedLine, selectedRecipe, draft))}</dd>
            </React.Fragment>)}
            <dt>Presenterad mängd</dt><dd>{formatKitchenQuantity(result.practical, selectedLine.unit, profileFor(selectedLine, selectedRecipe, draft))}</dd>
            {(() => {
              const remaining = Math.max(0, result.practical - Math.max(0, Number(home) || 0));
              const buy = purchaseQuantity(remaining, selectedLine.unit, draft.profiles[result.profile]);
              const packs = packagesToBuy({ unit: selectedLine.unit, family: measure(selectedLine.unit).family,
                sources: [{ packageSize }] }, buy);
              return packs && <><dt>Förpackningar</dt><dd>{packs.count} × {packs.size}</dd></>;
            })()}
            {estimated?.status === "priced" && (
              <>
                <dt>Uppskattad tillagningskostnad</dt>
                <dd>{formatQuantity(estimated.amount, "sv", 2)} kr</dd>
              </>
            )}
          </dl>
        )}
      </section>
      <section className="paper">
        <h2>Receptundantag</h2>
        <label>
          Recept
          <select
            value={overrideRecipe}
            onChange={(e) => {
              setOverrideRecipe(e.target.value);
              setOverrideIngredient("");
            }}
          >
            <option value="">Välj recept</option>
            {catalog.recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} · {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ingrediens
          <select
            value={overrideIngredient}
            onChange={(e) => setOverrideIngredient(e.target.value)}
          >
            <option value="">Välj ingrediens</option>
            {catalog.recipes
              .find((r) => r.id === overrideRecipe)
              ?.ingredients.map((l) => (
                <option key={l.ingredientId} value={l.ingredientId}>
                  {l.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Profil
          <select
            value={overrideProfile}
            onChange={(e) => setOverrideProfile(e.target.value)}
          >
            {Object.keys(draft.profiles).map((id) => (
              <option key={id} value={id}>{profileNames[id] || id}</option>
            ))}
          </select>
        </label>
        <button
          disabled={!overrideRecipe || !overrideIngredient}
          onClick={() =>
            setDraft((d) => ({
              ...d,
              overrides: {
                ...d.overrides,
                [overrideRecipe + ":" + overrideIngredient]: overrideProfile,
              },
            }))
          }
        >
          Lägg till undantag
        </button>
        {Object.entries(draft.overrides).map(([key, value]) => (
          <p key={key}>
            {key} · {value}{" "}
            <button
              className="secondary"
              onClick={() =>
                setDraft((d) => {
                  const overrides = { ...d.overrides };
                  delete overrides[key];
                  return { ...d, overrides };
                })
              }
            >
              Ta bort
            </button>
          </p>
        ))}
      </section>
      <section className="paper">
        <h2>Godkända omräkningar</h2>
        <label>Ingrediens
          <select value={conversion.ingredientId} onChange={e => setConversion(c => ({ ...c, ingredientId: e.target.value }))}>
            <option value="">Välj ingrediens</option>
            {catalog.ingredientOptions.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <div className="quantity-fields">
          <label>Från mängd<input type="number" min="0" step="any" value={fromAmount} onChange={e => setFromAmount(e.target.value)} /></label>
          <label>Från enhet<select value={conversion.from} onChange={e => setConversion(c => ({...c,from:e.target.value}))}>
            <option value="">Välj enhet</option>{["g","kg","ml","cl","dl","l","msk","tsk","krm","st","klyftor"].map(u => <option key={u}>{u}</option>)}
          </select></label>
          <label>Motsvarar<input type="number" min="0" step="any" value={toAmount} onChange={e => setToAmount(e.target.value)} /></label>
          <label>Till enhet<select value={conversion.to} onChange={e => setConversion(c => ({...c,to:e.target.value}))}>
            <option value="">Välj enhet</option>{["g","kg","ml","cl","dl","l","msk","tsk","krm","st","klyftor"].map(u => <option key={u}>{u}</option>)}
          </select></label>
        </div>
        <label>Källa<input value={conversion.source} onChange={e => setConversion(c => ({...c,source:e.target.value}))} /></label>
        <p>Förhandsvisning {fromAmount || "?"} {conversion.from} = {toAmount || "?"} {conversion.to}</p>
        <label>
          Typ
          <select
            value={conversion.kind}
            onChange={(e) =>
              setConversion((c) => ({ ...c, kind: e.target.value }))
            }
          >
            <option value="estimated">Uppskattad</option>
            <option value="exact">Exakt</option>
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={conversion.approved}
            onChange={(e) =>
              setConversion((c) => ({ ...c, approved: e.target.checked }))
            }
          />
          Godkänd för beräkning
        </label>
        <button onClick={addConversion}>Lägg till omräkning</button>
        {draft.conversions.map((c, i) => (
          <p key={i}>
            {catalog.ingredientOptions.find(i => i.id === c.ingredientId)?.name || "Ingrediens"} · 1 {c.from} = {formatQuantity(c.factor, "sv", 4)} {c.to} · {c.source}{" "}
            <button
              className="secondary"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  conversions: d.conversions.filter((_, j) => i !== j),
                }))
              }
            >
              Ta bort
            </button>
          </p>
        ))}
      </section>
      <section className="paper">
        <details>
          <summary>Instruktionsreferenser</summary>
          <textarea
            rows="12"
            value={advanced}
            onChange={(e) => setAdvanced(e.target.value)}
            aria-label="Avancerad konfiguration"
          />
          <button className="secondary" onClick={applyAdvanced}>
            Tillämpa på utkast
          </button>
        </details>
        <p>{errors.join(" ")}</p>
        <button disabled={!!errors.length} onClick={() => setPreview(true)}>
          Förhandsgranska
        </button>
        {preview && (
          <>
            <p>
              Ändrade profiler {changedProfiles.map(id => profileNames[id] || id).join(", ") || "inga"}.
              Ändrade ingredienser {changedIngredients.length}.
            </p>
            {!!changedIngredients.length && <details><summary>Visa ingredienser</summary>
              <p>{changedIngredients.map(i => i.name).join(", ")}</p></details>}
            <p>
              Berörda recept{" "}
              {impact.join(", ") || "inga ändrade mängder vid 1, 3, 6 eller 12 portioner"}
              .
            </p>
            <button disabled={busy} onClick={save}>
              Aktivera ny version
            </button>
          </>
        )}
        <button className="secondary" onClick={loadVersions}>
          Visa tidigare versioner
        </button>
        {versions?.map((v) => (
          <p key={v.revision}>
            Version {v.revision} ·{" "}
            {new Date(v.createdAt).toLocaleDateString("sv-SE")}{" "}
            <button
              className="secondary"
              onClick={() => restoreDraft(v.config)}
            >
              Granska som utkast
            </button>
          </p>
        ))}
        {versions && (
          <button
            className="secondary"
            onClick={() => restoreDraft(defaultQuantityConfig)}
          >
            Granska ursprungliga profiler
          </button>
        )}
        <p role="status">{message}</p>
      </section>
    </div>
  );
}
