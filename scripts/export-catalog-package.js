import "dotenv/config";
import path from "node:path";
import { exportPackage } from "./catalog-package.js";

const args = process.argv.slice(2);
if (args.length < 1 || args.length > 3)
  throw new Error("Använd: npm run catalog:export -- MÅL [PUBLICERAD_KATALOG [REDAKTIONELL_BACKUP]]");
const [destination,published,editorialSource] = args;
const result = await exportPackage({ destination, published:published || process.env.MATRIK_PUBLISHED_DIR || ".local/published", editorialSource });
console.log(`Portabelt katalogpaket klart: ${path.resolve(destination)}; ${result.editorialImages} redaktionella original.`);
