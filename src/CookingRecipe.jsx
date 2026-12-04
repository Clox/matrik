import React, { useEffect, useState } from "react";
import { displayIngredientEntries } from "../shared/ingredient-order.js";
import { ingredientListLine } from "../shared/ingredient-label.js";
import RecipeImageLightbox from "./RecipeImageLightbox.jsx";
import { displayImageStyle, recipeImageUrl } from "./recipe-display-image.js";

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
  backLabel = "← Alla rätter",
  onPlan,
  onAdmin,
}) {
  const [plan, setPlan] = useState(null);
  const [note, setNote] = useState("");
  const [experience, setExperience] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [fullImage, setFullImage] = useState(null);
  useEffect(() => {
    let active = true;
    json("/api/meal-plan")
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setNote(value.recipeNotes?.[recipe.id] || "");
      })
      .catch((failure) => {
        if (active) setError(failure.message);
      });
    return () => {
      active = false;
    };
  }, [recipe.id, json]);
  const entries =
    plan?.entries
      .filter((entry) => entry.recipeId === recipe.id)
      .sort((a, b) => b.date.localeCompare(a.date)) || [];
  const experiences =
    plan?.experiences?.filter((item) => item.recipeId === recipe.id) || [];
  const save = async (action) => {
    if (!plan) return;
    setSaving(true);
    setError("");
    try {
      const saved = await json("/api/meal-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-matrik-csrf": csrf },
        body: JSON.stringify({ revision: plan.revision, action }),
      });
      setPlan(saved);
      if (action.type === "experience") setExperience("");
    } catch (failure) {
      setError(failure.message);
      try {
        setPlan(await json("/api/meal-plan"));
      } catch {}
    } finally {
      setSaving(false);
    }
  };
  return (
    <article className="cooking-recipe">
      <div className="cooking-recipe-actions">
        <button type="button" className="secondary" onClick={onBack}>
          {backLabel}
        </button>
        <button type="button" className="primary" onClick={onPlan}>
          + Lägg till i måltidsplan
        </button>
      </div>
      <header className="cooking-recipe-hero">
        <button
          type="button"
          className="cooking-hero-photo"
          aria-label={`Visa bild för ${recipe.name} i helskärm`}
          onClick={() =>
            setFullImage({ src: recipeImageUrl(recipe.id), name: recipe.name })
          }
        >
          <img
            src={recipeImageUrl(recipe.id)}
            alt=""
            style={displayImageStyle(recipe.webImageFocus)}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </button>
        <div>
          <p className="eyebrow">Recept · {recipe.id}</p>
          <h1>{recipe.name}</h1>
          <p>
            {recipe.servings} portioner
            {recipe.totalTime ? ` · ${recipe.totalTime} min` : ""}
          </p>
        </div>
      </header>
      <div className="cooking-recipe-content">
        <section className="paper">
          <h2>Ingredienser</h2>
          <ul className="cooking-ingredients">
            {displayIngredientEntries(recipe.ingredients || []).map(
              ({ line, index }) => (
                <li key={`${line.ingredientId}-${index}`}>
                  {ingredientListLine(line)}
                </li>
              ),
            )}
          </ul>
        </section>
        <div className="cooking-recipe-instructions">
          <section className="paper">
            <h2>Tillagning</h2>
            <div className="cooking-recipe-text">
              {recipe.recipe || "Inga tillagningsinstruktioner finns ännu."}
            </div>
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
          <section className="paper">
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
                save({ type: "recipeNote", recipeId: recipe.id, text: note })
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
                        {swedishDate.format(new Date(`${entry.date}T12:00:00`))}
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
          <button
            type="button"
            className="cooking-admin-link"
            onClick={onAdmin}
          >
            Redigera grundrecept och kort i administration →
          </button>
        </div>
      </div>
      <RecipeImageLightbox
        image={fullImage}
        onClose={() => setFullImage(null)}
      />
    </article>
  );
}
