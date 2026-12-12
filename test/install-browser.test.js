import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { confirmedRelatedInstallation, installPlatform, requestBrowserInstallation } from "../src/install-browser.js";

test("tidig installationshändelse bevaras före React och används en gång vid direkt installation", async () => {
  const events = new Map();
  const window = { addEventListener: (name, fn) => events.set(name, fn) };
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const capture = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((item) => item[1]).find((item) => item.includes("beforeinstallprompt"));
  vm.runInNewContext(capture, { window });
  let prevented = false, prompted = 0;
  const event = { preventDefault: () => { prevented = true; }, prompt: () => { prompted++; }, userChoice: Promise.resolve({ outcome: "accepted" }) };
  events.get("beforeinstallprompt")(event);
  assert.equal(prevented, true);
  assert.equal(window.matrikInstallPrompt, event);
  const result = requestBrowserInstallation(window);
  assert.equal(prompted, 1, "native prompt must be invoked synchronously in the click");
  assert.equal(await result, "accepted");
  assert.equal(await requestBrowserInstallation(window), "help");
  assert.notEqual(window.matrikInstallationConfirmed, true, "acceptance alone is not installation confirmation");
  events.get("appinstalled")();
  assert.equal(window.matrikInstallationConfirmed, true);
});

test("avbruten installation, nytt event under dialogen och okänt tillstånd", async () => {
  const replacement = { prompt() {}, userChoice: Promise.resolve({ outcome: "accepted" }) };
  const window = {};
  window.matrikInstallPrompt = { prompt() { window.matrikInstallPrompt = replacement; }, userChoice: Promise.resolve({ outcome: "dismissed" }) };
  assert.equal(await requestBrowserInstallation(window), "dismissed");
  assert.equal(window.matrikInstallPrompt, replacement);
  assert.equal(await requestBrowserInstallation(window), "accepted");
  assert.equal(await requestBrowserInstallation(window), "help");
  window.matrikInstallPrompt = { prompt() { throw new Error("expired"); } };
  assert.equal(await requestBrowserInstallation(window), "help");
});

test("bara webbläsarbekräftad installation av samma Matrik räknas", async () => {
  const origin = "https://matrik.se";
  assert.equal(await confirmedRelatedInstallation({}, origin), false);
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => [] }, origin), false);
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => { throw Error(); } }, origin), false);
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => [{ platform: "webapp", url: "https://other.example/manifest.webmanifest" }] }, origin), false);
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => [{ platform: "webapp", url: "/manifest.webmanifest" }] }, origin), true);
  const devOrigin = "https://lenovard.tailc13527.ts.net:8444";
  const devManifest = "/__matrik_dev__/manifest.webmanifest";
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => [{ platform: "webapp", url: devManifest }] }, devOrigin, devManifest), true);
  assert.equal(await confirmedRelatedInstallation({ getInstalledRelatedApps: async () => [{ platform: "webapp", url: "/manifest.webmanifest" }] }, devOrigin, devManifest), false);
});

test("plattformshjälpen skiljer Android, iPhone, iPad med desktopagent och Safari på Mac", () => {
  assert.equal(installPlatform({ userAgent: "Chrome Android" }), "android");
  assert.equal(installPlatform({ userAgent: "iPhone Safari" }), "iphone");
  assert.equal(installPlatform({ userAgent: "Macintosh Safari", platform: "MacIntel", maxTouchPoints: 5 }), "ipad");
  assert.equal(installPlatform({ userAgent: "Macintosh Safari", platform: "MacIntel", maxTouchPoints: 0 }), "mac");
  assert.equal(installPlatform({ userAgent: "Windows Chrome Safari" }), "desktop");
});
