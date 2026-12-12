export async function confirmedRelatedInstallation(navigator, origin, manifestPath = "/manifest.webmanifest") {
  if (!navigator.getInstalledRelatedApps) return false;
  try {
    const apps = await navigator.getInstalledRelatedApps();
    const manifest = new URL(manifestPath, origin).href;
    return apps.some((app) => app.platform === "webapp" && app.url && new URL(app.url, origin).href === manifest);
  } catch { return false; }
}

export async function requestBrowserInstallation(window) {
  const prompt = window.matrikInstallPrompt;
  if (!prompt) return "help";
  // The event can only be used once. Consume before awaiting so a second click
  // or a new beforeinstallprompt cannot reuse or erase the wrong event.
  window.matrikInstallPrompt = null;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    return choice?.outcome === "accepted" ? "accepted" : "dismissed";
  } catch { return "help"; }
}

export function installPlatform(navigator) {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ipad";
  if (/iPhone|iPod/.test(ua)) return "iphone";
  if (/Android/i.test(ua)) return "android";
  if (/Macintosh|Mac OS X/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return "mac";
  return "desktop";
}
