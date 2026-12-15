import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const main = fs.readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

test("login language selector reserves its own row before the logo", () => {
  const loginStart = main.indexOf("if (!status.authenticated)");
  const registrationStart = main.indexOf("if (status.needsRegistration", loginStart);
  assert.notEqual(loginStart, -1, "login branch exists");
  assert.notEqual(registrationStart, -1, "following registration branch exists");
  const login = main.slice(loginStart, registrationStart);
  const selectorIndex = login.indexOf('className="welcome-language"');
  const contentIndex = login.indexOf('className="welcome-content"');
  const logoIndex = login.indexOf('className="welcome-logo"');
  assert.ok(selectorIndex >= 0 && selectorIndex < contentIndex, "selector precedes the content row");
  assert.ok(contentIndex < logoIndex, "logo follows the selector in normal document flow");

  const pageRule = css.match(/\.welcome:has\(\.auth-panel\)\s*\{([^}]+)\}/)?.[1] || "";
  const selectorRule = css.match(/\.welcome:has\(\.auth-panel\)\s+\.welcome-language\s*\{([^}]+)\}/)?.[1] || "";
  const contentRule = css.match(/\.welcome:has\(\.auth-panel\)\s+\.welcome-content\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(pageRule, /width:\s*100%/);
  assert.match(pageRule, /max-width:\s*none/);
  assert.match(selectorRule, /position:\s*relative/);
  assert.doesNotMatch(selectorRule, /position:\s*(?:fixed|absolute)/);
  assert.match(selectorRule, /margin-left:\s*auto/);
  assert.match(selectorRule, /margin-right:\s*0/);
  assert.match(selectorRule, /margin-bottom:\s*4px/);
  assert.match(contentRule, /width:\s*min\(100%,\s*462px\)/);
  assert.match(login, /className="welcome-brand"/);
  assert.doesNotMatch(login, /Logga in för att fortsätta/);
  const logoRule = css.match(/\.welcome:has\(\.auth-panel\)\s+\.welcome-logo\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(logoRule, /margin-top:\s*0/);
});
