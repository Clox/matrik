let currentPlan = null;

export function publishMealPlan(plan) {
  currentPlan = plan;
  window.dispatchEvent(
    new CustomEvent("matrik:plan-changed", { detail: plan }),
  );
}

export function currentMealPlan() {
  return currentPlan;
}

export function sendMealAction(action, success = "") {
  return new Promise((resolve) => {
    const detail = { action, success, resolve, handled: false };
    window.dispatchEvent(new CustomEvent("matrik:meal-action", { detail }));
    if (!detail.handled) resolve(false);
  });
}
