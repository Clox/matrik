import languages from "./languages.json" with { type: "json" };

const codes = new Set(languages.map(item => item.code));
export const defaultRecipePreferences = {
  recipeLanguage: null, quickEnabled: false, quickLanguages: [],
  desktopView: "cards", mobileView: "cards",
};
export function validRecipePreferencesPatch(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([key, v]) => {
    if (key === "recipeLanguage") return v === null || codes.has(v);
    if (key === "quickEnabled") return typeof v === "boolean";
    if (key === "quickLanguages") return Array.isArray(v) && v.length <= codes.size &&
      new Set(v).size === v.length && v.every(code => codes.has(code));
    if (key === "desktopView" || key === "mobileView") return ["cards", "list"].includes(v);
    return false;
  });
}
