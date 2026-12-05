const DATABASE = "matrik-offline-v1";
const STORE = "responses";
const CACHEABLE = new Set(["/api/status", "/api/catalog", "/api/meal-plan"]);

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function operation(url, mode, value) {
  if (!CACHEABLE.has(url) || typeof indexedDB === "undefined") return null;
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request =
        mode === "readonly"
          ? transaction.objectStore(STORE).get(url)
          : transaction.objectStore(STORE).put(value, url);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const readOfflineData = (url) =>
  operation(url, "readonly").catch(() => null);
export const saveOfflineData = (url, value) =>
  operation(url, "readwrite", value).catch(() => null);
export async function clearOfflineData() {
  localStorage.removeItem("matrik.pendingMealChecks");
  localStorage.removeItem("matrik.lastServerSync");
  if (typeof indexedDB !== "undefined")
    await new Promise((resolve) => {
      const request = indexedDB.deleteDatabase(DATABASE);
      request.onsuccess = resolve;
      request.onerror = resolve;
      request.onblocked = resolve;
    });
  if ("caches" in window)
    for (const key of await caches.keys())
      if (key.startsWith("matrik-data-") || key.startsWith("matrik-images-"))
        await caches.delete(key);
}
