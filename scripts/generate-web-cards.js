import path from "node:path";
import { publicCardStore } from "../server/public-cards.js";

const args = process.argv.slice(2);
const index = args.indexOf("--published-dir");
const publishedDir = index < 0 ? null : args[index + 1];
if (!publishedDir || !path.isAbsolute(publishedDir))
  throw new Error("Ange absolut sökväg till publicerad katalog med --published-dir.");
const result = await publicCardStore({ publishedDir }).rebuild();
console.log(`${result.cards} publika kort, ${result.generated} nya bilder.`);
