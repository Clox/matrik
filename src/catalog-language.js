import recipeTitles from "../data/i18n/recipe-titles-es.json";
import ingredientNames from "../data/i18n/ingredients-es.json";
import catalogCopy from "../data/i18n/catalog-es.json";
import { ingredientListLine } from "../shared/ingredient-label.js";

export const displayLanguage = () => typeof document !== "undefined" && document.documentElement.lang === "es" ? "es" : "sv";

export function recipeName(recipe, short = false) {
  if (!recipe) return "";
  const swedish = short ? recipe.shortName || recipe.name : recipe.name;
  if (displayLanguage() !== "es") return swedish || "";
  return recipeTitles[recipe.id]?.[short ? 1 : 0] || swedish || "";
}

export function ingredientName(item) {
  if (!item) return "";
  if (displayLanguage() !== "es") return item.name || "";
  return ingredientNames[item.ingredientId] || item.name || "";
}

export function displayMeasure(amount, unit) {
  if (displayLanguage() !== "es") return { amount, unit };
  const labels = { g: "g", kg: "kg", ml: "ml", l: "l", tsk: "cdta.", msk: "cda.", st: "ud.", klyftor: "dientes", klyfta: "diente", skivor: "tajadas", skiva: "tajada", burk: "lata", burkar: "latas", nypa: "pizca" };
  if (unit === "dl") return { amount: Number(amount) * 100, unit: "ml" };
  if (unit === "cl") return { amount: Number(amount) * 10, unit: "ml" };
  return { amount, unit: labels[unit] || unit };
}

export function cookingIngredientLine(line) {
  if (displayLanguage() !== "es") return ingredientListLine(line);
  const { amount, unit } = displayMeasure(line.quantity, line.unit);
  let name = ingredientName(line);
  if (line.unit === "st") {
    const countNames = {
      "3": ["cebolla amarilla", "cebollas amarillas"], "22": ["zanahoria", "zanahorias"],
      "12": ["pepino cohombro", "pepinos cohombros"], "34": ["tomate", "tomates"],
      "36": ["limón", "limones"], "40": ["huevo", "huevos"],
      "13": ["pimentón", "pimentones"], "10": ["tortilla", "tortillas"],
      "19": ["cebolla morada", "cebollas moradas"], "46": ["salchicha para asar", "salchichas para asar"],
      "147": ["salchicha tipo hot dog", "salchichas tipo hot dog"],
      "55": ["hamburguesa preparada", "hamburguesas preparadas"],
      "56": ["pan de hamburguesa", "panes de hamburguesa"],
      "159": ["hoja de lechuga", "hojas de lechuga"], "64": ["chirivía", "chirivías"],
      "71": ["puerro", "puerros"], "74": ["pan naan", "panes naan"],
      "81": ["cebolla larga", "cebollas largas"], "85": ["lima", "limas"],
      "94": ["papa grande para hornear", "papas grandes para hornear"],
      "104": ["hoja de laurel", "hojas de laurel"], "117": ["banano", "bananos"],
      "129": ["cono de helado", "conos de helado"], "130": ["manzana", "manzanas"],
      "134": ["cereza confitada", "cerezas confitadas"],
      "163": ["cubo de caldo de verduras", "cubos de caldo de verduras"],
      "165": ["naranja", "naranjas"], "168": ["mandarina", "mandarinas"],
      "67": ["repollo blanco", "repollos blancos"],
      "171": ["grano de pimienta de Jamaica", "granos de pimienta de Jamaica"],
      "177": ["mazorca de maíz", "mazorcas de maíz"],
      "180": ["aguacate", "aguacates"], "182": ["lámina de gelatina", "láminas de gelatina"],
    };
    name = countNames[line.ingredientId]?.[Number(amount) > 1 ? 1 : 0] || name;
  }
  const alternatives = (line.alternatives || []).filter((item) => item?.ingredientId).map(ingredientName);
  if (alternatives.length) name += ` / ${alternatives.join(" / ")}`;
  if (line.required === false || line.required === "Nej") name += " (opcional)";
  const note = catalogText(line.note);
  const displayedUnit = line.unit === "st" ? "" : /^(diente|dientes)$/.test(unit) && name.toLocaleLowerCase("es-CO") === "ajo" ? `${unit} de` : unit;
  return `${amount} ${displayedUnit ? `${displayedUnit} ` : ""}${name.toLocaleLowerCase("es-CO")}${note ? ` – ${note}` : ""}`;
}

export function catalogText(text) {
  if (displayLanguage() !== "es" || !text) return text || "";
  const result = catalogCopy[text];
  if (result) return result;
  if (import.meta.env?.DEV) console.warn(`Matrik: missing Spanish catalog translation: ${text.slice(0, 80)}`);
  return text;
}

export function recipeMatchesSearch(recipe, query) {
  const needle = String(query || "").toLocaleLowerCase();
  const terms = [recipe.id, recipe.id?.slice(1), recipe.name, recipe.shortName, ...(recipeTitles[recipe.id] || [])];
  return terms.some((term) => String(term || "").toLocaleLowerCase().includes(needle));
}
