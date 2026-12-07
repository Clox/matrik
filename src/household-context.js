let current = { accountId: null, householdId: null };

export function setHouseholdContext(accountId, householdId) {
  current = { accountId, householdId };
}

export function householdContext() { return current; }

export function mealPlanUrl() {
  if (!current.accountId || !current.householdId)
    throw new Error("Välj ett hushåll först.");
  return `/api/households/${encodeURIComponent(current.householdId)}/meal-plan?account=${encodeURIComponent(current.accountId)}`;
}

export function localQueueKey() {
  if (!current.accountId || !current.householdId)
    throw new Error("Välj ett hushåll först.");
  return `matrik.pendingMealChecks:${current.accountId}:${current.householdId}`;
}

export function preferredHouseholdKey(accountId) {
  return `matrik.activeHousehold:${accountId}`;
}
