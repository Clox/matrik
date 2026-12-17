import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { addDays } from "../src/date-calendar.js";

const origin = process.env.MATRIK_DATE_TEST_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || "") || process.env.MATRIK_DATE_TEST_ISOLATED !== "1")
  throw Error("Ange en isolerad DEV-adress och MATRIK_DATE_TEST_ISOLATED=1.");
const browser = await chromium.launch({ executablePath: process.env.MATRIK_CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const nav = (page, names) => page.getByRole("button", { name: new RegExp("^(?:" + names + ")$") }).first();
async function language(page, lang) {
  await nav(page, "Inställningar|Ajustes|Configuración").click();
  const select = page.getByRole("combobox", { name: /^(Språk|Idioma)$/ });
  await select.waitFor();
  if (await select.inputValue() !== lang) {
    const saved = page.waitForResponse(r => r.url().endsWith("/api/account/language") && r.request().method() === "PATCH");
    await select.selectOption(lang);
    assert.equal((await saved).ok(), true);
  }
  await page.waitForFunction(l => document.documentElement.lang === l, lang);
}
async function checkBounds(page, panel) {
  const box = await panel.boundingBox(), viewport = page.viewportSize();
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1 &&
    box.y + box.height <= viewport.height + 1, JSON.stringify({ box, viewport }));
  assert.equal(await panel.evaluate(el => !el.hasAttribute("popover") || el.matches(":popover-open")), true);
}
try {
  for (const [device, width, height] of [["dator",1440,950], ["surfplatta",820,1024], ["mobil",390,800]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", e => errors.push(e.message));
    try {
      const login = await page.request.post(origin + "/auth/dev/login", { data: { account: "admin" }, headers: { Origin: origin } });
      assert.equal(login.status(), 200);
      const status = await (await page.request.get(origin + "/api/status")).json();
      assert.equal(status.devLoginAvailable, true);
      await page.goto(origin);
      for (const lang of ["sv", "es"]) {
        console.log("Kontrollerar", device, lang);
        await language(page, lang);
        await nav(page, "Planering|Planificación|Planear").click();
        await page.locator(".meal-calendar-day:visible").first().click();
        const field = page.locator(".meal-day-sticky .date-field:visible").first();
        const toggle = field.getByRole("button", { name: lang === "sv" ? "Välj datum" : "Elegir fecha" });
        const inputBox = await field.locator("input").boundingBox(), toggleBox = await toggle.boundingBox();
        assert.ok(inputBox && toggleBox && Math.abs(inputBox.y - toggleBox.y) < 3 &&
          toggleBox.x >= inputBox.x + inputBox.width - 1, "Ikonen ska ligga till höger i fältet.");
        await toggle.click();
        const panel = page.locator(".date-field-popover");
        await panel.waitFor();
        await checkBounds(page, panel);
        assert.equal(await panel.locator(".calendar-week").count() >= 4, true);
        if (lang === "sv" && process.env.MATRIK_DATE_FIELD_SCREENSHOTS) {
          const dir = process.env.MATRIK_DATE_FIELD_SCREENSHOTS;
          await mkdir(dir, { recursive: true });
          await page.screenshot({ path: path.join(dir, `0${device === "dator" ? 1 : device === "surfplatta" ? 2 : 3}-${device}.png`) });
        }
        const focused = page.locator(".date-field-popover [data-date]:focus");
        const before = await focused.getAttribute("data-date");
        await page.keyboard.press("PageDown");
        assert.notEqual(await focused.getAttribute("data-date"), before);
        await panel.getByRole("combobox", { name: lang === "sv" ? "År" : "Año" }).selectOption("2028");
        await panel.getByRole("combobox", { name: lang === "sv" ? "Månad" : "Mes" }).selectOption("2");
        await panel.locator('[data-date="2028-02-29"]').click();
        assert.equal(await field.locator("input").inputValue(), lang === "sv" ? "2028-02-29" : "29/02/2028");
        await toggle.click();
        await page.keyboard.press("Escape");
        assert.equal(await panel.count(), 0);
        assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
        await toggle.click();
        await panel.getByRole("button", { name: lang === "sv" ? "Idag" : "Hoy" }).click();
        await nav(page, "Inköp|Compras").click();
        const mini = page.locator(".mini-calendar:visible");
        await mini.waitFor();
        await mini.getByRole("combobox", { name: lang === "sv" ? "År" : "Año" }).selectOption("2028");
        await mini.getByRole("combobox", { name: lang === "sv" ? "Månad" : "Mes" }).selectOption("2");
        await mini.locator('[data-date="2028-02-29"]').click();
        assert.equal(await mini.locator('[data-date="2028-02-29"]').getAttribute("class").then(s => s.includes("is-selected")), true);
        await mini.getByRole("button", { name: lang === "sv" ? "Idag" : "Hoy" }).click();
        await nav(page, "Planering|Planificación|Planear").click();
        const summary = page.locator("details.cost-summary:visible").first();
        await summary.locator("summary").click();
        await summary.locator("select").first().selectOption("custom");
        assert.equal(await summary.locator(".date-field:visible").count(), 2);
        const first = summary.locator(".date-field:visible").first();
        await first.locator("input").fill(lang === "sv" ? "2028-02-31" : "31/02/2028");
        assert.equal(await first.locator("input").evaluate(el => el.checkValidity()), false);
        await first.locator("input").fill(lang === "sv" ? "2028-03-01" : "01/03/2028");
        assert.equal(await first.locator("input").inputValue(), lang === "sv" ? "2028-03-01" : "01/03/2028");
        assert.deepEqual(errors, []);
      }
      await language(page, "sv");
      console.log(`${device}: svenska och spanska godkända`);
    } catch (error) {
      console.error("Synlig vy", (await page.locator("body").innerText()).slice(0, 1300));
      throw error;
    } finally { await context.close(); }
  }
  if (process.env.MATRIK_DATE_TEST_DEMO === "1") {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage();
    try {
      const login = await page.request.post(origin + "/auth/dev/login", { data: { account: "member" }, headers: { Origin: origin } });
      assert.equal(login.status(), 200);
      await page.goto(origin);
      await page.locator('summary[aria-label^="Aktivt hushåll"]').click();
      await page.getByRole("button", { name: "Familjen Andersson" }).click();
      await page.locator(".meal-calendar-day:visible").first().click();
      const menu = page.locator(".meal-quick-menu summary:visible").first();
      for (const action of ["Flytta till annan dag", "Kopiera till annan dag"]) {
        await menu.click();
        await page.getByRole("button", { name: action, exact: true }).click();
        const field = page.locator(".meal-quick-action .date-field:visible").first();
        const original = await field.locator("input").inputValue();
        await field.getByRole("button", { name: "Välj datum" }).click();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Enter");
        assert.equal(await field.locator("input").inputValue(), addDays(original, 1));
      }
      console.log("Flytta och kopiera datum i demoplaneringen godkända.");
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
