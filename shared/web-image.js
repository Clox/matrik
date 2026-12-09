export const defaultWebImageFocus = { x: 50, y: 20, zoom: 1 };

// App image identity is the original file, independent of print variant selection.
export function webImageOptions(recipe) {
  const options = new Map();
  for (const variant of recipe.imageVariants || []) {
    if (variant.fileId && !options.has(variant.fileId))
      options.set(variant.fileId, { ...variant, imageId: variant.fileId, variantId: variant.id });
  }
  if (recipe.imageId && !options.has(recipe.imageId))
    options.set(recipe.imageId, { imageId: recipe.imageId, variantId: "base", description: "" });
  return [...options.values()];
}

export function webImageState(recipe, stored) {
  const options = webImageOptions(recipe);
  const images = stored?.version === 2 ? { ...stored.images } : {};
  // Legacy focus belongs to the image used before the app acquired its own selection.
  if (stored && stored.version !== 2 && recipe.imageId)
    images[recipe.imageId] = { x: stored.x, y: stored.y, zoom: stored.zoom };
  const selectedImageId = options.some((item) => item.imageId === stored?.selectedImageId)
    ? stored.selectedImageId : recipe.imageId || options[0]?.imageId || "";
  return { selectedImageId, images };
}

export function webImageFields(recipe, stored) {
  const state = webImageState(recipe, stored);
  return {
    webImageId: state.selectedImageId,
    webImageFocus: state.images[state.selectedImageId] || null,
    webImageSettings: state.images,
  };
}

// CSS object-fit: cover scales with the larger axis, so 1:1 is its inverse.
export function maxWebImageZoom(size, bounds) {
  if (!size?.width || !size?.height || !bounds?.width || !bounds?.height) return 1;
  return Math.max(1, Math.min(2.5, size.width / bounds.width, size.height / bounds.height));
}
