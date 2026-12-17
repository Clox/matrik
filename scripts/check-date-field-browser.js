import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright-core";

const cacheDir = await mkdtemp(path.join(os.tmpdir(), "matrik-date-field-"));
let server, browser;
try {
  server = await createServer({
    configFile: false, cacheDir, plugins: [{
      name: "date-field-test-page",
      configureServer(vite) {
        vite.middlewares.use("/__date-field-test", async (_req, res, next) => {
          try {
            const html = '<!doctype html><html lang="sv"><body><div id="root"></div><script type="module" src="/test-support/date-field-harness.jsx"></script></body></html>';
            res.setHeader("Content-Type", "text/html");
            res.end(await vite.transformIndexHtml("/__date-field-test", html));
          } catch (error) { next(error); }
        });
      },
    }, react()],
    server: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  await server.listen();
  const chrome = process.env.MATRIK_CHROME || (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__date-field-test`);
  const toggle = page.getByRole("button", { name: "Välj datum" });
  const calendar = page.getByRole("group", { name: "Kalender" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await calendar.waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await page.getByRole("button", { name: "2026-12-18" }).focus();
  if (process.env.MATRIK_DATE_FIELD_SCREENSHOTS) {
    const output = process.env.MATRIK_DATE_FIELD_SCREENSHOTS;
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: path.join(output, "01-dator.png") });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.screenshot({ path: path.join(output, "02-mobil.png") });
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  await page.keyboard.press("Escape");
  assert.equal(await calendar.count(), 0);
  assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Nästa månad" }).click();
  await page.getByRole("button", { name: "2027-01-03" }).click();
  assert.equal(await page.locator("#value").textContent(), "2027-01-03");
  assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
  await page.locator("#disable").click();
  assert.equal(await toggle.isDisabled(), true);
  assert.equal(await page.locator("#date").isDisabled(), true);
  await page.locator("#disable").click();
  await page.locator("#readonly").click();
  assert.equal(await toggle.isDisabled(), true);
  assert.equal(await page.locator("#date").getAttribute("readonly"), "");
  await page.locator("#readonly").click();
  await toggle.click();
  await page.locator("#readonly").focus();
  assert.equal(await calendar.count(), 0);
  await toggle.click();
  await page.locator("#disable").evaluate(button => button.click());
  assert.equal(await calendar.count(), 0);
  await page.locator("#open-dialog").click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByRole("button", { name: "Välj datum" }).click();
  await dialog.getByRole("button", { name: "2026-12-18" }).focus();
  await page.keyboard.press("Escape");
  assert.equal(await dialog.count(), 1);
  assert.equal(await dialog.getByRole("group", { name: "Kalender" }).count(), 0);
  await dialog.getByRole("button", { name: "Stäng dialog" }).click();
  assert.deepEqual(errors, []);
  console.log("Datumväljaren verifierad i Chromium.");
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
