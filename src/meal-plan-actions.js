import { householdContext } from "./household-context.js";
let currentPlan = null;
let currentScope = "";
const scope = () => JSON.stringify(householdContext());

export function publishMealPlan(plan) {
  currentPlan = plan;
  currentScope = scope();
  window.dispatchEvent(
    new CustomEvent("matrik:plan-changed", { detail: plan }),
  );
}

export function currentMealPlan() {
  return currentScope === scope() ? currentPlan : null;
}

export function sendMealAction(action, success = "") {
  return new Promise((resolve) => {
    const detail = { action, success, resolve, handled: false };
    window.dispatchEvent(new CustomEvent("matrik:meal-action", { detail }));
    if (!detail.handled) resolve(false);
  });
}
