import { useEffect, useRef, useState } from "react";
import uiEs from "../data/i18n/ui-es.json";
import languageList from "../shared/languages.json";

export const languages = languageList;

const preloginKey = "matrik.language.prelogin";
export function initialLanguage() {
  const saved = localStorage.getItem(preloginKey);
  if (languages.some((item) => item.code === saved)) return saved;
  const browserLanguage = navigator.language?.toLowerCase() || "";
  return languages.find(item => browserLanguage === item.code || browserLanguage.startsWith(item.code + "-"))?.code || languages[0].code;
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
  const ref = useRef(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  useEffect(() => {
    const picker = ref.current;
    const change = event => callback.current(event.detail);
    picker.addEventListener("languagechange", change);
    return () => picker.removeEventListener("languagechange", change);
  }, []);
  return <matrik-language-picker ref={ref} language={language}
    class={`language-select ${compact ? "language-select-compact" : ""} ${className}`} />;
}
