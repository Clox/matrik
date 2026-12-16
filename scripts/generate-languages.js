import fs from "node:fs/promises";
const languages = JSON.parse(await fs.readFile("shared/languages.json", "utf8"));
await fs.writeFile("public/languages.js", "// Generated from shared/languages.json.\nwindow.MatrikLanguages = " + JSON.stringify(languages) + ";\n");
