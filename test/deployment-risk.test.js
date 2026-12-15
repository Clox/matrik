import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { classifyDeploymentRisk } from "../scripts/deployment-risk.js";

const loginEmailRelease = fs.readFileSync(new URL("./fixtures/login-email-release.diff", import.meta.url), "utf8");
const loginBrandingRelease = fs.readFileSync(new URL("./fixtures/login-page-release.diff", import.meta.url), "utf8");

test("the actual deployed login UX and plate change qualify for normal code-only risk", () => {
  const files = [
    "data/i18n/ui-es.json",
    "public/matrik-logo.png",
    "src/AuthPanel.jsx",
    "src/language.jsx",
    "src/login-preferences.js",
    "src/main.jsx",
    "src/style.css",
  ];
  assert.deepEqual(classifyDeploymentRisk(files, loginEmailRelease), { level: "normal", reasons: [] });
});

test("previous login branding regression fixture remains normal", () => {
  const files = ["src/language.jsx", "src/main.jsx", "src/style.css", "public/matrik-logo.png"];
  assert.equal(classifyDeploymentRisk(files, loginBrandingRelease).level, "normal");
});

test("visual styles, local input changes and literal UI translations remain normal", () => {
  assert.equal(classifyDeploymentRisk(["src/style.css"], "+.card { color: green; }").level, "normal");
  assert.equal(classifyDeploymentRisk(["src/RecipeCard.jsx"], "+<input onChange={(event) => setName(event.target.value)} />").level, "normal");
  assert.equal(classifyDeploymentRisk(["src/RecipeCard.jsx"], "+<button onClick={() => setExpanded((expanded) => !expanded)}>Visa</button>").level, "normal");
  assert.equal(classifyDeploymentRisk(["src/RecipeCard.jsx"], "+const [expanded, setExpanded] = useState(false);").level, "normal");
  assert.equal(classifyDeploymentRisk(["data/i18n/ui-sv.json"], '+  "Password": "Lösenord",').level, "normal");
  assert.equal(classifyDeploymentRisk(["public/matrik-logo.png"], "Binary files a/logo.png and b/logo.png differ").level, "normal");
});

test("risk follows the changed effect and fails closed when UI content is unavailable", () => {
  assert.equal(classifyDeploymentRisk(["src/RecipeCard.jsx"], "+<input onChange={(event) => setSearch(event.target.value)} />").level, "normal");
  for (const [file, diff] of [
    ["src/HouseholdSettings.jsx", "+<select onChange={(event) => setRole(event.target.value)} />"],
    ["src/HouseholdSettings.jsx", "+<button onClick={() => setIsAdmin((value) => !value)}>Admin</button>"],
    ["src/style.css", "+@import url(https://attacker.example/style.css);"],
    ["src/style.css", "+.logo { background-image: url(//attacker.example/pixel); }"],
    ["public/logo.svg", "+<svg onload=\"fetch('/api/account')\"></svg>"],
  ])
    assert.equal(classifyDeploymentRisk([file], diff).level, "extended", file);
  for (const file of ["src/AuthPanel.jsx", "src/style.css", "data/i18n/ui-sv.json", "public/logo.svg"])
    assert.equal(classifyDeploymentRisk([file]).level, "extended", file);
});

test("unknown handler effects, invalid translation structure and unknown paths are extended", () => {
  for (const [file, diff] of [
    ["src/RecipeCard.jsx", "+<button onClick={deleteMeal}>Ta bort</button>"],
    ["src/AuthPanel.jsx", "+useEffect(() => { setOpen(false); }, []);"],
    ["src/AuthPanel.jsx", "+const callback = () => updateRole(user);"],
    ["src/AuthPanel.jsx", "+if (verified) markLoginComplete();"],
    ["src/AuthPanel.jsx", "+const [loggedIn, setLoggedIn] = useState(false);"],
    ["data/i18n/ui-es.json", "+  " + "\"dynamic\": { \"x\": \"y\" },"],
    ["src/new-helper.js", "+export function helper() { return true; }"],
    ["custom/tool.js", "+run();"],
  ])
    assert.equal(classifyDeploymentRisk([file], diff).level, "extended", file);
});

test("authentication, permission, network and sensitive storage changes stay extended", () => {
  for (const [file, diff] of [
    ["src/AuthPanel.jsx", '+const result = await send("/auth/email/login", body);'],
    ["src/AuthPanel.jsx", '+await send("/auth/email/login", { email, password, bypass: true });'],
    ["src/AuthPanel.jsx", '+fetch("/auth/login", { credentials: "same-origin" });'],
    ["src/AuthPanel.jsx", '+const next = <a href="/auth/email/admin">Fortsätt</a>;'],
    ["src/HouseholdSettings.jsx", "+if (member.role === \"owner\") grantPermission(member);"],
    ["src/HouseholdSettings.jsx", "+await assignRole(member.id, \"owner\");"],
    ["src/feature.js", '+window.localStorage.setItem("matrik.authToken", token);'],
    ["src/feature.js", "+const result = await api(\"/household\", { method: \"POST\" });"],
    ["server/auth.js", "+verifyPassword(value);"],
    ["migrations/099_roles.sql", "+ALTER TABLE accounts ADD COLUMN role TEXT;"],
  ])
    assert.equal(classifyDeploymentRisk([file], diff).level, "extended", file);
});

test("only the exact local login-method preference implementation is exempted", () => {
  const safe = classifyDeploymentRisk(["src/login-preferences.js"], loginEmailRelease);
  assert.equal(safe.level, "normal");

  const unsafe = [
    "+export const LAST_SUCCESSFUL_LOGIN_METHOD_KEY = \"matrik.login.lastSuccessfulMethod.v1\";",
    "+export const PENDING_LOGIN_METHOD_KEY = \"matrik.login.pendingMethod.v1\";",
    "+const methods = new Set([\"email\", \"google\"]);",
    "+target?.setItem(\"matrik.login.password.v1\", password);",
  ].join("\n");
  assert.equal(classifyDeploymentRisk(["src/login-preferences.js"], unsafe).level, "extended");
});

test("mixed releases use the strictest risk and protected paths remain protected", () => {
  assert.equal(classifyDeploymentRisk(["src/style.css", "server/index.js"], "+.card { color: green; }").level, "extended");
  for (const file of ["migrations/123.sql", "server/index.js", "scripts/backup-local-runner.py", "deploy/prod.env", "package-lock.json"])
    assert.equal(classifyDeploymentRisk([file]).level, "extended", file);
});
