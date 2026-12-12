const DEVELOPMENT = import.meta.env?.DEV === true;
const DATABASE = DEVELOPMENT ? "matrik-dev-offline-v1" : "matrik-offline-v1";
const DATA_CACHE_PREFIX = DEVELOPMENT ? "matrik-dev-data-" : "matrik-data-";
const IMAGE_CACHE_PREFIX = DEVELOPMENT ? "matrik-dev-images-" : "matrik-images-";
const STORE = "responses";
import { householdContext, mealPlanUrl } from "./household-context.js";
const PENDING_ACTIONS = "/local/pending-meal-actions";
const CACHEABLE = new Set([
  "/api/status",
  "/api/catalog",
]);

function pendingKey() {
  const { accountId, householdId } = householdContext();
  if (!accountId || !householdId) throw new Error("Välj ett hushåll först.");
  return `${PENDING_ACTIONS}/${accountId}/${householdId}`;
}
function cacheable(url) {
  return CACHEABLE.has(url) ||
    url === PENDING_ACTIONS ||
    /^\/api\/households\/[0-9a-f-]+\/meal-plan\?account=[0-9a-f-]+$/.test(url) ||
    url.startsWith(`${PENDING_ACTIONS}/`);
}

export async function inspectLegacyPendingChanges() {
  const pending = await operation(PENDING_ACTIONS, "readonly");
  const checks = localStorage.getItem("matrik.pendingMealChecks");
  let checkCount = 0;
  if (checks) {
    const parsed = JSON.parse(checks);
    checkCount = Array.isArray(parsed?.actions) ? parsed.actions.length : 0;
  }
  return (Array.isArray(pending?.actions) ? pending.actions.length : 0) + checkCount;
}

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function operation(url, mode, value) {
  if (!cacheable(url) || typeof indexedDB === "undefined") return null;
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
export async function saveCatalogSnapshot(value) {
  await saveOfflineData("/api/catalog", value);
  // Keep the worker's network-fallback copy aligned with confirmed admin saves.
  // Otherwise it can overwrite a newer IndexedDB snapshot after an offline start.
  if (typeof caches === "undefined") return;
  try {
    for (const name of await caches.keys())
      if (name.startsWith(DATA_CACHE_PREFIX))
        await (await caches.open(name)).put("/api/catalog", Response.json(value));
  } catch { /* Offline persistence is best effort when storage is full. */ }
}
export const readPendingActions = () => readOfflineData(pendingKey());
export async function inspectPendingActionsForLogout() {
  if (typeof indexedDB === "undefined") return null;
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      request.onsuccess = () => resolve({ actions: request.result
        .filter((item) => Array.isArray(item?.actions))
        .flatMap((item) => item.actions) });
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
export const savePendingActions = async (value) => {
  if (typeof indexedDB === "undefined")
    throw new Error("Beständig lokal lagring saknas.");
  return operation(pendingKey(), "readwrite", value);
};
export async function purgeHouseholdOfflineData(accountId, householdId) {
  const planKey = `/api/households/${householdId}/meal-plan?account=${accountId}`;
  const queueKey = `${PENDING_ACTIONS}/${accountId}/${householdId}`;
  if (typeof indexedDB !== "undefined") {
    const db = await database();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(planKey);
        tx.objectStore(STORE).delete(queueKey);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  if ("caches" in window) {
    for (const name of await caches.keys())
      if (name.startsWith(DATA_CACHE_PREFIX))
        await (await caches.open(name)).delete(planKey);
  }
  localStorage.removeItem(`matrik.pendingMealChecks:${accountId}:${householdId}`);
}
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
        if (key.startsWith(DATA_CACHE_PREFIX) || key.startsWith(IMAGE_CACHE_PREFIX))
          await caches.delete(key);
  } catch (error) {
    failure ||= error;
  }
  if (failure) throw failure;
  for (const key of Object.keys(localStorage))
    if (key.startsWith("matrik.pendingMealChecks")) localStorage.removeItem(key);
  localStorage.removeItem("matrik.lastServerSync");
  for (const key of Object.keys(localStorage))
    if (key.startsWith("matrik.weekPlan")) localStorage.removeItem(key);
}
