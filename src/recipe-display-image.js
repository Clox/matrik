export const recipeImageUrl = (id) =>
  `/api/recipes/${encodeURIComponent(id)}/image`;

export const defaultImageFocus = { x: 50, y: 20, zoom: 1 };

export function displayImageStyle(focus) {
  const { x, y, zoom } = focus || defaultImageFocus;
  return {
    objectPosition: `${x}% ${y}%`,
    transformOrigin: `${x}% ${y}%`,
    transform: `scale(${zoom})`,
  };
}
