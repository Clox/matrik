import { useEffect, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import uiEs from "../data/i18n/ui-es.json";

export const languages = [
  { code: "sv", name: "Svenska", locale: "sv-SE" },
  { code: "es", name: "Español", locale: "es" },
];

const preloginKey = "matrik.language.prelogin";
export function initialLanguage() {
  const saved = localStorage.getItem(preloginKey);
  if (languages.some((item) => item.code === saved)) return saved;
  return navigator.language?.toLowerCase().startsWith("es") ? "es" : "sv";
}

export function useLanguage() {
  const [language, setLanguageState] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const setLanguage = (next) => {
    if (!languages.some((item) => item.code === next)) return;
    document.documentElement.lang = next;
    setLanguageState(next);
  };
  return [language, setLanguage];
}

const messages = {
  sv: {
    language: "Språk",
    install: "Installera Matrik",
    settings: "Inställningar",
    welcome: "Välkommen",
    loginPrompt: "Logga in för att fortsätta.",
    loginGoogle: "Logga in med Google",
    loginUnavailable: "Inloggningen är inte tillgänglig just nu. Kontakta den som sköter Matrik.",
    welcomeTagline: "Familjens måltidsplanering",
    plan: "Planering", shopping: "Inköp", recipes: "Recept", dishes: "Maträtter", desserts: "Desserter", admin: "Administration", logout: "Logga ut", searchRecipes: "Sök namn eller kortnummer…",
    shoppingSelectStep: "Urval", shoppingInventoryStep: "Inventering", shoppingListStep: "Inköpslista",
  },
  es: {
    language: "Idioma",
    install: "Instalar Matrik",
    settings: "Configuración",
    welcome: "Te damos la bienvenida",
    loginPrompt: "Inicia sesión para continuar.",
    loginGoogle: "Iniciar sesión con Google",
    loginUnavailable: "El inicio de sesión no está disponible en este momento. Comunícate con quien administra Matrik.",
    welcomeTagline: "Planifica las comidas en familia",
    plan: "Planear", shopping: "Compras", recipes: "Recetas", dishes: "Platos", desserts: "Postres", admin: "Administración", logout: "Salir", searchRecipes: "Buscar por nombre o número…",
    shoppingSelectStep: "Elegir", shoppingInventoryStep: "Revisar", shoppingListStep: "Lista",
  },
};

export function translate(language, key) {
  const value = messages[language]?.[key];
  if (value) return value;
  if (language !== "sv" && import.meta.env?.DEV)
    console.warn(`Matrik: missing ${language} translation: ${key}`);
  return messages.sv[key] || key;
}

export function t(source) {
  if (typeof document === "undefined" || document.documentElement.lang !== "es") return source;
  const result = uiEs[source];
  if (result) return result;
  if (import.meta.env?.DEV) console.warn(`Matrik: missing es translation: ${source}`);
  return source;
}

export function LanguageSelect({ language, onChange, compact = false, className = "" }) {
  if (compact) return <label className={`language-select language-select-compact ${className}`}>
    <Globe size={16} aria-hidden="true" />
    <span>{languages.find((item) => item.code === language)?.name || languages[0].name}</span>
    <ChevronDown size={14} aria-hidden="true" />
    <select value={language} onChange={(event) => onChange(event.target.value)} aria-label={translate(language, "language")}>
      {languages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
    </select>
  </label>;
  return <label className="language-select"><Globe size={18} aria-hidden="true" /><span>{translate(language, "language")}</span><select value={language} onChange={(event) => onChange(event.target.value)} aria-label={translate(language, "language")}>
    {languages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
  </select></label>;
}
