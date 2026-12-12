import test from "node:test";
import assert from "node:assert/strict";
import { classifyDeploymentRisk } from "../scripts/deployment-risk.js";

test("presentation and ordinary product code remain normal when they do not touch protected data", () => {
  for (const file of ["src/RecipeCard.jsx", "src/style.css", "docs/help.md", "test/example.test.js"])
    assert.equal(classifyDeploymentRisk([file], "+.card { color: green; }").level, "normal", file);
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
