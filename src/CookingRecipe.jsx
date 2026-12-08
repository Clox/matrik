import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Pencil } from "lucide-react";
import { displayIngredientEntries } from "../shared/ingredient-order.js";
import { ingredientListLine } from "../shared/ingredient-label.js";
import { scaledQuantity } from "../shared/cards.js";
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

const swedishDate = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default function CookingRecipe({
  recipe,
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
}) {
  const hasHousehold = Boolean(householdContext().householdId);
  const [plan, setPlan] = useState(null);
  const [note, setNote] = useState("");
  const [experience, setExperience] = useState("");
  const [ratingComments, setRatingComments] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [fullImage, setFullImage] = useState(null);
  const [editingImage, setEditingImage] = useState(false);
  const [imageFocus, setImageFocus] = useState(recipe.webImageFocus || defaultImageFocus);
  const [imageSize, setImageSize] = useState(null);
  const [imageSaving, setImageSaving] = useState(false);
  const imageFrame = useRef(null);
  const drag = useRef(null);
  const imageScroll = useRef(null);
  useEffect(() => {
    setEditingImage(false);
    setImageFocus(recipe.webImageFocus || defaultImageFocus);
    setImageSize(null);
  }, [recipe.id, recipe.webImageFocus]);
  const imageBounds = imageFrame.current?.getBoundingClientRect();
  const maxImageZoom = imageSize && imageBounds
    ? Math.max(1, Math.min(2.5, imageSize.width / imageBounds.width, imageSize.height / imageBounds.height))
    : 1;
  const saveImageFocus = async () => {
    setImageSaving(true);
    try { await onSaveImageFocus({ ...imageFocus, zoom: Math.min(imageFocus.zoom, maxImageZoom) }); setEditingImage(false); }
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
      ? recipe.cardRecipe
      : recipe.recipe;
  const cost = recipeCost(
    recipe,
    Number(portions),
    prices,
    plannedMeal?.choices || null,
    priceMeasures,
  );
  const { before, steps, after } = instructionParts(instructions);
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
          ? { src: recipeImageUrl(recipe, "original"), name: recipe.name }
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
      name: recipe.name,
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
          "Ändringen kunde inte sparas lokalt. Kontrollera synkroniseringsstatus.",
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
        <button
          type="button"
          className={`secondary cooking-recipe-back ${backToCatalog ? "cooking-recipe-back-to-catalog" : ""}`}
          onClick={onBack}
        >
          <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        {hasHousehold && <button type="button" className="primary cooking-plan-mobile" onClick={onPlan}>
          + Lägg till i måltidsplan
        </button>}
      </div>
      <header className={`cooking-recipe-hero${editingImage ? " is-editing" : ""}`} ref={imageFrame}>
        <button
          type="button"
          className="cooking-hero-photo"
          aria-label={`Visa bild för ${recipe.name} i helskärm`}
          onClick={() => { if (!editingImage) openImage(); }}
          onPointerDown={(event) => { if (!editingImage) return; event.preventDefault(); drag.current = { x: event.clientX, y: event.clientY, focus: imageFocus }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={(event) => { if (!drag.current || !editingImage) return; const rect = imageFrame.current?.getBoundingClientRect(); if (!rect) return; setImageFocus({ ...drag.current.focus, x: Math.max(0, Math.min(100, drag.current.focus.x - (event.clientX - drag.current.x) * 100 / rect.width)), y: Math.max(0, Math.min(100, drag.current.focus.y - (event.clientY - drag.current.y) * 100 / rect.height)) }); }}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
        >
          <img
            src={recipeImageUrl(recipe, editingImage ? "original" : "display")}
            alt=""
            style={displayImageStyle(editingImage ? imageFocus : recipe.webImageFocus)}
            onLoad={(event) => { if (editingImage) setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }); }}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </button>
        {onSaveImageFocus && !editingImage && <button type="button" className="cooking-image-edit" aria-label="Redigera bildfokus" onClick={() => { setImageFocus(recipe.webImageFocus || defaultImageFocus); setEditingImage(true); }}><Pencil size={17} aria-hidden="true" /></button>}
      </header>
      {editingImage && <div className="cooking-image-editor">
        <label>Zoom · {Math.round(imageFocus.zoom * 100)} %<input type="range" min="1" max={maxImageZoom} step="0.01" value={Math.min(imageFocus.zoom, maxImageZoom)} onChange={(event) => setImageFocus((current) => ({ ...current, zoom: Number(event.target.value) }))} /></label>
        <div className="meal-actions"><button type="button" className="primary" disabled={imageSaving} onClick={() => void saveImageFocus()}>Spara</button><button type="button" className="secondary" disabled={imageSaving} onClick={() => { setEditingImage(false); setImageFocus(recipe.webImageFocus || defaultImageFocus); }}>Avbryt</button></div>
      </div>}
      <div className="cooking-recipe-heading">
        <p className="eyebrow">Recept · {recipe.id}</p>
        <div className="cooking-heading-row"><h1>{recipe.name}</h1>{hasHousehold && <button type="button" className="primary cooking-plan-desktop" onClick={onPlan}>+ Lägg till i måltidsplan</button>}</div>
        {recipe.totalTime ? <p>{recipe.totalTime} min</p> : null}
      </div>
      {hasHousehold && <div className="cooking-recipe-shortcuts">
        <button
          type="button"
          className="paper"
          onClick={() => openDetailPanel("notes")}
        >
          <strong>Anteckningar</strong>
          {notePreview.length ? (
            <>
              <span className="cooking-shortcut-preview">{notePreview[0]}</span>
              {notePreview.length > 1 && (
                <small>Även erfarenheter av rätten</small>
              )}
            </>
          ) : (
            <span>Lägg till anteckning</span>
          )}
        </button>
        <button
          type="button"
          className="paper"
          onClick={() => openDetailPanel("ratings")}
        >
          <strong>Omdömen</strong>
          {averageRating ? (
            <span
              aria-label={`${averageRating} av 5 stjärnor från ${activeRatings.length} personer`}
            >
              ★ {averageRating} · {activeRatings.length}{" "}
              {activeRatings.length === 1 ? "person" : "personer"}
            </span>
          ) : (
            <span>Inga omdömen ännu</span>
          )}
        </button>
      </div>}
      <div className="cooking-recipe-content">
        <section className="paper">
          <h2>Ingredienser</h2>
          <div className="cooking-portions" aria-label="Antal portioner">
            <button
              type="button"
              className="secondary"
              disabled={Number(portions) <= 1}
              onClick={() => setPortions(Math.max(1, Number(portions) - 1))}
            >
              −
            </button>
            <input
              aria-label="Portioner"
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
              disabled={Number(portions) >= 100}
              onClick={() => setPortions(Math.min(100, Number(portions) + 1))}
            >
              +
            </button>
            <span>portioner</span>
          </div>
          {(!Number.isInteger(Number(portions)) ||
            Number(portions) < 1 ||
            Number(portions) > 100) && (
            <p role="alert">Ange 1–100 hela portioner.</p>
          )}
          {cost && (
            <div className="recipe-cost" aria-live="polite">
              {cost.complete ? (
                <>
                  <strong>
                    Ca {roundedKronor(cost.perPortion)} kr/portion
                  </strong>
                  <span>
                    Ca {roundedKronor(cost.known)} kr för {cost.servings}{" "}
                    portioner
                  </span>
                </>
              ) : (
                <>
                  <strong>
                    Känt delbelopp: ca {roundedKronor(cost.known)} kr
                  </strong>
                  <span>
                    Fullständig kostnad saknas för {cost.gaps.length}{" "}
                    ingredienser.
                  </span>
                </>
              )}
            </div>
          )}
          <ul className="cooking-ingredients">
            {displayIngredientEntries(recipe.ingredients || []).map(
              ({ line, index }) => {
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
                  <li key={`${line.ingredientId}-${index}`}>
                    {ingredientListLine({
                      ...selected,
                      quantity: scaledQuantity(
                        selected,
                        Number(portions) || recipe.servings || 4,
                        recipe.servings,
                      ),
                    })}
                  </li>
                );
              },
            )}
          </ul>
        </section>
        <div className="cooking-recipe-instructions">
          <section className="paper">
            <div className="cooking-instruction-heading">
              <h2>Tillagning</h2>
              {recipe.cardRecipe &&
                recipe.cardRecipe.trim() !== recipe.recipe?.trim() && (
                  <div
                    className="cooking-version"
                    role="group"
                    aria-label="Receptversion"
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
                        {label}
                      </button>
                    ))}
                  </div>
                )}
            </div>
            {Number(portions) !== Number(recipe.servings || 4) && (
              <p className="cooking-base-note">
                Mängder i tillagningstexten utgår från {recipe.servings || 4}{" "}
                portioner.
              </p>
            )}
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
              <p>Inga tillagningsinstruktioner finns ännu.</p>
            )}
            {after.map((paragraph, index) => (
              <p key={`after-${index}`}>{paragraph}</p>
            ))}
            {recipe.preparations?.length > 0 && (
              <>
                <h3>Förberedelser</h3>
                <ul>
                  {recipe.preparations
                    .filter((item) => item.active !== false && item.instruction)
                    .map((item, index) => (
                      <li key={item.id || index}>{item.instruction}</li>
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
                aria-label="Anteckningar"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  autoFocus
                  type="button"
                  className="secondary cooking-detail-close"
                  onClick={closeDetailPanel}
                >
                  Stäng
                </button>
                <h2>Egna anteckningar</h2>
                {error && (
                  <p className="notice" role="alert">
                    {error}
                  </p>
                )}
                <label className="field">
                  <span>Permanent receptanteckning</span>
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
                >
                  Spara anteckning
                </button>
                {entries.filter((entry) => entry.comment).length > 0 && (
                  <>
                    <h3>Kommentarer till måltider</h3>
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
                <h3>Erfarenheter av rätten</h3>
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
                  <p>Inga erfarenheter registrerade ännu.</p>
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
                      <span>Ny erfarenhet</span>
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
                    >
                      Spara erfarenhet
                    </button>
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
                aria-label="Omdömen"
                onClick={(event) => event.stopPropagation()}
                aria-labelledby="personal-ratings-heading"
              >
                <button
                  autoFocus
                  type="button"
                  className="secondary cooking-detail-close"
                  onClick={closeDetailPanel}
                >
                  Stäng
                </button>
                <h2 id="personal-ratings-heading">Personliga omdömen</h2>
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
                            aria-label={`Betyg för ${person.name}`}
                          >
                            {[1, 2, 3, 4, 5].map((stars) => (
                              <button
                                key={stars}
                                type="button"
                                className={
                                  rating?.stars >= stars ? "selected" : ""
                                }
                                disabled={saving}
                                aria-label={`${stars} av 5 stjärnor för ${person.name}`}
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
                            <span>Ej betygsatt</span>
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
                            >
                              Ta bort omdöme
                            </button>
                          )}
                        </div>
                        <details className="personal-rating-comment">
                          <summary>
                            {rating?.comment
                              ? "Redigera kommentar"
                              : "Lägg till kommentar"}
                          </summary>
                          <label className="field">
                            <span>Kommentar från {person.name}</span>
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
                          >
                            Spara kommentar
                          </button>
                        </details>
                      </div>
                    );
                  })
                ) : (
                  <p>
                    Lägg till personer under Inställningar för att ge omdömen.
                  </p>
                )}
                {archivedRatings.length > 0 && (
                  <details className="personal-rating-archived">
                    <summary>Arkiverade personers omdömen</summary>
                    {archivedRatings.map((rating) => (
                      <p key={rating.personId}>
                        <strong>
                          {(plan.people || []).find(
                            (person) => person.id === rating.personId,
                          )?.name || "Okänd person"}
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
          >
            Redigera grundrecept och kort i administration <ArrowRight size={18} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <RecipeImageLightbox image={fullImage} onClose={closeImage} />
    </article>
  );
}
