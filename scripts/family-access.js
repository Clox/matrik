import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { accessFile, approvedEntries, normalizeEmail } from "../server/family-access.js";

const [action, input] = process.argv.slice(2);
if (!["add", "remove", "list", "seed-existing"].includes(action) || (["add", "remove"].includes(action) && !input)) {
  console.error("Användning: node scripts/family-access.js add|remove epost@adress.se, list eller seed-existing 2");
  process.exit(2);
}
if (process.env.MATRIK_FAMILY_ACCESS_MODE === "open")
  throw new Error("Familjebegränsningen är avstängd.");
const entries = approvedEntries();
if (action === "add") entries.add(normalizeEmail(input));
if (action === "remove") entries.delete(normalizeEmail(input));
if (action === "seed-existing") {
  if (input !== "2") throw new Error("Ange förväntat antal befintliga konton: seed-existing 2");
  const { database } = await import("../server/db.js");
  try {
    const { rows } = await database().query("SELECT google_sub FROM accounts WHERE registered_at IS NOT NULL");
    if (rows.length !== 2) throw new Error(`Förväntade två konton, fann ${rows.length}. Ingen fil ändrades.`);
    for (const row of rows) entries.add(`sub:${row.google_sub}`);
  } finally { await database().end(); }
}
if (action === "list") {
  for (const entry of [...entries].sort()) console.log(entry.startsWith("sub:") ? "Befintligt Google-konto (sub)" : entry);
} else {
  const file = accessFile();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, [...entries].sort().join("\n") + (entries.size ? "\n" : ""), { mode: 0o600 });
  fs.renameSync(temporary, file);
  fs.chmodSync(file, 0o600);
  console.log(action === "add" ? "Google-kontot är godkänt." : action === "remove" ? "Godkännandet är borttaget." : "Befintliga konton är godkända.");
}
