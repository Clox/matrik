// Check literal t("…") calls; dynamic translations require visual review.
import fs from "node:fs";
import path from "node:path";
const dictionary = JSON.parse(fs.readFileSync("data/i18n/ui-es.json", "utf8"));
const missing = new Map();
for (const file of fs.readdirSync("src").filter((name) => name.endsWith(".jsx"))) {
  const source = fs.readFileSync(path.join("src", file), "utf8");
  for (const match of source.matchAll(/\bt\("((?:[^"\\]|\\.)*)"\)/g)) {
    const key = JSON.parse(`"${match[1]}"`);
    if (!dictionary[key]) missing.set(key, [...(missing.get(key) || []), file]);
  }
}
console.log(`Missing Spanish UI translations for literal keys: ${missing.size}`);
for (const [key, files] of missing) console.log(`${JSON.stringify(key)}: ${files.join(", ")}`);
if (missing.size) process.exitCode = 1;
