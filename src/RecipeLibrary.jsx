import React from "react";
import { LayoutGrid, List, Utensils, IceCreamBowl } from "lucide-react";
import { t } from "./language.jsx";
import { recipeName, ingredientName } from "./catalog-language.js";
import { recipeType } from "../shared/recipe-type.js";
import { recipeCost, roundedKronor } from "../shared/pricing.js";
import { recipeImageUrl, displayImageStyle } from "./recipe-display-image.js";

export function RecipeMetadata({ recipe, catalog }) {
  const Icon = recipeType(recipe) === "Dessert" ? IceCreamBowl : Utensils;
  const cost = recipeCost(recipe, recipe.servings || 4, catalog.prices, null, catalog.priceMeasures);
  return <span className="library-meta"><Icon size={16} aria-hidden="true" />
    <span>{recipe.id} · {t(recipeType(recipe))}{cost?.complete && ` · ${t("ca")} ${roundedKronor(cost.perPortion)} ${t("kr/portion")}`}</span>
  </span>;
}

function LibraryImage({ recipe, view, index }) {
  const preferred=recipeImageUrl(recipe, view === "cards" ? "display" : "thumb");
  return <img key={preferred} src={preferred} alt="" loading={index < 4 ? "eager" : "lazy"} decoding="async"
    style={displayImageStyle(recipe.webImageFocus)} onError={event => {
      const image=event.currentTarget;
      if (!image.dataset.fallback && view === "cards") {
        image.dataset.fallback="true"; image.src=recipeImageUrl(recipe,"thumb");
      } else image.dataset.failed="true";
    }} />;
}

export default function RecipeLibrary({ recipes, matches, catalog, view, onView, onOpen }) {
  return <section className="recipe-library" aria-label={t("Alla recept")}>
    <header className="library-heading">
      <h1>{t("Recept")} <small>{recipes.length}</small></h1>
      <div className="library-switch" role="group" aria-label={t("Visningsläge")}>
        {[[ "cards", LayoutGrid, "Kortvy" ], [ "list", List, "Listvy" ]].map(([value, Icon, label]) =>
          <button key={value} type="button" className={view === value ? "active" : ""} aria-pressed={view === value}
            onClick={() => onView(value)}><Icon size={18} aria-hidden="true" />{t(label)}</button>)}
      </div>
    </header>
    {!recipes.length && <p>{t("Inga recept matchar filtret.")}</p>}
    <div className={`library-results is-${view}`}>
      {recipes.map((recipe, index) => <button key={recipe.id} type="button" className="library-recipe" onClick={() => onOpen(recipe.id)}>
        <span className="library-photo"><LibraryImage recipe={recipe} view={view} index={index} /></span>
        <span className="library-copy"><strong>{recipeName(recipe)}</strong><RecipeMetadata recipe={recipe} catalog={catalog} />
          {matches[index]?.reason === "ingredient" && <small>{t("Ingrediens")}: {ingredientName(matches[index].ingredient)}</small>}
        </span>
      </button>)}
    </div>
  </section>;
}
