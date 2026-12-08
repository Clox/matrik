// One-time codemod for literal UI text. Run from the repository root.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parse } = require("@babel/parser");
const traverse = require("@babel/traverse").default;
const files = process.argv.slice(2);
if (!files.length) throw new Error("Ange JSX-filer som ska märkas upp.");
const attributes = new Set(["title", "placeholder", "aria-label", "aria-description", "alt"]);
const letters = /[A-Za-zÅÄÖåäö]/;

for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  const ast = parse(source, { sourceType: "module", plugins: ["jsx"] });
  const edits = [];
  traverse(ast, {
    JSXText({ node }) {
      const clean = node.value.replace(/\s+/g, " ").trim();
      if (!letters.test(clean)) return;
      const before = !node.value.includes("\n") && /^\s/.test(node.value) ? " " : "";
      const after = !node.value.includes("\n") && /\s$/.test(node.value) ? " " : "";
      edits.push({ start: node.start, end: node.end, value: `${before}{t(${JSON.stringify(clean)})}${after}` });
    },
    JSXAttribute({ node }) {
      if (!attributes.has(node.name.name) || node.value?.type !== "StringLiteral" || !letters.test(node.value.value)) return;
      edits.push({ start: node.value.start, end: node.value.end, value: `{t(${JSON.stringify(node.value.value)})}` });
    },
  });
  if (!edits.length) continue;
  let output = source;
  for (const edit of edits.sort((a, b) => b.start - a.start))
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  const importLine = 'import { t } from "./language.jsx";\n';
  if (!output.includes(importLine)) output = importLine + output;
  fs.writeFileSync(file, output);
  console.log(`${path.basename(file)}: ${edits.length}`);
}
