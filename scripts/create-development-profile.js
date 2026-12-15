import path from "node:path";
import { createDevelopmentProfile } from "./development-profile.js";

const index = process.argv.indexOf("--name");
const name = index >= 0 ? process.argv[index + 1] : null;
if (!name || process.argv.length !== 4) {
  console.error("Använd: npm run dev:profile:create -- --name KORT-SLUG");
  process.exit(2);
}

try {
  const profile = await createDevelopmentProfile(name);
  console.log(`Isolerad DEV-profil skapad: ${path.basename(profile.home)}`);
  console.log(`Unika portar: databas ${profile.ports.dbPort}, API ${profile.ports.apiPort}, webb ${profile.ports.webPort}, e-post ${profile.ports.smtpPort}, Mailpit ${profile.ports.mailPort}`);
  console.log(`Starta från uppgiftens worktree med: MATRIK_DEV_HOME="${profile.home}" npm run dev:start`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
