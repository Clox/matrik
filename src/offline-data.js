const DATABASE = "matrik-offline-v1";
const STORE = "responses";
const PENDING_ACTIONS = "/local/pending-meal-actions";
const CACHEABLE = new Set([
  "/api/status",
  "/api/catalog",
  "/api/meal-plan",
  PENDING_ACTIONS,
]);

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
      request.onsuccess = () => {
        if (mode === "readonly") resolve(request.result ?? null);
      };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => {
        if (mode === "readwrite") resolve(value ?? null);
      };
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const readOfflineData = (url) =>
  operation(url, "readonly").catch(() => null);
export const saveOfflineData = (url, value) =>
  operation(url, "readwrite", value).catch(() => null);
export const readPendingActions = () => readOfflineData(PENDING_ACTIONS);
export const inspectPendingActionsForLogout = () =>
  operation(PENDING_ACTIONS, "readonly");
export const savePendingActions = async (value) => {
  if (typeof indexedDB === "undefined")
    throw new Error("Beständig lokal lagring saknas.");
  return operation(PENDING_ACTIONS, "readwrite", value);
};
export async function clearOfflineData() {
  let failure = null;
  if (typeof indexedDB !== "undefined") {
    try {
      const db = await database();
      try {
        await new Promise((resolve, reject) => {
          const transaction = db.transaction(STORE, "readwrite");
          transaction.objectStore(STORE).clear();
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }
    } catch (error) {
      failure = error;
    }
  }
  try {
    if ("caches" in window)
      for (const key of await caches.keys())
        if (key.startsWith("matrik-data-") || key.startsWith("matrik-images-"))
          await caches.delete(key);
  } catch (error) {
    failure ||= error;
  }
  if (failure) throw failure;
  localStorage.removeItem("matrik.pendingMealChecks");
  localStorage.removeItem("matrik.lastServerSync");
  for (const key of Object.keys(localStorage))
    if (key.startsWith("matrik.weekPlan")) localStorage.removeItem(key);
}
