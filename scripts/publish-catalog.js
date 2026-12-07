import "dotenv/config";
import { publishCatalog } from "../server/published-catalog.js";

console.log(JSON.stringify(await publishCatalog()));
