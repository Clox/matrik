import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let vite, InstallDialogs;
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
before(async () => {
  vite = await createServer({ server: { middlewareMode: true }, appType: "custom", optimizeDeps: { noDiscovery: true } });
  ({ InstallDialogs } = await vite.ssrLoadModule("/src/install.jsx"));
});
after(async () => {
  await vite?.close();
  if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
  else delete globalThis.navigator;
});

test("installationshjälpen följer appens svenska/spanska och anpassas till Android och Safari-layouter", () => {
  const state = { help: true, installed: false, recommendation: false, setHelp() {}, dismiss() {} };
  for (const language of ["sv", "es"]) {
    for (const [platform, userAgent, platformName, touch] of [
      ["android", "Chrome Android", "Linux armv8", 5],
      ["iphone", "iPhone Safari", "iPhone", 5],
      ["ipad", "Macintosh Safari", "MacIntel", 5],
      ["desktop", "Windows Chrome", "Win32", 0],
    ]) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent, platform: platformName, maxTouchPoints: touch, language: language === "sv" ? "es" : "sv" } });
      const markup = renderToStaticMarkup(React.createElement(InstallDialogs, { state, language }));
      assert.match(markup, language === "sv" ? /Installera från matrik.se/ : /Instala desde matrik.se/);
      assert.doesNotMatch(markup, /install-help-languages|<select|prova Chrome|prueba.*Chrome/);
      if (platform === "iphone" || platform === "ipad") {
        assert.match(markup, /Safari/);
        assert.match(markup, language === "sv" ? /sidmenyn|Dela/ : /Compartir/);
        assert.match(markup, language === "sv" ? /om valet visas/ : /si aparece/);
        assert.match(markup, /support.apple.com/);
      } else if (platform === "android") {
        assert.match(markup, language === "sv" ? /Installera och skapa genväg/ : /Instalar y crear acceso directo/);
      }
    }
  }
});
