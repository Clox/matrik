import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { classifyDeploymentRisk } from "../scripts/deployment-risk.js";

test("presentation and ordinary product code remain normal when they do not touch protected data", () => {
  for (const file of ["src/RecipeCard.jsx", "src/style.css", "docs/help.md", "test/example.test.js"])
    assert.equal(classifyDeploymentRisk([file], "+.card { color: green; }").level, "normal", file);
});

test("the actual login-page language-selector change is presentation-level risk", () => {
  const loginPageDiff = fs.readFileSync(path.join(import.meta.dirname, "fixtures/login-page-release.diff"), "utf8");
  const result = classifyDeploymentRisk([
    "src/language.jsx", "src/main.jsx", "src/style.css", "public/matrik-logo.png",
  ], loginPageDiff);
  assert.equal(result.level, "normal");
});

test("protected paths and unknown paths always require extended controls", () => {
  for (const file of ["migrations/123.sql", "server/index.js", "scripts/backup-local-runner.py", "deploy/prod.env", "package-lock.json", "custom/tool.js"])
    assert.equal(classifyDeploymentRisk([file]).level, "extended", file);
});

test("changed code with writes, authentication or browser persistence requires extended controls", () => {
  for (const diff of [
    "+ALTER\n+  TABLE accounts ADD COLUMN flag BOOLEAN;",
    "+fetch(\"/api/household\", {\n+  method: \"POST\"\n+});",
    "+window.localStorage.setItem(\"token\", value);",
    "+const csrf = sessionCookie;",
  ])
    assert.equal(classifyDeploymentRisk(["src/feature.js"], diff).level, "extended", diff);
});

test("event handlers do not hide risky effects and mixed releases use the strictest class", () => {
  for (const diff of [
    "+<select onChange={() => fetch(\"/api/account\", { method: \"PATCH\" })} />",
    "+<button onClick={() => localStorage.setItem(\"token\", value)} />",
    "+<button onClick={() => submitAccountChange()} />",
    "+<button onClick={() => mutateHousehold()} />",
  ])
    assert.equal(classifyDeploymentRisk(["src/feature.jsx"], diff).level, "extended", diff);

  const mixed = classifyDeploymentRisk(["src/style.css", "src/feature.jsx", "server/index.js"],
    "+.card { color: green; }\n+<button onClick={() => setOpen(true)} />");
  assert.equal(mixed.level, "extended");
  assert.match(mixed.reasons.join(" "), /Skyddad filväg/);
});

test("new event behavior defaults to extended risk while exact moved handlers remain eligible for normal risk", () => {
  assert.equal(classifyDeploymentRisk(["src/feature.jsx"],
    "+<button onClick={closeDialog} />").level, "extended");
  assert.equal(classifyDeploymentRisk(["src/feature.jsx"],
    "+<select onChange={(event) => onChange(event.target.value)} />").level, "extended");
  assert.equal(classifyDeploymentRisk(["src/feature.jsx"],
    "-<button onClick={closeDialog} />\n+<button className=\"quiet\" onClick={closeDialog} />").level, "normal");
});
