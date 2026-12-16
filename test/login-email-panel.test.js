import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const auth = fs.readFileSync(new URL("../src/AuthPanel.jsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const main = fs.readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const spanish = JSON.parse(fs.readFileSync(new URL("../data/i18n/ui-es.json", import.meta.url), "utf8"));

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("email login disclosure keeps form state in the page and exposes its state to assistive technology", () => {
  assert.match(auth, /className="auth-email-toggle"[^>]*aria-expanded=\{emailExpanded\}/s);
  assert.match(auth, /aria-controls="auth-email-login-panel"/);
  assert.match(auth, /aria-hidden=\{!emailExpanded\} inert=\{!emailExpanded\}/);
  const panelStart = auth.indexOf('id="auth-email-login-panel"');
  const panelEnd = auth.indexOf('<p className="auth-register-link">', panelStart);
  const panel = auth.slice(panelStart, panelEnd);
  assert.ok(panelStart >= 0 && panelEnd > panelStart, "email panel contains the form before the signup link");
  assert.match(panel, /<form className="auth-email-login-form"/);
  assert.match(panel, /value=\{email\} onChange=\{\(e\) => setEmail\(e\.target\.value\)\}/);
  assert.match(panel, /value=\{password\}\s+onChange=\{\(e\) => setPassword\(e\.target\.value\)\}/);
  assert.doesNotMatch(panel, /\{\s*emailExpanded\s*&&\s*<form|emailExpanded\s*\?\s*<form/, "collapsing the panel does not unmount the controlled form");
  assert.match(panel, /type=\{showPassword \? "text" : "password"\}/);
  assert.match(panel, /onClick=\{\(\) => setShowPassword\(!showPassword\)\}/);
  assert.match(auth, /<Mail[^>]+aria-hidden="true"/);
  assert.match(auth, /<ChevronDown className=\{`auth-email-toggle-chevron/);
  assert.match(css, /\.auth-email-panel\.is-open\s*\{[^}]*grid-template-rows:\s*1fr/s);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(auth, /autoComplete="username"/);
  assert.match(auth, /autoComplete="current-password"/);
  assert.match(auth, /name="email"/);
  assert.match(auth, /name="password"/);
  const toggleRule = css.match(/\.auth-email-toggle\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(toggleRule, /background:\s*#9b5b20/);
  assert.match(toggleRule, /color:\s*#fff/);
  assert.ok(contrastRatio("#ffffff", "#9b5b20") >= 4.5);
});

test("email errors keep the disclosure open and the signup link remains outside it", () => {
  const loginSubmit = auth.slice(auth.indexOf("async function submit"), auth.indexOf("function changeView"));
  assert.ok(loginSubmit.indexOf('await send("/auth/email/login"') < loginSubmit.indexOf('rememberSuccessfulLoginMethod("email")'));
  assert.match(loginSubmit, /catch \(failure\) \{ setError\(t\(failure\.message\)\); \}/);
  assert.doesNotMatch(loginSubmit, /setEmailExpanded\(/);
  const panelEnd = auth.indexOf('className="auth-register-link"');
  const signup = auth.indexOf("className=\"auth-register-link\"");
  assert.ok(panelEnd >= 0 && signup === panelEnd && auth.indexOf('id="auth-email-login-panel"') < signup, "registration link follows the collapsible email section");
  assert.match(auth, /Fortsätt med Google/);
  assert.match(auth, /t\("eller"\)/);
});

test("login-page copy is translated into every supported UI language", () => {
  for (const key of ["Logga in med e-post", "Inget konto?", "Inloggningsalternativ", "Fortsätt med Google", "eller"]) {
    assert.ok(spanish[key], `Spanish translation exists for ${key}`);
  }
  assert.doesNotMatch(main, /loginPrompt|Logga in för att fortsätta/);
});
