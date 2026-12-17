import fs from "node:fs/promises";
import { checkCatalog } from "../shared/recipe-quality.js";

const [file, configFile] = process.argv.slice(2);
if (!file) {
  console.error("Använd: npm run quality:check -- KATALOGJSON [KONFIGJSON]");
  process.exitCode = 2;
} else {
  const input = JSON.parse(await fs.readFile(file, "utf8"));
  const config = configFile ? JSON.parse(await fs.readFile(configFile, "utf8")) : undefined;
  const report = checkCatalog(input.catalog || input, { config });
  console.log(JSON.stringify(report, null, 2));
  if (report.configErrors.length || [...report.ingredients, ...report.recipes].some(i => i.severity === "error"))
    process.exitCode = 1;
}
