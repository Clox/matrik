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
  /\b(?:onClick|onSubmit|onChange|onDrop|onKeyDown|onBlur)\s*=/i,
  /\b(?:save|submit|update|delete|create|remove|persist|write|sync|dispatch)\w*\s*\(/i,
  /\b(?:localStorage|sessionStorage|indexedDB|caches\.|serviceWorker|document\.cookie)\b/i,
  /\b(?:csrf|session|oauth|credential|password|secret|authorization|access.?token)\b/i,
  /\b(?:saveOfflineData|sendMealAction|writeFile|appendFile|renameSync|unlinkSync)\s*\(/i,
];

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
    const changedLines = String(diff)
      .split("\n")
      .filter((line) => /^[+-](?![+-])/.test(line))
      .map((line) => line.slice(1));
    const changedText = changedLines.join("\n");
    for (const pattern of highRiskChanges) {
      if (pattern.test(changedText)) {
        reasons.push("Ändrad kod kan påverka exekvering, beständiga data eller säkerhetskontroller.");
        break;
      }
    }
  }

  return {
    level: reasons.length ? "extended" : "normal",
    reasons: [...new Set(reasons)],
  };
}
