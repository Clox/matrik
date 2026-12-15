const elevatedPaths = [
  /^migrations\//,
  /^server\//,
  /^deploy\//,
  /^\.github\//,
  /^scripts\/(?:backup|production|release|deploy|migrate|catalog|import|publish|bootstrap|development-service)/,
  /^(?:package\.json|package-lock\.json|npm-shrinkwrap\.json)$/,
  /^(?:\.env(?:\..*)?|vite\.config\..*|Dockerfile.*|docker-compose\..*)$/,
  /^public\/sw\.js$/,
  /^src\/(?:offline-|meal-plan-actions\.|household-context\.|account|Auth|Invitation)/,
];

const highRiskChanges = [
  /\b(?:CREATE|ALTER|DROP|TRUNCATE)\s+(?:TABLE|SCHEMA|TYPE|INDEX|DATABASE|COLUMN)\b/i,
  /\b(?:INSERT|UPDATE|DELETE)\s+INTO\b/i,
  /\b(?:BEGIN|COMMIT|ROLLBACK)\s*;/i,
  /\b(?:fetch|axios|XMLHttpRequest)\s*\(/i,
  /\.(?:post|put|patch|delete)\s*\(/i,
  /\b(?:save|submit|update|delete|create|remove|persist|write|sync|dispatch)\w*\s*\(/i,
  /\b(?:localStorage|sessionStorage|indexedDB|caches\.|serviceWorker|document\.cookie)\b/i,
  /\b(?:csrf|session|oauth|credential|password|secret|authorization|access.?token)\b/i,
  /\b(?:saveOfflineData|sendMealAction|writeFile|appendFile|renameSync|unlinkSync)\s*\(/i,
];
// JSX event syntax alone is not a data or security effect. New behavior
// handlers are conservative by default; known risky effects still match below.
const eventBinding = /\bon(?:Click|Submit|Change|Drop|KeyDown|Blur)\s*=\s*(\{[^}]*\})/gi;

function changedEventBindings(lines, prefix) {
  return lines.filter((line) => line.startsWith(prefix)).flatMap((line) =>
    [...line.matchAll(eventBinding)].map((match) => match[0].replace(/\s+/g, "")));
}

function safePath(file) {
  return /^(?:docs\/|test\/|tests\/|\.github\/ISSUE_TEMPLATE\/)/.test(file) ||
    /^(?:src\/|shared\/|public\/)/.test(file);
}

export function classifyDeploymentRisk(files, diff = "") {
  const paths = [...new Set((files || []).map((file) => String(file).replace(/^\.\//, "")))].sort();
  const reasons = [];

  for (const file of paths) {
    if (elevatedPaths.some((pattern) => pattern.test(file)))
      reasons.push(`Skyddad filväg: ${file}`);
    else if (!safePath(file))
      reasons.push(`Okänd produktionspåverkande filväg: ${file}`);
  }

  if (paths.some((file) => /^(?:src\/|shared\/|public\/)/.test(file))) {
    const rawChangedLines = String(diff).split("\n").filter((line) => /^[+-](?![+-])/.test(line));
    const changedLines = rawChangedLines.map((line) => line.slice(1));
    const changedText = changedLines.join("\n");
    const addedHandlers = changedEventBindings(rawChangedLines, "+");
    const removedHandlers = new Set(changedEventBindings(rawChangedLines, "-"));
    const hasMovedHandler = addedHandlers.some((binding) => removedHandlers.has(binding));
    const newBehaviorHandler = addedHandlers.some((binding) => {
      // Reusing a callback removed from the same file is a move/refactor;
      // a brand new handler remains high risk unless it only forwards a
      // select value alongside a matching moved caller binding.
      const forwardsSelectValue = /^onChange=\{\(?\w+\)?=>onChange\(\w+\.target\.value\)\}$/i.test(binding);
      return !removedHandlers.has(binding) && !(forwardsSelectValue && hasMovedHandler);
    });
    if (newBehaviorHandler || highRiskChanges.some((pattern) => pattern.test(changedText)))
      reasons.push("Ändrad kod kan påverka exekvering, beständiga data eller säkerhetskontroller.");
  }

  return {
    level: reasons.length ? "extended" : "normal",
    reasons: [...new Set(reasons)],
  };
}
