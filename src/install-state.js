const visitKey = "matrik.install.visits";
const preferenceKey = "matrik.install.preference";
const visitGap = 4 * 60 * 60 * 1000;
const pause = 30 * 24 * 60 * 60 * 1000;

export function installedMode() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true;
}

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
}

export function recordInstallVisit(now = Date.now()) {
  const prior = read(visitKey, { count: 0, last: 0 });
  const visits = now - prior.last >= visitGap
    ? { count: prior.count + 1, last: now }
    : prior;
  localStorage.setItem(visitKey, JSON.stringify(visits));
  return visits.count;
}

export function canRecommendInstall(now = Date.now()) {
  const visits = read(visitKey, { count: 0 });
  const choice = read(preferenceKey, {});
  return !installedMode() && visits.count >= 3 && !choice.never &&
    (!choice.snoozeUntil || choice.snoozeUntil <= now);
}

export function deferRecommendation(never = false, now = Date.now()) {
  localStorage.setItem(preferenceKey, JSON.stringify(never ? { never: true } : { snoozeUntil: now + pause }));
}
