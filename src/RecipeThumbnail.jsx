import React, { useState } from "react";
import { recipeImageUrl, displayImageStyle } from "./recipe-display-image.js";

function Thumbnail({ recipe, size, eager, refresh }) {
  const [attempt, setAttempt] = useState(0);
  const sizes = size === "thumb" ? ["thumb", "display"] : ["display", "thumb"];
  if (attempt >= sizes.length)
    return <span className="recipe-image-fallback" aria-hidden="true">{recipe.id.slice(-2)}</span>;
  const src = recipeImageUrl(recipe, sizes[attempt]) + (refresh ? `&refresh=${refresh}` : "");
  return <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async"
    style={displayImageStyle(recipe.webImageFocus)}
    onError={() => setAttempt(n => n + 1)} />;
}

export default function RecipeThumbnail({ recipe, size = "thumb", eager = false, refresh = 0 }) {
  return <Thumbnail key={`${recipe.id}:${recipe.webImageId || recipe.imageId}:${size}:${refresh}`}
    {...{ recipe, size, eager, refresh }} />;
}
