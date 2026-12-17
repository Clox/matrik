import recipeTitles from "../data/i18n/recipe-titles-es.json";
import ingredientNames from "../data/i18n/ingredients-es.json";
import catalogCopy from "../data/i18n/catalog-es.json";
import { ingredientListLine } from "../shared/ingredient-label.js";
import { recipeSearchResult } from "./catalog-search.js";

export const displayLanguage = () => typeof document !== "undefined" && document.documentElement.lang === "es" ? "es" : "sv";

export function recipeName(recipe, short = false, language = displayLanguage()) {
  if (!recipe) return "";
  const swedish = short ? recipe.shortName || recipe.name : recipe.name;
  if (language !== "es") return swedish || "";
  return recipeTitles[recipe.id]?.[short ? 1 : 0] || swedish || "";
}

export function ingredientName(item, language = displayLanguage()) {
  if (!item) return "";
  if (language !== "es") return item.name || "";
  return ingredientNames[item.ingredientId] || item.name || "";
}

export function displayMeasure(amount, unit, language = displayLanguage()) {
  if (language !== "es") return { amount, unit };
  const labels = { g: "g", kg: "kg", ml: "ml", l: "l", krm: "ml", tsk: "cdta.", msk: "cda.", st: "ud.", klyftor: "dientes", klyfta: "diente", skivor: "rebanadas", skiva: "rebanada", burk: "lata", burkar: "latas", nypa: "pizca", paket: "paquete" };
  if (unit === "dl" || unit === "cl") {
    const text = String(amount);
    const match = /^(ca )?([0-9]+(?:[,.][0-9]+)?)$/.exec(text);
    if (!match) return { amount, unit };
    const converted = Number(match[2].replace(",", ".")) * (unit === "dl" ? 100 : 10);
    return { amount: typeof amount === "string" ? (match[1] || "") + new Intl.NumberFormat("es", { maximumFractionDigits: 4 }).format(converted) : converted, unit: "ml" };
  }
  return { amount, unit: labels[unit] || unit };
}

export function cookingIngredientLine(line, language = displayLanguage()) {
  if (language !== "es") {
    const forms = {
      "3": ["Gul lök", "Gula lökar"], "12": ["Gurka", "Gurkor"],
      "13": ["Paprika", "Paprikor"], "19": ["Rödlök", "Rödlökar"],
      "22": ["Morot", "Morötter"], "34": ["Tomat", "Tomater"],
      "36": ["Citron", "Citroner"], "40": ["Ägg", "Ägg"],
      "46": ["Grillkorv", "Grillkorvar"], "64": ["Palsternacka", "Palsternackor"],
      "85": ["Lime", "Lime"], "104": ["Lagerblad", "Lagerblad"],
    };
    const form = forms[line.ingredientId];
    return ingredientListLine(line.unit === "st" && form
      ? { ...line, name: form[(line.numericQuantity ?? Number(line.quantity)) >= 2 ? 1 : 0], omitUnit: true }
      : line);
  }
  const { amount, unit } = displayMeasure(line.quantity, line.unit, language);
  let name = ingredientName(line, language);
  if (line.unit === "st") {
    const countNames = {
      "3": ["cebolla amarilla", "cebollas amarillas"], "22": ["zanahoria", "zanahorias"],
      "12": ["pepino", "pepinos"], "34": ["tomate", "tomates"],
      "36": ["limón", "limones"], "40": ["huevo", "huevos"],
      "13": ["pimiento", "pimientos"], "10": ["tortilla", "tortillas"],
      "19": ["cebolla morada", "cebollas moradas"], "46": ["salchicha para asar", "salchichas para asar"],
      "147": ["salchicha tipo hot dog", "salchichas tipo hot dog"],
      "55": ["hamburguesa preparada", "hamburguesas preparadas"],
      "56": ["pan de hamburguesa", "panes de hamburguesa"],
      "159": ["hoja de lechuga", "hojas de lechuga"], "64": ["chirivía", "chirivías"],
      "71": ["puerro", "puerros"], "74": ["pan naan", "panes naan"],
      "81": ["cebolla larga", "cebollas largas"], "85": ["lima", "limas"],
      "94": ["papa grande para hornear", "papas grandes para hornear"],
      "104": ["hoja de laurel", "hojas de laurel"], "117": ["banana", "bananas"],
      "129": ["cono de helado", "conos de helado"], "130": ["manzana", "manzanas"],
      "134": ["cereza confitada", "cerezas confitadas"],
      "163": ["cubo de caldo de verduras", "cubos de caldo de verduras"],
      "165": ["naranja", "naranjas"], "168": ["mandarina", "mandarinas"],
      "67": ["repollo blanco", "repollos blancos"],
      "171": ["grano de pimienta de Jamaica", "granos de pimienta de Jamaica"],
      "177": ["mazorca de maíz", "mazorcas de maíz"],
      "180": ["aguacate", "aguacates"], "182": ["lámina de gelatina", "láminas de gelatina"],
    };
    name = countNames[line.ingredientId]?.[(line.numericQuantity ?? Number(amount)) > 1 ? 1 : 0] || name;
  }
  const seen = new Set([name.toLocaleLowerCase("es")]);
  const alternatives = (line.alternatives || []).filter((item) => item?.ingredientId).map(item => ingredientName(item, language))
    .filter(value => { const key = value.toLocaleLowerCase("es"); if (seen.has(key)) return false; seen.add(key); return true; });
  if (alternatives.length) name += ` / ${alternatives.join(" / ")}`;
  if (line.required === false || line.required === "Nej") name += " (opcional)";
  const note = catalogText(line.note, language);
  const displayedUnit = line.unit === "st" ? "" : `${unit} de`;
  return `${String(amount).replace(/^ca /, "aprox. ")} ${displayedUnit ? `${displayedUnit} ` : ""}${name.toLocaleLowerCase("es")}${note ? ` – ${note}` : ""}`;
}

export function catalogText(text, language = displayLanguage()) {
  if (language !== "es" || !text) return text || "";
  const result = catalogCopy[text];
  if (result) return result;
  if (import.meta.env?.DEV) console.warn(`Matrik: missing Spanish catalog translation: ${text.slice(0, 80)}`);
  return text;
}

export function recipeMatchesSearch(recipe, query) {
  return Boolean(recipeSearchResult(recipe, query));
}

export function hasMissingRecipeTranslation(recipe, language) {
  if (language !== "es" || !recipe) return false;
  const texts = [recipe.description, recipe.recipe, recipe.cardRecipe,
    ...(recipe.preparations || []).filter(p => p.active !== false).map(p => p.instruction),
    ...(recipe.ingredients || []).map(line => line.quantityReference?.noteEs ? "" : line.note)];
  return !recipeTitles[recipe.id]?.[0] ||
    (recipe.ingredients || []).some(line => !ingredientNames[line.ingredientId]) ||
    texts.some(text => text && !catalogCopy[text]);
}
