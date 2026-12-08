import { t } from "./language.jsx";
import React from "react";
import {
  canToggleIngredient,
  effectivePurchaseMode,
  formatAmount,
  ingredientOptions,
  lineKey,
  scaledAmount,
  selectedIngredient,
} from "../shared/shopping-list.js";
import { grammaticalUnit } from "../shared/ingredient-label.js";
import { displayIngredientEntries } from "../shared/ingredient-order.js";

function selected(entry, recipe, line, index) {
  const choice = entry.choices?.[lineKey(line, index)];
  return (
    (canToggleIngredient(recipe, line) ? choice?.included : undefined) ??
    line.required
  );
}

export default function MealChoices({ entry, recipe, updateChoice, defaultOpen = false }) {
  return (
    <details className="weekly-choices" open={defaultOpen}>
      <summary className="meal-summary">
        <span className="meal-summary-heading">
          <span className="meal-summary-title">{t("Ingredienser och val")}</span>
          <span className="meal-summary-count">
            {recipe.ingredients.length}{t("rader")}</span>
        </span>
      </summary>
      <div className="weekly-ingredient-list">
        {displayIngredientEntries(recipe.ingredients).map(({ line, index }) => {
          const key = lineKey(line, index),
            options = ingredientOptions(line),
            choice = entry.choices?.[key],
            included = selected(entry, recipe, line, index),
            chosen = selectedIngredient(line, choice);
          const canToggle = canToggleIngredient(recipe, line);
          return (
            <div className="weekly-ingredient" key={key}>
              <label className="weekly-ingredient-main">
                <input
                  type="checkbox"
                  checked={Boolean(included)}
                  disabled={!canToggle}
                  onChange={(event) =>
                    updateChoice(index, {
                      included: event.target.checked,
                    })
                  }
                />
                <span>
                  <strong>{chosen.name}</strong>
                  <small>
                    {effectivePurchaseMode(line) === "Kontrollera hemma" ? (
                      "Kontrollera hemma · mängd efter behov"
                    ) : effectivePurchaseMode(line) === "Utelämna" ? (
                      "Ej på inköpslistan"
                    ) : (
                      <>
                        {formatAmount(
                          scaledAmount(
                            chosen,
                            Number(entry.servings),
                            recipe.servings,
                          ),
                        )}{" "}
                        {grammaticalUnit(
                          chosen.unit,
                          scaledAmount(
                            chosen,
                            Number(entry.servings),
                            recipe.servings,
                          ),
                        )}
                      </>
                    )}
                    {!line.required
                      ? " · valfri"
                      : line.canExclude
                        ? " · kan väljas bort"
                        : ""}
                  </small>
                </span>
              </label>
              {options.length > 1 && (
                <label className="weekly-option">
                  <span>{t("Välj vara")}</span>
                  <select
                    value={chosen.ingredientId}
                    disabled={!included}
                    onChange={(event) =>
                      updateChoice(index, {
                        ingredientId: event.target.value,
                      })
                    }
                  >
                    {options.map((option) => (
                      <option
                        key={option.ingredientId}
                        value={option.ingredientId}
                      >
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {chosen.preparation && (
                <small className="weekly-hint">{chosen.preparation}</small>
              )}
              {line.purchaseNote && (
                <small className="weekly-hint">{line.purchaseNote}</small>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}
