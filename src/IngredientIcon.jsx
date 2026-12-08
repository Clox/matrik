import React, { useState } from "react";
import iconCatalog from "../shared/ingredient-icons.json";
import { ingredientIconUrl } from "../shared/ingredient-icons.js";

export default function IngredientIcon({ ingredientId, className = "" }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = ingredientIconUrl(ingredientId);
  const fallback = iconCatalog.assets.generic;
  const src = failedUrl === url ? fallback : url;
  return <img
    className={`ingredient-icon ${className}`.trim()}
    src={src}
    width="20"
    height="20"
    alt=""
    aria-hidden="true"
    loading="lazy"
    onError={(event) => { if (src === fallback) event.currentTarget.style.visibility = "hidden"; else setFailedUrl(src); }}
  />;
}
