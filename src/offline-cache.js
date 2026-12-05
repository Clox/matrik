import { recipeImageUrl } from "./recipe-display-image.js";

export async function registerOfflineWorker() {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    if (navigator.storage?.persist) void navigator.storage.persist().catch(() => {});
  } catch (error) {
    console.warn("Offlinecache kunde inte starta:", error);
  }
}

export function warmRecipeImages(recipes) {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  const warm = async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.onLine) return;
    const estimate = await navigator.storage?.estimate?.().catch(() => null);
    if (estimate?.quota && estimate.usage / estimate.quota > 0.8) return;
    const urls = recipes
      .filter((recipe) => recipe.imageId)
      .flatMap((recipe) => [
        recipeImageUrl(recipe, "thumb"),
        recipeImageUrl(recipe, "display"),
      ]);
    let index = 0;
    const worker = async () => {
      while (index < urls.length) {
        const url = urls[index++];
        try {
          const response = await fetch(url);
          if (!response.ok) continue;
          await response.arrayBuffer();
        } catch {
          return;
        }
      }
    };
    await Promise.all([worker(), worker()]);
  };
  if ("requestIdleCallback" in window)
    window.requestIdleCallback(() => void warm(), { timeout: 5000 });
  else setTimeout(() => void warm(), 2000);
}
