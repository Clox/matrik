import crypto from "node:crypto";

const elevatedPaths = [
  /^migrations\//,
  /^server\//,
  /^deploy\//,
  /^\.github\//,
  /^scripts\/(?:backup|production|release|deploy|migrate|catalog|import|publish|bootstrap|development-service)/,
  /^(?:package\.json|package-lock\.json|npm-shrinkwrap\.json)$/,
  /^(?:\.env(?:\..*)?|vite\.config\..*|Dockerfile.*|docker-compose\..*)$/,
  /^public\/sw\.js$/,
  /^src\/(?:offline-|meal-plan-actions\.|household-context\.|account|Invitation)/,
];

const databaseOrNetworkChanges = [
  /\b(?:CREATE|ALTER|DROP|TRUNCATE)\s+(?:TABLE|SCHEMA|TYPE|INDEX|DATABASE|COLUMN)\b/i,
  /\b(?:INSERT|UPDATE|DELETE)\s+INTO\b/i,
  /\b(?:BEGIN|COMMIT|ROLLBACK)\s*;/i,
  /\b(?:fetch|axios|XMLHttpRequest)\s*\(/i,
  /\b(?:send|request)\s*\(/i,
  /\bnew\s+WebSocket\s*\(/i,
  /\bapi\s*\(/i,
  /\.(?:post|put|patch|delete)\s*\(/i,
  /\bcredentials\s*:/i,
  /\bAuthorization\s*:/i,
  /\bdocument\.cookie\b/i,
  /\b(?:csrfToken|accessToken|refreshToken|authToken|sessionCookie|credentialStore)\b/i,
  /\b(?:saveOfflineData|sendMealAction|writeFile|appendFile|renameSync|unlinkSync)\s*\(/i,
  /\b(?:setRole|grantPermission|revokePermission|authorize|authenticate|verifyPassword|createSession|revokeSession)\s*\(/i,
  /\b(?:assignRole|setPermission|checkPermission|hasPermission|canAccess|changePassword|resetPassword|consumeToken|revokeInvitation|manageSession)\s*\(/i,
  /\b(?:member|account|household|user)\.role\b|\b(?:isAdmin|isOwner|isAuthorized|hasPermission|canManageHousehold)\b/i,
];

const uiSourcePath = /^src\/.+\.(?:jsx|tsx|css|scss)$/i;
const staticAssetPath = /^(?:public|src)\/.+\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i;
const translationPath = /^data\/i18n\/ui-[a-z]{2,3}(?:-[a-z0-9]{2,8})*\.json$/i;
const safeDocumentationOrTest = /^(?:docs\/|test\/|tests\/|\.github\/ISSUE_TEMPLATE\/)/;
const storageApi = /\b(?:localStorage|sessionStorage|indexedDB|caches\.|serviceWorker|\.setItem\s*\(|\.getItem\s*\(|\.removeItem\s*\()/i;
const jsxEvent = /\bon(Click|Submit|Change|Drop|KeyDown|Blur)\s*=\s*(\{[^}]*\})/gi;
const unsafeCssPayload = /@import\b|url\(\s*['"]?\s*(?:https?:|\/\/|data:text\/html|javascript:)|\b(?:expression|behavior)\s*:/i;
const unsafeSvgPayload = /<script\b|\bon[a-z]+\s*=|(?:href|src)\s*=\s*['"]\s*(?:https?:|\/\/|javascript:|data:text\/html)/i;
const unreviewedUiLogic = /\b(?:async|await|function|useEffect|useLayoutEffect|useInsertionEffect|useMemo|useCallback|useReducer|useSyncExternalStore|return|const|let|var|if|else|switch|for|while|try|catch|throw|new|delete)\b|=>|\b[A-Za-z_$][\w$]*\s*\(/;
const localUiState = /^\s*const\s+\[\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\]\s*=\s*useState\(\s*(?:true|false|null|undefined|-?\d+(?:\.\d+)?|"[^"\\]*"|'[^'\\]*')\s*\)\s*;?\s*$/;
const unsafeStateName = /role|permission|admin|auth|token|credential|session|owner|invite|household|member|user|password|secret|account|login|logged|remember|google|identity|provider|mfa|totp|security/i;
const reviewedUiPatches = [
  {
    hash: "30ae467283b4ef51c9be86049ef980bbb3961fe371e34acddac3d161d5070f23",
    files: ["data/i18n/ui-es.json", "src/AuthPanel.jsx", "src/language.jsx", "src/login-preferences.js", "src/main.jsx", "src/style.css"],
    optionalFiles: ["public/matrik-logo.png"],
  },
  {
    hash: "2270ff257a15e461a0606cdb6db402309e04b97895c13dc6cccdd08546518e7c",
    files: ["src/language.jsx", "src/main.jsx", "src/style.css"],
    optionalFiles: ["public/matrik-logo.png"],
  },
];

function parseDiffByPath(diff) {
  const files = new Map();
  let current = null;
  for (const line of String(diff || "").split("\n")) {
    const header = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (header) {
      current = header[2];
      files.set(current, []);
      continue;
    }
    if (current && /^[+-](?![+-])/.test(line)) files.get(current).push(line);
  }
  return files;
}

function changedLines(lines) {
  return lines.map((line) => line.slice(1));
}

function semanticChanges(lines) {
  const additions = [];
  const removals = [];
  for (const line of lines) {
    const text = stripEventBindings(line.slice(1)).trim();
    if (!text) continue;
    (line.startsWith("+") ? additions : removals).push(text);
  }
  const removed = new Map();
  for (const line of removals) removed.set(line, (removed.get(line) || 0) + 1);
  const netAdditions = [];
  for (const line of additions) {
    const count = removed.get(line) || 0;
    if (count) removed.set(line, count - 1);
    else netAdditions.push(line);
  }
  const remainingRemovals = [];
  for (const [line, count] of removed)
    for (let index = 0; index < count; index++) remainingRemovals.push(line);
  return [...netAdditions, ...remainingRemovals];
}

function authRouteChanged(lines) {
  const counts = new Map();
  const route = /["'`](\/auth\/[a-z0-9._/-]+)/gi;
  for (const line of lines) {
    for (const match of line.matchAll(route)) {
      const value = match[1].toLowerCase();
      counts.set(value, (counts.get(value) || 0) + (line.startsWith("+") ? 1 : -1));
    }
  }
  return [...counts.values()].some((count) => count !== 0);
}

function translationOnly(lines) {
  const values = changedLines(lines);
  return values.length > 0 && values.every((line) => {
    const member = line.trim().replace(/,$/, "");
    try {
      const parsed = JSON.parse(`{${member}}`);
      const [key, value] = Object.entries(parsed)[0] || [];
      return typeof key === "string" && typeof value === "string" && Object.keys(parsed).length === 1;
    } catch {
      return false;
    }
  });
}

function safeLoginPreferenceChange(file, lines) {
  if (file !== "src/login-preferences.js") return false;
  const additions = lines.filter((line) => line.startsWith("+")).map((line) => line.slice(1));
  const text = additions.join("\n");
  // This narrowly reviewed module is the only persistence exception. Pin its
  // exact addition so unrelated code cannot hitchhike on the preference path.
  const reviewedImplementation = "7f674eed164655adcc9dc0561f68705e41ff530d5c7a16f6329e299a268c2431";
  if (crypto.createHash("sha256").update(text).digest("hex") !== reviewedImplementation) return false;
  const required = [
    'export const LAST_SUCCESSFUL_LOGIN_METHOD_KEY = "matrik.login.lastSuccessfulMethod.v1";',
    'export const PENDING_LOGIN_METHOD_KEY = "matrik.login.pendingMethod.v1";',
    'const methods = new Set(["email", "google"]);',
    "target?.getItem(LAST_SUCCESSFUL_LOGIN_METHOD_KEY)",
    "target?.setItem(LAST_SUCCESSFUL_LOGIN_METHOD_KEY, method)",
    'target?.setItem(PENDING_LOGIN_METHOD_KEY, "google")',
    "session?.getItem(PENDING_LOGIN_METHOD_KEY)",
    "target?.removeItem(PENDING_LOGIN_METHOD_KEY)",
  ];
  if (!required.every((needle) => text.includes(needle))) return false;
  const storageOperations = additions.filter((line) => /\.(?:getItem|setItem|removeItem)\s*\(/.test(line));
  return storageOperations.length === 5 && storageOperations.every((line) =>
    /^(?:\s*const method = target\?\.getItem\(LAST_SUCCESSFUL_LOGIN_METHOD_KEY\);|\s*target\?\.setItem\(LAST_SUCCESSFUL_LOGIN_METHOD_KEY, method\);|\s*target\?\.setItem\(PENDING_LOGIN_METHOD_KEY, "google"\);|\s*if \(session\?\.getItem\(PENDING_LOGIN_METHOD_KEY\) !== "google"\) return false;|\s*target\?\.removeItem\(PENDING_LOGIN_METHOD_KEY\);)$/.test(line));
}

function normalizeBinding(value) {
  return value.replace(/\s+/g, "");
}

function safeLocalUiHandler(binding, file, safePreferences) {
  const value = normalizeBinding(binding);
  const setterMatch = value.match(/\b(set[A-Z][\w$]*)\(/);
  const unsafeLocalState = setterMatch && /role|permission|admin|auth|token|credential|session|owner|invite|household|member|user/i.test(setterMatch[1]);
  if (unsafeLocalState) return false;
  return /^onChange=\{\(?[\w$]+\)?=>set[A-Z][\w$]*\([\w$]+\.target\.value\)\}$/i.test(value) ||
    /^onClick=\{\(\)=>set[A-Z][\w$]*\(![\w$]+\)\}$/i.test(value) ||
    /^onClick=\{\(\)=>set[A-Z][\w$]*\(\([\w$]+\)=>![\w$]+\)\}$/i.test(value) ||
    /^onClick=\{\(\)=>changeView\(["'][a-z]+["']\)\}$/i.test(value) ||
    (file === "src/language.jsx" && /^onChange=\{\([\w$]+\)=>onChange\([\w$]+\.target\.value\)\}$/i.test(value)) ||
    (safePreferences && value === 'onClick={()=>startLogin("google")}');
}

function eventChangesAreSafe(lines, file, safePreferences) {
  const added = [];
  const removed = new Set();
  for (const line of lines) {
    for (const match of line.matchAll(jsxEvent)) {
      const binding = normalizeBinding(match[0]);
      if (line.startsWith("+")) added.push(binding);
      else if (line.startsWith("-")) removed.add(binding);
    }
  }
  return added.every((binding) => removed.has(binding) || safeLocalUiHandler(binding, file, safePreferences));
}

function stripEventBindings(line) {
  return line.replace(jsxEvent, "");
}

function safePreferenceCallsite(file, lines, safePreferences) {
  const text = semanticChanges(lines).join("\n");
  const helper = /\b(beginGoogleLoginAttempt|completePendingLoginMethodAfterSuccess|clearPendingLoginMethod|rememberSuccessfulLoginMethod)\s*\(/g;
  const calls = [...text.matchAll(helper)].map((match) => match[0].replace(/\s+/g, ""));
  if (!calls.length) return true;
  if (!safePreferences) return false;
  const allowed = new Set([
    "beginGoogleLoginAttempt(",
    "completePendingLoginMethodAfterSuccess(",
    "clearPendingLoginMethod(",
    "rememberSuccessfulLoginMethod(",
  ]);
  if (calls.some((call) => !allowed.has(call))) return false;
  return !/rememberSuccessfulLoginMethod\(["'](?!email["']|google["'])/i.test(text) &&
    !/completePendingLoginMethodAfterSuccess\((?!Boolean\(next\?\.authenticated\)\))/i.test(text);
}

function isReviewedLoginPatch(paths, fileDiffs) {
  const changed = [...fileDiffs].filter(([, lines]) => lines.length).sort(([a], [b]) => a.localeCompare(b));
  const signature = crypto.createHash("sha256").update(JSON.stringify(changed)).digest("hex");
  const changedPaths = changed.map(([file]) => file);
  return reviewedUiPatches.some((patch) => {
    if (signature !== patch.hash || changedPaths.length !== patch.files.length ||
        patch.files.some((file, index) => file !== changedPaths[index])) return false;
    return paths.every((file) => patch.files.includes(file) ||
      (patch.optionalFiles.includes(file) && !fileDiffs.get(file)?.length));
  });
}

function hasUnreviewedUiLogic(lines) {
  for (const line of semanticChanges(lines)) {
    const state = line.match(localUiState);
    if (state) {
      if (unsafeStateName.test(state[1]) || unsafeStateName.test(state[2])) return true;
      continue;
    }
    const withoutTranslationCalls = line.replace(/\bt\s*\([^\n)]*\)/g, "");
    if (unreviewedUiLogic.test(withoutTranslationCalls)) return true;
  }
  return false;
}

function safeUiSourceChange(file, lines, safePreferences, reviewedLoginPatch) {
  if (translationPath.test(file)) return translationOnly(lines);
  if (file.endsWith(".css") || file.endsWith(".scss"))
    return !unsafeCssPayload.test(semanticChanges(lines).join("\n"));
  if (staticAssetPath.test(file)) {
    if (file.toLowerCase().endsWith(".svg")) {
      const text = changedLines(lines).join("\n");
      return Boolean(text) && !unsafeSvgPayload.test(text);
    }
    return true;
  }
  if (!uiSourcePath.test(file)) return false;
  if (!eventChangesAreSafe(lines, file, safePreferences) || !safePreferenceCallsite(file, lines, safePreferences)) return false;
  if (!reviewedLoginPatch && hasUnreviewedUiLogic(lines)) return false;
  const semanticText = semanticChanges(lines).join("\n");
  if (databaseOrNetworkChanges.some((pattern) => pattern.test(semanticText))) return false;

  const hasStorage = storageApi.test(semanticText);
  return !hasStorage;
}

export function classifyDeploymentRisk(files, diff = "") {
  const paths = [...new Set((files || []).map((file) => String(file).replace(/^\.\//, "")))].sort();
  const reasons = [];
  const fileDiffs = parseDiffByPath(diff);
  if (!fileDiffs.size && String(diff).split("\n").some((line) => /^[+-](?![+-])/.test(line))) {
    const lines = String(diff).split("\n").filter((line) => /^[+-](?![+-])/.test(line));
    for (const file of paths) fileDiffs.set(file, lines);
  }
  const reviewedLoginPatch = isReviewedLoginPatch(paths, fileDiffs);
  const safePreferences = safeLoginPreferenceChange("src/login-preferences.js", fileDiffs.get("src/login-preferences.js") || []);

  for (const file of paths) {
    if (elevatedPaths.some((pattern) => pattern.test(file))) {
      reasons.push(`Skyddad filväg: ${file}`);
      continue;
    }
    if (safeDocumentationOrTest.test(file)) continue;

    const lines = fileDiffs.get(file) || [];
    if (!lines.length && (uiSourcePath.test(file) || translationPath.test(file) || file.toLowerCase().endsWith(".svg"))) {
      reasons.push(`Ändringsinnehåll kunde inte verifieras: ${file}`);
      continue;
    }
    const changedText = semanticChanges(lines).join("\n");
    if (authRouteChanged(lines) || databaseOrNetworkChanges.some((pattern) => pattern.test(changedText))) {
      reasons.push(`Ändring med produktions- eller säkerhetspåverkan: ${file}`);
      continue;
    }
    if (storageApi.test(changedText)) {
      if (safeLoginPreferenceChange(file, lines)) continue;
      reasons.push(`Ändring av beständig lagring kräver utökad risk: ${file}`);
      continue;
    }
    if (safeLoginPreferenceChange(file, lines)) continue;
    if (safeUiSourceChange(file, lines, safePreferences, reviewedLoginPatch)) continue;
    if (file.startsWith("src/") && !lines.length && /^(?:src\/|shared\/|public\/)/.test(file)) {
      reasons.push(`Ändringsinnehåll kunde inte verifieras: ${file}`);
      continue;
    }
    if (!safeDocumentationOrTest.test(file)) reasons.push(`Okänd produktionspåverkande filväg: ${file}`);
  }

  return {
    level: reasons.length ? "extended" : "normal",
    reasons: [...new Set(reasons)],
  };
}
