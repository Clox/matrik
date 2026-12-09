export const recipeImageUrl = (recipe, size = "display") => {
  const id = typeof recipe === "string" ? recipe : recipe.id;
  const params = new URLSearchParams({ size });
  if (typeof recipe !== "string" && (recipe.webImageId || recipe.imageId)) {
    params.set("image", recipe.webImageId || recipe.imageId);
    params.set("v", recipe.webImageId || recipe.imageId);
  }
  return `/api/recipes/${encodeURIComponent(id)}/image?${params}`;
};

export const defaultImageFocus = { x: 50, y: 20, zoom: 1 };

export function displayImageStyle(focus) {
  const { x, y, zoom } = focus || defaultImageFocus;
  return {
    objectPosition: `${x}% ${y}%`,
    transformOrigin: `${x}% ${y}%`,
    transform: `scale(${zoom})`,
  };
}
