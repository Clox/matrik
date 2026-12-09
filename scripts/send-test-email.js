import "dotenv/config";
import { sendTransactional } from "../server/mail.js";
import { renderMail } from "../server/mail-template.js";

const [to, language] = process.argv.slice(2);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to || "") || !["sv", "es"].includes(language))
  throw new Error("Användning: node scripts/send-test-email.js adress@domän.se sv|es");
await sendTransactional({ to, ...renderMail("test", { language }) });
console.log(`Brevo accepterade testmeddelandet (${language}). Kontrollera mottagning och autentiseringshuvuden i inkorgen.`);
