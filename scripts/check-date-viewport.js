import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = process.env.MATRIK_DATE_TEST_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || "") || process.env.MATRIK_DATE_TEST_ISOLATED !== "1")
  throw Error("Ange en isolerad DEV-adress och MATRIK_DATE_TEST_ISOLATED=1.");

const browser = await chromium.launch({ executablePath: process.env.MATRIK_CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 820, height: 1024 }, deviceScaleFactor: 2 });
const page = await context.newPage();
page.setDefaultTimeout(10000);
const nav = name => page.getByRole("button", { name, exact: true }).first();
const panel = page.locator(".date-field-popover");
async function login(account) {
  const res = await context.request.post(origin + "/auth/dev/login", { data: { account }, headers: { Origin: origin } });
  assert.equal(res.status(), 200);
  await page.goto(origin);
}
async function checkPanel() {
  await panel.waitFor();
  await page.waitForFunction(() => {
    const p = document.querySelector(".date-field-popover");
    return p && p.style.left && p.style.top;
  });
  const result = await panel.evaluate(p => {
    const r = p.getBoundingClientRect(), root = document.documentElement.getBoundingClientRect();
    const vv = window.visualViewport;
    const left = Math.max(vv?.offsetLeft || 0, root.left);
    const right = Math.min((vv?.offsetLeft || 0) + (vv?.width || innerWidth), root.right);
    const top = vv?.offsetTop || 0, bottom = top + (vv?.height || innerHeight);
    const controls = [...p.querySelectorAll("button:not(:disabled), select:not(:disabled)")];
    const unreachable = controls.filter(el => {
      const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return !hit || (hit !== el && !el.contains(hit));
    }).map(el => el.getAttribute("aria-label") || el.textContent);
    return { rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      bounds: { left, right, top, bottom }, overflow: [p.scrollWidth - p.clientWidth, p.scrollHeight - p.clientHeight], unreachable };
  });
  const { rect: r, bounds: b } = result;
  assert.ok(r.left >= b.left && r.right <= b.right + 1 && r.top >= b.top && r.bottom <= b.bottom + 1, JSON.stringify(result));
  assert.deepEqual(result.overflow, [0, 0], JSON.stringify(result));
  assert.deepEqual(result.unreachable, [], JSON.stringify(result));
}
async function openCheckClose(field, positioned = false) {
  const toggle = field.locator(".date-field-toggle");
  if (positioned) {
    await toggle.focus();
    await page.keyboard.press("Enter");
  } else await toggle.click();
  await checkPanel();
  await page.keyboard.press("Escape");
  assert.equal(await panel.count(), 0);
}
try {
  await login("admin");
  await page.locator(".meal-calendar-day:visible").first().click();
  const field = page.locator(".meal-day-sticky .date-field:visible").first();
  const sizes = [[320,480],[360,640],[390,800],[480,480],[600,640],[700,768],[768,1024],[799,800],
    [800,800],[819,1024],[820,1024],[821,768],[900,480],[1024,768],[1100,600],[1280,720],[1440,950],[1920,1080],[320,260]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await openCheckClose(field);
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"]) {
      await field.evaluate((el, corner) => {
        Object.assign(el.style, { position: "fixed", zIndex: "9999", width: "176px", top: "", bottom: "", left: "", right: "" });
        el.style[corner.split("-")[0]] = "9px";
        el.style[corner.split("-")[1]] = "9px";
      }, corner);
      await openCheckClose(field, true);
    }
    await field.evaluate(el => el.removeAttribute("style"));
    console.log(`${width} × ${height} godkänd`);
  }
  for (const width of [320, 768, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await nav("Inköp").click();
    const mini = page.locator(".mini-calendar:visible");
    await mini.waitFor();
    assert.ok(await mini.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await nav("Planering").click();
    const summary = page.locator("details.cost-summary:visible").first();
    await summary.locator("summary").click();
    await summary.locator("select").first().selectOption("custom");
    const fields = summary.locator(".date-field:visible");
    assert.equal(await fields.count(), 2);
    for (const f of await fields.all()) await openCheckClose(f);
  }
  await page.setViewportSize({ width: 820, height: 1024 });
  await login("member");
  await page.locator('summary[aria-label^="Aktivt hushåll"]').click();
  await page.getByRole("button", { name: "Familjen Andersson" }).click();
  await page.locator(".meal-calendar-day:visible").first().click();
  const menu = page.locator(".meal-quick-menu summary:visible").first();
  for (const width of [320, 768, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const action of ["Flytta till annan dag", "Kopiera till annan dag"]) {
      await menu.click();
      await page.getByRole("button", { name: action, exact: true }).click();
      await openCheckClose(page.locator(".meal-quick-action .date-field:visible").first());
    }
  }
  console.log("Datumfält i planering, kostnadsintervall, flytt och kopiering samt inköpskalender godkända.");
} finally {
  await context.close();
  await browser.close();
}
