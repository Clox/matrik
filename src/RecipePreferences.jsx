import React from "react";
import { LanguageSelect, languages, t } from "./language.jsx";
import { defaultRecipePreferences } from "../shared/recipe-preferences.js";

export function RecipePreferenceSettings({ preferences, onChange, language, onLanguageChange }) {
  const p = { ...defaultRecipePreferences, ...preferences };
  function toggle(code, checked) {
    const quickLanguages = checked ? [...new Set([...p.quickLanguages, code])] : p.quickLanguages.filter(x => x !== code);
    onChange({ quickLanguages, ...(quickLanguages.length < 2 ? {quickEnabled:false} : {}) });
  }
  return <section className="paper recipe-preferences">
    <h2>{t("Språk")}</h2>
    <LanguageSelect language={language} onChange={onLanguageChange} />
    <label>{t("Standardspråk för recept")}
      <select value={p.recipeLanguage || ""} onChange={e => onChange({ recipeLanguage: e.target.value || null })}>
        <option value="">{t("Följ gränssnittsspråket")}</option>
        {languages.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select>
    </label>
    <label className="check"><input type="checkbox" checked={p.quickEnabled}
      onChange={e => onChange({ quickEnabled: e.target.checked,
        ...(e.target.checked && p.quickLanguages.length < 2 ? {quickLanguages: [...new Set([language || "sv", (language || "sv")==="sv" ? "es" : "sv"])]} : {}) })} />{t("Aktivera snabbväxling")}</label>
    {p.quickEnabled && <fieldset><legend>{t("Språk i snabbväxlaren")}</legend>
      {languages.map(l => <label className="check" key={l.code}><input type="checkbox" checked={p.quickLanguages.includes(l.code)} disabled={p.quickLanguages.length === 2 && p.quickLanguages.includes(l.code)}
        onChange={e => toggle(l.code, e.target.checked)} />{l.name}</label>)}
    </fieldset>}
    {p.quickEnabled && <div className="recipe-language-switch"><span>{t("Förhandsvisning")}</span>
      <div>{languages.filter(l => p.quickLanguages.includes(l.code)).map(l => <span className="language-preview" key={l.code}>{l.name}</span>)}</div>
    </div>}
  </section>;
}

export function RecipeLanguageSwitch({ preferences, value, onChange }) {
  const p = { ...defaultRecipePreferences, ...preferences };
  const options = languages.filter(l => p.quickLanguages.includes(l.code));
  if (!p.quickEnabled || options.length < 2) return null;
  return <div className="recipe-language-switch">
    <span>{t("Receptspråk")}</span>
    <div role="group" aria-label={t("Receptspråk")}>{options.map(l =>
      <button key={l.code} type="button" lang={l.code} aria-pressed={value === l.code}
        className={value === l.code ? "active" : ""} onClick={() => onChange(l.code)}>{l.name}</button>)}</div>
  </div>;
}
