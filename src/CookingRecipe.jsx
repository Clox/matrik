import { householdRecipes, isPrivateIngredient } from "../shared/catalog-privacy.js";
import { quantityUncertain, formatKitchenQuantity, quantityConfig, calculateQuantity, formatQuantity, profileFor, kitchenMeasure } from "../shared/quantity-engine.js";
import { renderQuantitySteps, structuredStepsFor } from "../shared/instruction-quantities.js";
import { t } from "./language.jsx";
import IngredientIcon from "./IngredientIcon.jsx";
import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Pencil } from "lucide-react";
import BackNavigation from "./BackNavigation.jsx";
import { displayIngredientEntries } from "../shared/ingredient-order.js";
import {
  canToggleIngredient,
  lineKey,
  selectedIngredient,
} from "../shared/shopping-list.js";
import { instructionParts } from "./cooking-instructions.js";
import RecipeImageLightbox from "./RecipeImageLightbox.jsx";
import { defaultImageFocus, displayImageStyle, recipeImageUrl } from "./recipe-display-image.js";
import { currentMealPlan, sendMealAction } from "./meal-plan-actions.js";
import { recipeCost, roundedKronor } from "../shared/pricing.js";
import { householdContext, mealPlanUrl } from "./household-context.js";
import { localeDate } from "./locale-date.js";
import { catalogText, displayMeasure, cookingIngredientLine, hasMissingRecipeTranslation, recipeName as localizedRecipeName } from "./catalog-language.js";
import { RecipeLanguageSwitch } from "./RecipePreferences.jsx";
import { maxWebImageZoom, webImageOptions } from "../shared/web-image.js";

const imageDraft = (recipe) => ({
  selectedImageId: recipe.webImageId || recipe.imageId || "",
  images: { ...Object.fromEntries(Object.entries(recipe.webImageSettings || {})
    .filter(([id]) => webImageOptions(recipe).some((option) => option.imageId === id))),
    [recipe.webImageId || recipe.imageId || ""]: recipe.webImageFocus || defaultImageFocus },
});

