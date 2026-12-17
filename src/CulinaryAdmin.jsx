import React, { useState } from "react";
import { quantityRoles, roleLabels } from "../shared/practical-quantity.js";

export const policyNames = {
  weightLoose: "Vikt, tillåtande", weightNormal: "Vikt, normal", weightPrecise: "Vikt, hög precision",
  dry: "Torra volymvaror", dryPrecise: "Torra varor vid känslig bakning", liquid: "Vätska",
  fryingFat: "Stekfett", fatPrecise: "Fett i smet och deg", spice: "Kryddor",
  spicePrecise: "Känsliga kryddor och jäsmedel", egg: "Ägg, helst hela",
  eggPrecise: "Ägg i känsliga recept", package: "Referensförpackning", riceVolume: "Ris med känt volymmått",
  leaf: "Blad, hela eller delade",
};
export const profileNames = { exact: "Exakt", half: "Delbar i halvor", quarter: "Delbar i fjärdedelar",
  whole: "Hela stycken", egg: "Ägg", weight: "Vikt", liquid: "Volym", oil: "Olja",
  spice: "Kryddor", precision: "Exakt vid känslig tillagning", clove: "Vitlöksklyftor",
  slice: "Delbara skivor", slice_whole: "Hela skivor" };
export function CulinaryAdmin({ draft, setDraft, catalog, ingredient }) {
  const rules = draft.culinary;
  const [policy, setPolicy] = useState("dry");
  const [recipe, setRecipe] = useState(catalog.recipes[0]?.id || "");
  const [line, setLine] = useState("");
  const [role, setRole] = useState("main");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState("dryPrecise");
  const [newPackage, setNewPackage] = useState({ ingredientId: "", market: rules.market, productId: "", netG: "", drainedG: "", source: "" });
  const update = fn => setDraft(d => ({ ...d, culinary: fn(d.culinary) }));
  const item = rules.ingredients[ingredient];
  const setItem = patch => update(c => ({ ...c, ingredients: { ...c.ingredients, [ingredient]: { ...c.ingredients[ingredient], ...patch } } }));
  const setBand = (index, key, value, stepIndex = null) => update(c => ({ ...c, policies: { ...c.policies,
    [policy]: c.policies[policy].map((b, n) => n !== index ? b : stepIndex == null ? { ...b, [key]: value } :
      { ...b, steps: b.steps.map((v, i) => i === stepIndex ? value : v) }) } }));
  const name = id => catalog.ingredientOptions.find(i => i.id === id)?.name || "Ingrediens";
  const policies = Object.keys(rules.policies);
  return <>
    <section className="paper">
      <h2>Vanliga köksroller</h2>
      <p>Rollerna styr rangordningen. Absolut gräns anges i gram, milliliter eller antal. Båda gränserna gäller.</p>
      {quantityRoles.map(r => <details key={r}>
        <summary>{roleLabels[r]}</summary>
        <div className="quantity-fields">
          <label>Relativ gräns<input type="number" min="0" max="1" step="any"
            value={draft.practicalModel.roles[r].relative}
            onChange={e => setDraft(d => ({ ...d, practicalModel: { ...d.practicalModel, roles: { ...d.practicalModel.roles,
              [r]: { ...d.practicalModel.roles[r], relative: Number(e.target.value) } } } }))} /></label>
          {["mass","volume","count"].map((f,i) => <label key={f}>{["Gram","Milliliter","Antal"][i]}
            <input type="number" min="0" step="any" value={draft.practicalModel.roles[r].absolute[f]}
              onChange={e => setDraft(d => ({ ...d, practicalModel: { ...d.practicalModel, roles: { ...d.practicalModel.roles,
                [r]: { ...d.practicalModel.roles[r], absolute: { ...d.practicalModel.roles[r].absolute, [f]: Number(e.target.value) } } } } }))} />
          </label>)}
        </div>
      </details>)}
      <h3>Roll för en viss användning</h3>
      <label>Recept<select value={recipe} onChange={e => { setRecipe(e.target.value); setLine(""); }}>
        {catalog.recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      <label>Ingrediens<select value={line} onChange={e => setLine(e.target.value)}>
        <option value="">Välj ingrediens</option>
        {(catalog.recipes.find(r => r.id === recipe)?.ingredients || []).map(l => <option key={l.ingredientId} value={l.ingredientId}>{l.name}</option>)}
      </select></label>
      <label>Roll<select value={role} onChange={e => setRole(e.target.value)}>
        {quantityRoles.map(r => <option key={r} value={r}>{roleLabels[r]}</option>)}
      </select></label>
      <label>Motivering<input value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button disabled={!line || !reason.trim()} onClick={() => {
        setDraft(d => ({ ...d, practicalModel: { ...d.practicalModel,
          roleOverrides: { ...d.practicalModel.roleOverrides, [recipe+":"+line]: { role, reason: reason.trim() } } } }));
        setReason("");
      }}>Spara roll i utkast</button>
      {Object.entries(draft.practicalModel.roleOverrides).map(([key, value]) => <p key={key}>
        {key} · {roleLabels[value.role]} · {value.reason}{" "}
        <button className="secondary" onClick={() => setDraft(d => {
          const overrides = { ...d.practicalModel.roleOverrides }; delete overrides[key];
          return { ...d, practicalModel: { ...d.practicalModel, roleOverrides: overrides } };
        })}>Ta bort</button>
      </p>)}
    </section>
    <section className="paper">
      <h2>Naturliga mått och precision</h2>
      <p>Välj ingrediens i avsnittet ovan. Receptmått och handelsförpackningar hanteras separat.</p>
      {item && <>
        <p><strong>{name(ingredient)}</strong></p>
        <label>Naturligt receptmått
          <select value={item.naturalUnit || ""} onChange={e => setItem({ naturalUnit: e.target.value })}>
            {["", "g", "kg", "dl", "msk", "tsk", "krm", "st", "klyftor", "skivor", "paket", "burk", "påse"].map(u => <option key={u} value={u}>{u || "Automatiskt"}</option>)}
          </select>
        </label>
        <label>Avrundning vid matlagning
          <select value={item.policy || ""} onChange={e => setItem({ policy: e.target.value || null })}>
            <option value="">Enligt receptenhet</option>
            {policies.map(p => <option key={p} value={p}>{policyNames[p] || p}</option>)}
          </select>
        </label>
        <label>Vikt i förpackning
          <select value={item.basis || "net"} onChange={e => setItem({ basis: e.target.value })}>
            <option value="net">Nettovikt</option><option value="drained">Avrunnen vikt</option>
          </select>
        </label>
      </>}
      <label>Regel att redigera
        <select value={policy} onChange={e => setPolicy(e.target.value)}>
          {policies.map(p => <option key={p} value={p}>{policyNames[p] || p}</option>)}
        </select>
      </label>
      <p>Äldre policyintervall bevaras för kompatibilitet. Version 5 använder köksrollerna ovan vid rangordning.</p>
      {(rules.policies[policy] || []).map((b, n) => <fieldset key={n}>
        <legend>{b.below == null ? "Sista intervallet" : `Under ${b.below}`}</legend>
        <div className="quantity-fields">
          {b.below != null && <label>Övre gräns<input type="number" step="any" value={b.below} onChange={e => setBand(n,"below",Number(e.target.value))} /></label>}
          <label>Relativ avvikelse<input type="number" step="any" value={b.relative} onChange={e => setBand(n,"relative",Number(e.target.value))} /></label>
          <label>Absolut avvikelse<input type="number" step="any" value={b.absolute} onChange={e => setBand(n,"absolute",Number(e.target.value))} /></label>
          {b.steps.map((step, i) => <label key={i}>Steg {i+1}<input type="number" step="any" value={step} onChange={e => setBand(n,"steps",Number(e.target.value),i)} /></label>)}
        </div>
      </fieldset>)}
      <h3>Undantag för användning</h3>
      <label>Recept<select value={recipe} onChange={e => { setRecipe(e.target.value); setLine(""); }}>
        {catalog.recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      <label>Ingrediens<select value={line} onChange={e => setLine(e.target.value)}>
        <option value="">Välj ingrediens</option>
        {(catalog.recipes.find(r => r.id === recipe)?.ingredients || []).map(l => <option key={l.ingredientId} value={l.ingredientId}>{l.name}</option>)}
      </select></label>
      <label>Precision för användningen<select value={override} onChange={e => setOverride(e.target.value)}>
        {policies.map(p => <option key={p} value={p}>{policyNames[p] || p}</option>)}
      </select></label>
      <button disabled={!line} onClick={() => update(c => ({ ...c, usageOverrides: { ...c.usageOverrides, [recipe+":"+line]: override } }))}>Lägg till undantag</button>
      {Object.entries(rules.usageOverrides).map(([key, p]) => <p key={key}>{catalog.recipes.find(r => r.id === key.split(":")[0])?.name} · {name(key.split(":")[1])} · {policyNames[p] || p}{" "}
        <button className="secondary" onClick={() => update(c => { const x = { ...c.usageOverrides }; delete x[key]; return { ...c, usageOverrides: x }; })}>Ta bort</button></p>)}
    </section>
    <section className="paper">
      <h2>Förpackningar</h2>
      <p>Storlekar gäller angiven marknad och produkt. Referenser är uppskattningar. Avrunnen vikt används bara när den är angiven.</p>
      <label>Marknad<select value={rules.market} onChange={e => update(c => ({ ...c, market: e.target.value }))}>
        {[...new Set(["sv-SE","es-ES",rules.market,...rules.packages.map(p => p.market)])].map(m => <option key={m}>{m}</option>)}
      </select></label>
      {rules.packages.map((pkg, i) => <fieldset key={pkg.id}>
        <legend>{name(pkg.ingredientId)} · {pkg.productId || "Referens"} · {pkg.market}</legend>
        <label>Nettovikt i gram<input type="number" min="1" value={pkg.netG} onChange={e => update(c => ({ ...c, packages: c.packages.map((p,n) => n===i ? {...p,netG:Number(e.target.value)} : p) }))} /></label>
        <label>Avrunnen vikt i gram<input type="number" min="1" value={pkg.drainedG ?? ""} onChange={e => update(c => ({ ...c, packages: c.packages.map((p,n) => n===i ? {...p,drainedG:e.target.value ? Number(e.target.value) : null} : p) }))} /></label>
        <p><a href={pkg.source} target="_blank" rel="noreferrer">Källa</a></p>
      </fieldset>)}
      <h3>Lägg till produktförpackning</h3>
      <label>Ingrediens<select value={newPackage.ingredientId} onChange={e => setNewPackage(p => ({...p,ingredientId:e.target.value}))}>
        <option value="">Välj ingrediens</option>{catalog.ingredientOptions.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select></label>
      {Object.entries({ productId:"Produktnamn eller produkt-ID", market:"Marknad", netG:"Nettovikt i gram", drainedG:"Avrunnen vikt i gram, om känd", source:"Källa" }).map(([k,label]) =>
        <label key={k}>{label}<input value={newPackage[k]} onChange={e => setNewPackage(p => ({...p,[k]:e.target.value}))} /></label>)}
      <button disabled={!newPackage.ingredientId || !newPackage.productId || !newPackage.source || !(Number(newPackage.netG)>0)}
        onClick={() => { update(c => ({...c, packages:[...c.packages,{...newPackage,id:crypto.randomUUID(),kind:"product",
          netG:Number(newPackage.netG),drainedG:newPackage.drainedG ? Number(newPackage.drainedG) : null}]}));
          setNewPackage({ ingredientId:"",market:rules.market,productId:"",netG:"",drainedG:"",source:"" }); }}>Lägg till förpackning</button>
    </section>
  </>;
}