const swedishDate = localeDate({
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default function CookingRecipe({
  recipe: baseRecipe,
  json,
  csrf,
  onBack,
  backLabel = "Tillbaka",
  backToCatalog = false,
  onPlan,
  onAdmin,
  onSaveImageFocus,
  plannedMeal,
  prices = {},
  priceMeasures,
  contentLanguage, recipePreferences, onContentLanguageChange,
}) {
  const [plan, setPlan] = useState(null);
  const recipe = householdRecipes([baseRecipe], plan)[0];
  const [privateName, setPrivateName] = useState("");
  const [privateAmount, setPrivateAmount] = useState("1");
  const [privateUnit, setPrivateUnit] = useState("dl");
  const recipeName = (item) => localizedRecipeName(item, false, contentLanguage);
  const [checkedIngredients, setCheckedIngredients] = useState({});
  useEffect(() => setCheckedIngredients({}), [recipe.id]);
  const hasHousehold = Boolean(householdContext().householdId);
  const [note, setNote] = useState("");
  const [experience, setExperience] = useState("");
  const [ratingComments, setRatingComments] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [fullImage, setFullImage] = useState(null);
  const [editingImage, setEditingImage] = useState(false);
  const [imageEdit, setImageEdit] = useState(() => imageDraft(recipe));
  const imageFocus = imageEdit.images[imageEdit.selectedImageId] || defaultImageFocus;
  const setImageFocus = (value) => setImageEdit((current) => ({ ...current, images: {
    ...current.images, [current.selectedImageId]: typeof value === "function"
      ? value(current.images[current.selectedImageId] || defaultImageFocus) : value,
  } }));
  const imageOptions = webImageOptions(recipe);
  const [imageSize, setImageSize] = useState(null);
  const [imageSaving, setImageSaving] = useState(false);
  const imageFrame = useRef(null);
  const drag = useRef(null);
  const imageScroll = useRef(null);
  useEffect(() => {
    setEditingImage(false);
    setImageEdit(imageDraft(recipe));
    setImageSize(null);
  }, [recipe.id]);
  const [imageBounds, setImageBounds] = useState(null);
  useEffect(() => {
    if (!editingImage || !imageFrame.current) return;
    const observer = new ResizeObserver(([entry]) => setImageBounds(entry.contentRect));
    observer.observe(imageFrame.current);
    return () => observer.disconnect();
  }, [editingImage]);
  const maxImageZoom = maxWebImageZoom(imageSize, imageBounds);
  const saveImageFocus = async () => {
    setImageSaving(true);
    try { await onSaveImageFocus({
      imageId: imageEdit.selectedImageId, images: imageEdit.images,
      focus: { ...imageFocus, zoom: Math.min(imageFocus.zoom, maxImageZoom) },
    }); setEditingImage(false); }
    catch (failure) { setError(`Kunde inte spara bildfokus: ${failure.message}`); }
    finally { setImageSaving(false); }
  };
  const [detailPanel, setDetailPanel] = useState(null);
  const [portions, setPortions] = useState(
    plannedMeal?.servings || recipe.servings || 4,
  );
  const [version, setVersion] = useState(
    () => localStorage.getItem("matrik.cookingVersion") || "full",
  );
  useEffect(() => {
    setPortions(plannedMeal?.servings || recipe.servings || 4);
  }, [recipe.id, plannedMeal?.id, plannedMeal?.servings]);
  const instructions =
    version === "short" && recipe.cardRecipe
      ? catalogText(recipe.cardRecipe, contentLanguage)
      : catalogText(recipe.recipe, contentLanguage);
  const cost = recipeCost(
    recipe,
    Number(portions),
    prices,
    plannedMeal?.choices || null,
    priceMeasures,
  );
  const legacyParts = instructionParts(instructions);
  const structured = structuredStepsFor(recipe,version,quantityConfig());
  let renderedSteps = null;
  try {
    renderedSteps = renderQuantitySteps(recipe, structured, Number(portions), contentLanguage || "sv",
      (amount, unit, ref, line) => ref.bare ? formatQuantity(amount, contentLanguage || "sv") :
        formatKitchenQuantity(amount, unit, line ? profileFor(line, recipe) : null, contentLanguage || "sv"));
  } catch { /* Invalid or obsolete references retain the original text. */ }
  const { before, steps, after } = renderedSteps ? instructionParts(renderedSteps.join("\n")) : legacyParts;
  useEffect(() => {
    const restoreImage = () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (hash.get("image") !== recipe.id && imageScroll.current != null) {
        const scroll = imageScroll.current;
        imageScroll.current = null;
        requestAnimationFrame(() => window.scrollTo(0, scroll));
      }
      setFullImage(
        hash.get("image") === recipe.id
          ? { src: recipeImageUrl(recipe, "original"), name: recipeName(recipe) }
          : null,
      );
    };
    restoreImage();
    window.addEventListener("popstate", restoreImage);
    return () => window.removeEventListener("popstate", restoreImage);
  }, [recipe.id, recipe.name]);
  const openImage = () => {
    imageScroll.current = window.scrollY;
    window.history.replaceState({ ...window.history.state, matrikImageScroll: imageScroll.current }, "", window.location.href);
    const url = new URL(window.location.href);
    url.hash = new URLSearchParams({ image: recipe.id }).toString();
    if (url.href !== window.location.href)
      window.history.pushState({ matrikImage: true, matrikImageScroll: imageScroll.current }, "", url);
    setFullImage({
      src: recipeImageUrl(recipe, "original"),
      name: recipeName(recipe),
    });
  };
  const closeImage = () => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (window.history.state?.matrikImage && hash.get("image") === recipe.id)
      window.history.back();
    else setFullImage(null);
  };
  useEffect(() => {
    if (!hasHousehold) return;
    let active = true;
    const onPlanChanged = (event) => {
      if (!active) return;
      setPlan(event.detail);
      setNote(event.detail.recipeNotes?.[recipe.id] || "");
    };
    window.addEventListener("matrik:plan-changed", onPlanChanged);
    if (currentMealPlan()) onPlanChanged({ detail: currentMealPlan() });
    json(mealPlanUrl())
      .then((value) => {
        if (!active) return;
        onPlanChanged({ detail: currentMealPlan() || value });
      })
      .catch((failure) => {
        if (active) setError(failure.message);
      });
    return () => {
      active = false;
      window.removeEventListener("matrik:plan-changed", onPlanChanged);
    };
  }, [recipe.id, json]);
  const entries =
    plan?.entries
      .filter((entry) => entry.recipeId === recipe.id)
      .sort((a, b) => b.date.localeCompare(a.date)) || [];
  const experiences =
    plan?.experiences?.filter((item) => item.recipeId === recipe.id) || [];
  const activePeople = (plan?.people || []).filter(
    (person) => !person.archivedAt,
  );
  const archivedRatings = (plan?.ratings || []).filter(
    (rating) =>
      rating.recipeId === recipe.id &&
      (plan?.people || []).some(
        (person) => person.id === rating.personId && person.archivedAt,
      ),
  );
  const ratingFor = (personId) =>
    (plan?.ratings || []).find(
      (item) => item.recipeId === recipe.id && item.personId === personId,
    );
  const activeRatings = activePeople
    .map((person) => ratingFor(person.id))
    .filter((rating) => Number.isInteger(rating?.stars));
  const averageRating = activeRatings.length
    ? (
        activeRatings.reduce((sum, rating) => sum + rating.stars, 0) /
        activeRatings.length
      )
        .toFixed(1)
        .replace(".", ",")
    : null;
  const notePreview = [
    plan?.recipeNotes?.[recipe.id]?.trim(),
    experiences[0]?.text?.trim(),
  ].filter(Boolean);
  const openDetailPanel = (panel) => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    hash.set("panel", panel);
    url.hash = hash.toString();
    window.history.pushState(
      { ...window.history.state, matrikRecipePanel: true },
      "",
      url,
    );
    setDetailPanel(panel);
  };
  const closeDetailPanel = () => {
    if (window.history.state?.matrikRecipePanel) window.history.back();
    else {
      const url = new URL(window.location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      hash.delete("panel");
      url.hash = hash.toString();
      window.history.replaceState(window.history.state, "", url);
      setDetailPanel(null);
    }
  };
  useEffect(() => {
    const restorePanel = () => {
      const panel = new URLSearchParams(window.location.hash.slice(1)).get(
        "panel",
      );
      setDetailPanel(["notes", "ratings"].includes(panel) ? panel : null);
    };
    restorePanel();
    window.addEventListener("popstate", restorePanel);
    return () => window.removeEventListener("popstate", restorePanel);
  }, [recipe.id]);
  useEffect(() => {
    if (!detailPanel) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeDetailPanel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailPanel]);
  useEffect(() => {
    if (!detailPanel) return;
    const frame = requestAnimationFrame(() => {
      document
        .querySelectorAll(".cooking-detail-panel textarea")
        .forEach((field) => {
          field.style.height = "auto";
          field.style.height = `${field.scrollHeight}px`;
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [detailPanel, note, experience, ratingComments]);
  const save = async (action) => {
    if (!plan) return;
    setSaving(true);
    setError("");
    try {
      const saved = await sendMealAction(action);
      if (!saved)
        throw new Error(
          t("Ändringen kunde inte sparas lokalt. Kontrollera synkroniseringsstatus."),
        );
      setPlan(saved);
      if (action.type === "experience") setExperience("");
      if (action.type === "rating" && action.stars === null)
        setRatingComments((current) => ({ ...current, [action.personId]: "" }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <article className="cooking-recipe">
      <div className="cooking-recipe-actions">
        <BackNavigation className={`cooking-recipe-back ${backToCatalog ? "cooking-recipe-back-to-catalog" : ""}`} onClick={onBack}>{t(backLabel)}</BackNavigation>
        {hasHousehold && <button type="button" className="primary cooking-plan-mobile" onClick={()=>onPlan(Number.isInteger(Number(portions)) && Number(portions)>=1 && Number(portions)<=100 ? Number(portions) : recipe.servings || 4)}>{t("+ Lägg till i måltidsplan")}</button>}
      </div>
      <header className={`cooking-recipe-hero${editingImage ? " is-editing" : ""}`} ref={imageFrame}>
        <button
          type="button"
          className="cooking-hero-photo"
          aria-label={`${t("Visa bild för")} ${recipeName(recipe)} ${t("i helskärm")}`}
          onClick={() => { if (!editingImage) openImage(); }}
          onPointerDown={(event) => { if (!editingImage || imageSaving) return; event.preventDefault(); drag.current = { x: event.clientX, y: event.clientY, focus: imageFocus }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={(event) => { if (!drag.current || !editingImage) return; const rect = imageFrame.current?.getBoundingClientRect(); if (!rect) return; setImageFocus({ ...drag.current.focus, x: Math.max(0, Math.min(100, drag.current.focus.x - (event.clientX - drag.current.x) * 100 / rect.width)), y: Math.max(0, Math.min(100, drag.current.focus.y - (event.clientY - drag.current.y) * 100 / rect.height)) }); }}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
        >
          <img
            key={editingImage ? imageEdit.selectedImageId : recipe.webImageId || recipe.imageId}
            src={recipeImageUrl(editingImage ? { ...recipe, webImageId: imageEdit.selectedImageId } : recipe, editingImage ? "original" : "display")}
            alt=""
            style={displayImageStyle(editingImage ? { ...imageFocus, zoom: Math.min(imageFocus.zoom, maxImageZoom) } : recipe.webImageFocus)}
            onLoad={(event) => { if (editingImage) setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }); }}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </button>
        {onSaveImageFocus && !editingImage && <button type="button" className="cooking-image-edit" aria-label={t("Redigera bildfokus")} onClick={() => { setImageEdit(imageDraft(recipe)); setImageSize(null); setEditingImage(true); }}><Pencil size={17} aria-hidden="true" /></button>}
      </header>
      {editingImage && <div className="cooking-image-editor">
        {imageOptions.length > 1 && <div className="cooking-image-options" role="group" aria-label={t("Välj receptbild")}>
          {imageOptions.map((option, index) => <button key={option.imageId} type="button"
            disabled={imageSaving} aria-label={`${t("Bild")} ${index + 1}`}
            aria-pressed={option.imageId === imageEdit.selectedImageId}
            onClick={() => { if (option.imageId === imageEdit.selectedImageId) return; drag.current = null; setImageSize(null); setImageEdit((current) => ({ ...current, selectedImageId: option.imageId })); }}>
            <img src={recipeImageUrl({ ...recipe, webImageId: option.imageId }, "thumb")} alt="" />
          </button>)}
        </div>}
        <label>{t("Zoom ·")} {Math.round(Math.min(imageFocus.zoom, maxImageZoom) * 100)} %<input type="range" min="1" max={maxImageZoom} step="0.01" disabled={imageSaving || !imageSize} value={Math.min(imageFocus.zoom, maxImageZoom)} onChange={(event) => setImageFocus((current) => ({ ...current, zoom: Number(event.target.value) }))} /></label>
        <div className="meal-actions"><button type="button" className="primary" disabled={imageSaving || !imageSize} onClick={() => void saveImageFocus()}>{t("Spara")}</button><button type="button" className="secondary" disabled={imageSaving} onClick={() => { setEditingImage(false); setImageEdit(imageDraft(recipe)); }}>{t("Avbryt")}</button></div>
      </div>}
      <div className="cooking-recipe-heading">
        <p className="eyebrow">{t("Recept ·")} {recipe.id}</p>
        <div className="cooking-heading-row"><h1>{recipeName(recipe)}</h1>{hasHousehold && <button type="button" className="primary cooking-plan-desktop" onClick={()=>onPlan(Number.isInteger(Number(portions)) && Number(portions)>=1 && Number(portions)<=100 ? Number(portions) : recipe.servings || 4)}>{t("+ Lägg till i måltidsplan")}</button>}</div>
        {recipe.totalTime ? <p>{recipe.totalTime} {t("min")}</p> : null}
      </div>
      {recipe.description && <p>{catalogText(recipe.description, contentLanguage)}</p>}
      {hasMissingRecipeTranslation(recipe, contentLanguage) && <p className="notice" role="status">{t("Vissa delar saknar översättning och visas på svenska.")}</p>}
      <RecipeLanguageSwitch preferences={recipePreferences} value={contentLanguage} onChange={onContentLanguageChange} />
      {hasHousehold && <div className="cooking-recipe-shortcuts">
        <button
          type="button"
          className="paper"
          onClick={() => openDetailPanel("notes")}
        >
          <strong>{t("Anteckningar")}</strong>
          {notePreview.length ? (
            <>
              <span className="cooking-shortcut-preview">{notePreview[0]}</span>
              {notePreview.length > 1 && (
                <small>{t("Även erfarenheter av rätten")}</small>
              )}
            </>
          ) : (
            <span>{t("Lägg till anteckning")}</span>
          )}
        </button>
        <button
          type="button"
          className="paper"
          onClick={() => openDetailPanel("ratings")}
        >
          <strong>{t("Omdömen")}</strong>
          {averageRating ? (
            <span
              aria-label={`${averageRating} ${t("av 5 stjärnor från")} ${activeRatings.length} ${t("personer")}`}
            >
              ★ {averageRating} · {activeRatings.length}{" "}
              {activeRatings.length === 1 ? t("person") : t("personer")}
            </span>
          ) : (
            <span>{t("Inga omdömen ännu")}</span>
          )}
        </button>
      </div>}
      <div className="cooking-recipe-content">
        <div className="cooking-recipe-ingredients-column">
        <section className="paper">
          <h2>{t("Ingredienser")}</h2>
          <div className="cooking-portions" role="group" aria-label={t("Antal portioner")}>
            <button
              type="button"
              className="secondary"
              aria-label={t("Minska portioner")}
              disabled={Number(portions) <= 1}
              onClick={() => setPortions(Math.max(1, Number(portions) - 1))}
            >
              −
            </button>
            <input
              aria-label={t("Portioner")}
              type="number"
              min="1"
              max="100"
              step="1"
              value={portions}
              onChange={(event) => setPortions(event.target.value)}
            />
            <button
              type="button"
              className="secondary"
              aria-label={t("Öka portioner")}
              disabled={Number(portions) >= 100}
              onClick={() => setPortions(Math.min(100, Number(portions) + 1))}
            >
              +
            </button>
            <span>{t("portioner")}</span>
          </div>
          {(!Number.isInteger(Number(portions)) ||
            Number(portions) < 1 ||
            Number(portions) > 100) && (
            <p role="alert">{t("Ange 1–100 hela portioner.")}</p>
          )}
          {cost && (
            <div className="recipe-cost" aria-live="polite">
              {cost.complete ? (
                <>
                  <strong>{t("Ca")} {roundedKronor(cost.perPortion)} {t("kr/portion")}</strong>
                  <span>{t("Ca")} {roundedKronor(cost.known)} {t("kr för")} {cost.servings}{" "}{t("portioner")}</span>
                </>
              ) : (
                <>
                  <strong>{t("Känt delbelopp: ca")} {roundedKronor(cost.known)} {t("kr")}</strong>
                  <span>{cost.gaps.length === 1
                    ? (contentLanguage === "es" ? "Falta el costo de 1 ingrediente." : "Fullständig kostnad saknas för 1 ingrediens.")
                    : `${contentLanguage === "es" ? "Falta el costo de" : "Fullständig kostnad saknas för"} ${cost.gaps.length} ${contentLanguage === "es" ? "ingredientes." : "ingredienser."}`}</span>
                </>
              )}
            </div>
          )}
          <ul className="cooking-ingredients">
            {displayIngredientEntries(recipe.ingredients || []).map(
              ({ line, index }) => {
                if (isPrivateIngredient(line)) return null;
                const choice = plannedMeal?.choices?.[lineKey(line, index)];
                const included =
                  !plannedMeal ||
                  !canToggleIngredient(recipe, line) ||
                  (choice?.included ?? line.required);
                if (!included) return null;
                const selected = choice
                  ? selectedIngredient(line, choice)
                  : line;
                return (
                  <li key={lineKey(line, index)}><label className="cooking-ingredient-check">
                    <input type="checkbox" checked={Boolean(checkedIngredients[lineKey(line, index)])}
                      onChange={e => setCheckedIngredients(current => ({ ...current, [lineKey(line, index)]: e.target.checked }))} />
                    <IngredientIcon ingredientId={selected.ingredientId} />
                    <span>{(() => {
                      const result=calculateQuantity(selected, Number(portions) || recipe.servings || 4, recipe.servings, recipe);
                      const profile=profileFor(selected,recipe);
                      const shown=kitchenMeasure(result.practical, selected.unit, profile, contentLanguage || "sv");
                      const quantity=selected.quantityMode === "Ingen" || selected.quantity === "" ? "" :
                        `${quantityUncertain(selected) ? "ca " : ""}${shown.amount}`;
                      return <>{cookingIngredientLine({...selected, quantity, numericQuantity:result.practical, unit:shown.unit,
                        note: contentLanguage === "es" && selected.quantityReference?.noteEs ? selected.quantityReference.noteEs : selected.note }, contentLanguage)}
                        {selected.packageSizeUnknown && <small className="quantity-guidance">
                          {contentLanguage === "es" ? "Tamaño del envase sin indicar." : "Förpackningsstorlek saknas."}
                        </small>}
                        {shown.referenceWeightG != null && <span> ({formatQuantity(shown.referenceWeightG, contentLanguage || "sv")} g)</span>}
                        {selected.ingredientId === "40" && result.practical % 1 !== 0 &&
                          <small className="quantity-guidance">{contentLanguage === "es" ? "Bate el huevo y usa la parte indicada." : "Vispa upp ägget och använd angiven del."}</small>}</>;
                    })()}</span></label>
                  </li>
                );
              },
            )}
          </ul>
        </section>
        {hasHousehold && plan && <details className="paper">
          <summary>{t("Hushållets egna ingredienser")}</summary>
          <p>{t("Dessa mängder gäller bara hushållet och ändras inte med portionsantalet.")}</p>
          {(plan.privateIngredients?.[recipe.id] || []).map(line => <p key={line.id}>
            {line.quantity} {line.unit} {line.name}{" "}
            <button type="button" className="secondary" disabled={saving}
              onClick={() => save({ type: "privateIngredient", operation: "remove", recipeId: recipe.id, id: line.id })}>{t("Ta bort")}</button>
          </p>)}
          <form onSubmit={async e => {
            e.preventDefault();
            await save({ type: "privateIngredient", operation: "add", recipeId: recipe.id,
              name: privateName, quantity: Number(privateAmount.replace(",", ".")), unit: privateUnit });
            setPrivateName("");
          }}>
            <label>{t("Ingrediens")}<input value={privateName} required maxLength={100} onChange={e => setPrivateName(e.target.value)} /></label>
            <label>{t("Mängd")}<input value={privateAmount} required inputMode="decimal" onChange={e => setPrivateAmount(e.target.value)} /></label>
            <label>{t("Enhet")}<select value={privateUnit} onChange={e => setPrivateUnit(e.target.value)}>
              {["g", "kg", "dl", "ml", "msk", "tsk", "krm", "st", "burk", "påse", "paket"].map(u => <option key={u}>{u}</option>)}
            </select></label>
            <button disabled={saving || !privateName.trim()}>{t("Lägg till")}</button>
          </form>
        </details>}
        </div>
        <div className="cooking-recipe-instructions">
          <section className="paper">
            <div className="cooking-instruction-heading">
              <h2>{t("Tillagning")}</h2>
              {recipe.cardRecipe &&
                recipe.cardRecipe.trim() !== recipe.recipe?.trim() && (
                  <div
                    className="cooking-version"
                    role="group"
                    aria-label={t("Receptversion")}
                  >
                    {[
                      ["full", "Utförlig"],
                      ["short", "Kort"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={version === value ? "active" : ""}
                        onClick={() => {
                          setVersion(value);
                          localStorage.setItem("matrik.cookingVersion", value);
                        }}
                      >
                        {t(label)}
                      </button>
                    ))}
                  </div>
                )}
            </div>
            {before.map((paragraph, index) => (
              <p key={`before-${index}`}>{paragraph}</p>
            ))}
            {steps.length > 1 ? (
              <ol className="cooking-steps">
                {steps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            ) : steps.length === 1 ? (
              <p className="cooking-single-step">{steps[0]}</p>
            ) : (
              <p>{t("Inga tillagningsinstruktioner finns ännu.")}</p>
            )}
            {after.map((paragraph, index) => (
              <p key={`after-${index}`}>{paragraph}</p>
            ))}
            {recipe.preparations?.length > 0 && (
              <>
                <h3>{t("Förberedelser")}</h3>
                <ul>
                  {recipe.preparations
                    .filter((item) => item.active !== false && item.instruction)
                    .map((item, index) => (
                      <li key={item.id || index}>{catalogText(item.instruction, contentLanguage)}</li>
                    ))}
                </ul>
              </>
            )}
          </section>
          {detailPanel === "notes" && (
            <div className="cooking-detail-backdrop" onClick={closeDetailPanel}>
              <section
                className="paper cooking-detail-panel"
                role="dialog"
                aria-modal="true"
                aria-label={t("Anteckningar")}
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  autoFocus
                  type="button"
                  className="secondary cooking-detail-close"
                  onClick={closeDetailPanel}
                >{t("Stäng")}</button>
                <h2>{t("Egna anteckningar")}</h2>
                {error && (
                  <p className="notice" role="alert">
                    {error}
                  </p>
                )}
                <label className="field">
                  <span>{t("Permanent receptanteckning")}</span>
                  <textarea
                    rows="3"
                    maxLength="2000"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    saving ||
                    !plan ||
                    note === (plan.recipeNotes?.[recipe.id] || "")
                  }
                  onClick={() =>
                    save({
                      type: "recipeNote",
                      recipeId: recipe.id,
                      text: note,
                    })
                  }
                >{t("Spara anteckning")}</button>
                {entries.filter((entry) => entry.comment).length > 0 && (
                  <>
                    <h3>{t("Kommentarer till måltider")}</h3>
                    <ul>
                      {entries
                        .filter((entry) => entry.comment)
                        .map((entry) => (
                          <li key={entry.id}>
                            {swedishDate.format(
                              new Date(`${entry.date}T12:00:00`),
                            )}
                            : {entry.comment}
                          </li>
                        ))}
                    </ul>
                  </>
                )}
                <h3>{t("Erfarenheter av rätten")}</h3>
                {experiences.length ? (
                  <ul>
                    {experiences.map((item) => (
                      <li key={item.id}>
                        {swedishDate.format(new Date(`${item.date}T12:00:00`))}:{" "}
                        {item.text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t("Inga erfarenheter registrerade ännu.")}</p>
                )}
                {entries.length > 0 && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (experience.trim())
                        save({
                          type: "experience",
                          id: entries[0].id,
                          text: experience.trim(),
                        });
                    }}
                  >
                    <label className="field">
                      <span>{t("Ny erfarenhet")}</span>
                      <textarea
                        rows="2"
                        maxLength="2000"
                        value={experience}
                        onChange={(event) => setExperience(event.target.value)}
                      />
                    </label>
                    <button
                      className="secondary"
                      disabled={saving || !experience.trim()}
                    >{t("Spara erfarenhet")}</button>
                  </form>
                )}
              </section>
            </div>
          )}
          {detailPanel === "ratings" && (
            <div className="cooking-detail-backdrop" onClick={closeDetailPanel}>
              <section
                className="paper personal-ratings cooking-detail-panel"
                role="dialog"
                aria-modal="true"
                aria-label={t("Omdömen")}
                onClick={(event) => event.stopPropagation()}
                aria-labelledby="personal-ratings-heading"
              >
                <button
                  autoFocus
                  type="button"
                  className="secondary cooking-detail-close"
                  onClick={closeDetailPanel}
                >{t("Stäng")}</button>
                <h2 id="personal-ratings-heading">{t("Personliga omdömen")}</h2>
                {activePeople.length ? (
                  activePeople.map((person) => {
                    const rating = ratingFor(person.id);
                    const comment =
                      ratingComments[person.id] ?? rating?.comment ?? "";
                    return (
                      <div className="personal-rating" key={person.id}>
                        <div className="personal-rating-main">
                          <strong>{person.name}</strong>
                          <div
                            className="personal-rating-stars"
                            role="group"
                            aria-label={`${t("Betyg för")} ${person.name}`}
                          >
                            {[1, 2, 3, 4, 5].map((stars) => (
                              <button
                                key={stars}
                                type="button"
                                className={
                                  rating?.stars >= stars ? "selected" : ""
                                }
                                disabled={saving}
                                aria-label={`${stars} ${t("av 5 stjärnor för")} ${person.name}`}
                                aria-pressed={rating?.stars === stars}
                                onClick={() =>
                                  void save({
                                    type: "rating",
                                    personId: person.id,
                                    recipeId: recipe.id,
                                    stars,
                                    comment,
                                  })
                                }
                              >
                                {rating?.stars >= stars ? "★" : "☆"}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="personal-rating-meta">
                          {rating ? (
                            <span>
                              {swedishDate.format(new Date(rating.updatedAt))}
                            </span>
                          ) : (
                            <span>{t("Ej betygsatt")}</span>
                          )}
                          {rating && (
                            <button
                              type="button"
                              className="text-action"
                              disabled={saving}
                              onClick={() =>
                                void save({
                                  type: "rating",
                                  personId: person.id,
                                  recipeId: recipe.id,
                                  stars: null,
                                  comment: "",
                                })
                              }
                            >{t("Ta bort omdöme")}</button>
                          )}
                        </div>
                        <details className="personal-rating-comment">
                          <summary>
                            {rating?.comment
                              ? t("Redigera kommentar")
                              : t("Lägg till kommentar")}
                          </summary>
                          <label className="field">
                            <span>{t("Kommentar från")} {person.name}</span>
                            <textarea
                              rows="2"
                              maxLength="2000"
                              value={comment}
                              onChange={(event) =>
                                setRatingComments((current) => ({
                                  ...current,
                                  [person.id]: event.target.value,
                                }))
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="secondary"
                            disabled={
                              saving || !rating || comment === rating.comment
                            }
                            onClick={() =>
                              void save({
                                type: "rating",
                                personId: person.id,
                                recipeId: recipe.id,
                                stars: rating.stars,
                                comment,
                              })
                            }
                          >{t("Spara kommentar")}</button>
                        </details>
                      </div>
                    );
                  })
                ) : (
                  <p>{t("Lägg till personer under Inställningar för att ge omdömen.")}</p>
                )}
                {archivedRatings.length > 0 && (
                  <details className="personal-rating-archived">
                    <summary>{t("Arkiverade personers omdömen")}</summary>
                    {archivedRatings.map((rating) => (
                      <p key={rating.personId}>
                        <strong>
                          {(plan.people || []).find(
                            (person) => person.id === rating.personId,
                          )?.name || t("Okänd person")}
                        </strong>{" "}
                        · {"★".repeat(rating.stars)}
                        {"☆".repeat(5 - rating.stars)}
                        {rating.comment ? ` · ${rating.comment}` : ""}
                      </p>
                    ))}
                  </details>
                )}
              </section>
            </div>
          )}
          {onAdmin && <button
            type="button"
            className="cooking-admin-link icon-action"
            onClick={onAdmin}
          >{t("Redigera grundrecept och kort i administration")}<ArrowRight size={18} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <RecipeImageLightbox image={fullImage} onClose={closeImage} />
    </article>
  );
}
