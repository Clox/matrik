import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.resolve(process.env.MATRIK_DEV_HOME || path.join(os.homedir(), ".matrik-development"));
const configFile = path.join(home, "config.json");
const processFile = path.join(home, "processes.json");
const composeFile = path.join(root, "deploy/development.compose.yml");
const action = process.argv[2] || "status";
const defaultHome = path.resolve(path.join(os.homedir(), ".matrik-development"));
const canonicalBranch = "codex/matrik-development";

function currentBranch() {
  const result = spawnSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}
function requireIsolatedWorkspace() {
  if (home === defaultHome && currentBranch() !== canonicalBranch)
    throw new Error(`Persistent standard DEV data belongs to ${canonicalBranch}. Create a profile with npm run dev:profile:create for this worktree.`);
}

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} misslyckades (${result.status}).`);
}
function newSecret() { return crypto.randomBytes(32).toString("hex"); }
function config() {
  const data = JSON.parse(fs.readFileSync(configFile, "utf8"));
  if (data.version !== 1 || data.environment !== "matrik-development" ||
      ![data.dbPort, data.apiPort, data.webPort, data.smtpPort, data.mailPort].every(v => Number.isInteger(v) && v > 0 && v < 65536) ||
      [data.dbPort, data.apiPort, data.webPort, data.smtpPort, data.mailPort].some(v => [55433, 4173, 5173].includes(v)) ||
      new Set([data.dbPort, data.apiPort, data.webPort, data.smtpPort, data.mailPort]).size !== 5 ||
      !/^[a-f0-9]{64}$/.test(data.dbPassword) || !/^[a-f0-9]{64}$/.test(data.appPassword))
    throw new Error("Ogiltig privat utvecklingskonfiguration.");
  return data;
}
function ensureConfig() {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(configFile)) {
    const data = { version: 1, environment: "matrik-development", dbPort: 55434,
      apiPort: 4184, webPort: 5184, smtpPort: 1026, mailPort: 8026,
      dbPassword: newSecret(), appPassword: newSecret(), inviteSecret: newSecret() };
    fs.writeFileSync(configFile, JSON.stringify(data, null, 2), { flag: "wx", mode: 0o600 });
  }
  return config();
}
function dbUrl(role, password, database, port) {
  return `postgres://${role}:${encodeURIComponent(password)}@127.0.0.1:${port}/${database}`;
}
function environment(data) {
  // Explicit values override .env; no production key, token or URL is inherited.
  const env = { ...process.env };
  const nodeBin = path.dirname(process.execPath);
  env.PATH = [nodeBin, env.PATH].filter(Boolean).join(path.delimiter);
  const publicHost = String(env.MATRIK_DEV_PUBLIC_HOST || "").toLowerCase().replace(/\.$/, "");
  const publicPort = Number(env.MATRIK_DEV_PUBLIC_PORT || 8444);
  const allowedHost = String(env.MATRIK_DEV_ALLOWED_HOST || publicHost).toLowerCase().replace(/\.$/, "");
  for (const key of Object.keys(env))
    if (/^(MATRIK_|GOOGLE_|PORT$)/.test(key)) delete env[key];
  const httpsOrigin = publicHost && Number.isInteger(publicPort) && publicPort > 0 && publicPort < 65536
    ? `https://${publicHost}:${publicPort}` : "";
  // Optional credentials are read only from the private DEV directory.
  let googleLogin = null;
  const googleFile = path.join(home, "google-login.json");
  if (fs.existsSync(googleFile)) {
    const stat = fs.lstatSync(googleFile);
    if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 ||
        (process.getuid && stat.uid !== process.getuid()))
      throw new Error("DEV:s Google-konfiguration måste vara en privat fil som ägs av användaren.");
    googleLogin = JSON.parse(fs.readFileSync(googleFile, "utf8"));
    const url = new URL(googleLogin.origin);
    if (url.protocol !== "https:" || url.href !== url.origin + "/" ||
        typeof googleLogin.clientId !== "string" || !googleLogin.clientId.trim() ||
        typeof googleLogin.clientSecret !== "string" || !googleLogin.clientSecret.trim() ||
        !Array.isArray(googleLogin.allowedEmails) || !googleLogin.allowedEmails.length ||
        !googleLogin.allowedEmails.every(email => typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
      throw new Error("Ogiltig privat Google-konfiguration för DEV.");
  }
  Object.assign(env, {
    // Never let dotenv load a worktree's or production's credentials in DEV.
    DOTENV_CONFIG_PATH: os.devNull,
    MATRIK_ENVIRONMENT: "development", MATRIK_DEV_DB_PASSWORD: data.dbPassword,
    MATRIK_DEV_HOME: home,
    MATRIK_DEV_DB_PORT: String(data.dbPort), MATRIK_DEV_SMTP_PORT: String(data.smtpPort),
    MATRIK_DEV_MAIL_PORT: String(data.mailPort), MATRIK_DEV_API_PORT: String(data.apiPort),
    MATRIK_DEV_WEB_PORT: String(data.webPort), PORT: String(data.apiPort),
    MATRIK_DEV_PUBLIC_HOST: googleLogin ? new URL(googleLogin.origin).hostname : publicHost,
    MATRIK_DEV_PUBLIC_PORT: googleLogin ? String(new URL(googleLogin.origin).port || 443) : String(publicPort),
    MATRIK_DEV_ALLOWED_HOST: googleLogin ? new URL(googleLogin.origin).hostname : allowedHost,
    MATRIK_DATABASE_URL: dbUrl("matrik_dev_app", data.appPassword, "matrik_dev", data.dbPort),
    MATRIK_MIGRATION_DATABASE_URL: dbUrl("matrik_dev_owner", data.dbPassword, "matrik_dev", data.dbPort),
    MATRIK_DB_APP_ROLE: "matrik_dev_app", MATRIK_INVITE_SECRET: data.inviteSecret,
    MATRIK_PUBLISHED_DIR: path.join(home, "published"),
    MATRIK_IMAGE_CACHE_DIR: path.join(home, "image-cache"),
    MATRIK_IMAGE_DISPLAY_FILE: path.join(home, "image-display.json"),
    MATRIK_PRICES_FILE: path.join(home, "prices.json"),
    MATRIK_PRICE_MEASURES_FILE: path.join(home, "price-measures.json"),
    MATRIK_PRICES_BASE_FILE: path.join(home, "published", "prices.json"),
    MATRIK_PRICE_MEASURES_BASE_FILE: path.join(home, "published", "price-measures.json"),
    MATRIK_SESSION_FILE: path.join(home, "sessions.json"),
    MATRIK_FAMILY_ACCESS_FILE: path.join(home, "family-access.txt"),
    MATRIK_EDITORIAL_TOKEN_FILE: path.join(home, "unused-editorial-token.json"),
    MATRIK_MAIL_PROVIDER: "mailpit", MATRIK_MAIL_FROM_ADDRESS: "matrik@localhost.invalid",
    MATRIK_SMTP_HOST: "127.0.0.1", MATRIK_SMTP_PORT: String(data.smtpPort),
    MATRIK_EMAIL_REGISTRATION_ENABLED: "true",
    MATRIK_FAMILY_ACCESS_MODE: "open",
    MATRIK_PUBLIC_ORIGIN: "", MATRIK_HTTPS_ORIGIN: googleLogin ? new URL(googleLogin.origin).origin : httpsOrigin,
    MATRIK_DEV_GOOGLE_CLIENT_ID: googleLogin?.clientId || "",
    MATRIK_DEV_GOOGLE_CLIENT_SECRET: googleLogin?.clientSecret || "",
    MATRIK_DEV_GOOGLE_ALLOWED_EMAILS: JSON.stringify(googleLogin?.allowedEmails || []),
    GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_SPREADSHEET_ID: "", GOOGLE_DRIVE_FOLDER_ID: "",
  });
  return env;
}
function compose(args, env) {
  const project = home === path.join(os.homedir(), ".matrik-development")
    ? "matrik-development" : `matrik-development-${crypto.createHash("sha256").update(home).digest("hex").slice(0, 10)}`;
  run("docker", ["compose", "-p", project, "-f", composeFile, ...args], env);
}
function schemaFingerprint() {
  const dir = path.join(root, "migrations");
  const hash = crypto.createHash("sha256");
  for (const name of fs.readdirSync(dir).filter(name => /^\d+_.*\.sql$/.test(name)).sort()) {
    hash.update(name); hash.update(fs.readFileSync(path.join(dir, name)));
  }
  return hash.digest("hex");
}
function assertCompatibleProcess() {
  const current = processes();
  if (current && (alive(current.api) || alive(current.web)) &&
      (current.root !== root || current.schemaFingerprint !== schemaFingerprint()))
    throw new Error(`En annan kodversion använder utvecklingsdatabasen: ${current.root} @ ${current.revision}. Stoppa den innan setup eller migrering.`);
}
async function waitDatabase(data) {
  const url = dbUrl("matrik_dev_owner", data.dbPassword, "matrik_dev", data.dbPort);
  for (let attempt = 0; attempt < 30; attempt++) {
    const client = new Client({ connectionString: url, connectionTimeoutMillis: 1000 });
    try { await client.connect(); await client.end(); return; }
    catch { await client.end().catch(() => {}); await new Promise(resolve => setTimeout(resolve, 1000)); }
  }
  throw new Error("Utvecklingsdatabasen blev inte tillgänglig.");
}
async function provision(data) {
  const admin = new Client({ connectionString: dbUrl("matrik_dev_owner", data.dbPassword, "matrik_dev", data.dbPort) });
  await admin.connect();
  try {
    const found = await admin.query("SELECT 1 FROM pg_roles WHERE rolname='matrik_dev_app'");
    if (!found.rowCount) await admin.query("CREATE ROLE matrik_dev_app LOGIN");
    // The password is generated by newSecret() and restricted to hexadecimal bytes.
    await admin.query(`ALTER ROLE matrik_dev_app PASSWORD '${data.appPassword}'`);
    await admin.query("REVOKE ALL ON DATABASE matrik_dev FROM PUBLIC");
    await admin.query("GRANT CONNECT ON DATABASE matrik_dev TO matrik_dev_app");
  } finally { await admin.end(); }
}
async function assertSafeDatabase(data) {
  const client = new Client({ connectionString: dbUrl("matrik_dev_owner", data.dbPassword, "matrik_dev", data.dbPort) });
  await client.connect();
  try {
    const result = await client.query("SELECT current_database() AS database, current_user AS role");
    const row = result.rows[0];
    if (row.database !== "matrik_dev" || row.role !== "matrik_dev_owner")
      throw new Error("Databasen matchar inte den isolerade utvecklingsmiljön.");
  } finally { await client.end(); }
}
async function setup() {
  requireIsolatedWorkspace();
  assertCompatibleProcess();
  const data = ensureConfig(); const env = environment(data);
  compose(["up", "-d"], env);
  await waitDatabase(data);
  await assertSafeDatabase(data);
  await provision(data);
  run("node", ["scripts/migrate-db.js"], env);
  run("node", ["scripts/seed-development.js"], env);
  console.log(`Utvecklingsmiljö klar. Data: ${home}`);
  return { data, env };
}
function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
function processes() { try { return JSON.parse(fs.readFileSync(processFile, "utf8")); } catch { return null; } }
async function freePort(port) {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  await new Promise(resolve => server.close(resolve));
}
async function start() {
  requireIsolatedWorkspace();
  const serviceFile = path.join(os.homedir(), ".config/systemd/user/matrik-dev.service");
  if (process.platform === "linux" && home === defaultHome && fs.existsSync(serviceFile)) {
    const configured = spawnSync("systemctl", ["--user", "show", "matrik-dev.service", "-p", "WorkingDirectory", "--value"], { encoding: "utf8" });
    if (configured.error || configured.status !== 0 || path.resolve(configured.stdout.trim()) !== root)
      throw new Error("Standard-DEV-tjänsten är inte installerad från den här kanoniska arbetskopian. Kör npm run dev:service:install efter granskning.");
    const result = spawnSync("systemctl", ["--user", "start", "matrik-dev.service"], { cwd: root, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error("Kunde inte starta matrik-dev.service.");
    console.log("DEV startad via matrik-dev.service.");
    return;
  }
  const { data, env } = await setup();
  const current = processes();
  if (current && (alive(current.api) || alive(current.web))) throw new Error("En utvecklingsserver kör redan. Använd dev:status.");
  await freePort(data.apiPort); await freePort(data.webPort);
  const log = fs.openSync(path.join(home, "server.log"), "a", 0o600);
  const api = spawn(process.execPath, ["--watch", "server/index.js"], { cwd: root, env, detached: true, stdio: ["ignore", log, log] });
  const web = spawn(path.join(root, "node_modules/.bin/vite"), ["--host", "127.0.0.1"], { cwd: root, env, detached: true, stdio: ["ignore", log, log], shell: process.platform === "win32" });
  fs.closeSync(log); api.unref(); web.unref();
  fs.writeFileSync(processFile, JSON.stringify({ api: api.pid, web: web.pid, root, schemaFingerprint: schemaFingerprint(), revision: spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim(), publicHost: env.MATRIK_DEV_PUBLIC_HOST, publicPort: env.MATRIK_DEV_PUBLIC_PORT }), { mode: 0o600 });
  for (let attempt = 0; attempt < 30; attempt++) {
    try { if ((await fetch(`http://127.0.0.1:${data.apiPort}/api/status`, { signal: AbortSignal.timeout(1000) })).ok) break; }
    catch {}
    if (attempt === 29) throw new Error(`API startade inte. Läs ${path.join(home, "server.log")}.`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  console.log(`Matrik: http://127.0.0.1:${data.webPort}/  API: http://127.0.0.1:${data.apiPort}/  Mailpit: http://127.0.0.1:${data.mailPort}/`);
}
function delay(milliseconds) { return new Promise(resolve => setTimeout(resolve, milliseconds)); }
async function waitForUrl(url, children) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (children.some(child => child.exitCode !== null || child.signalCode !== null))
      throw new Error("En utvecklingsprocess avslutades under start.");
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`Tjänsten svarade inte under start: ${url}`);
}
async function runDevelopment() {
  const { data, env } = await setup();
  const current = processes();
  if (current && (alive(current.api) || alive(current.web)))
    throw new Error("En utvecklingsserver kör redan. Använd dev:status.");
  await freePort(data.apiPort); await freePort(data.webPort);
  const children = [];
  let stopping = false;
  let shutdownPromise = null;
  const composeStarted = true;
  const shutdown = () => {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
      for (const child of children)
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await Promise.race([
        Promise.all(children.map(child => new Promise(resolve => {
          if (child.exitCode !== null || child.signalCode !== null) return resolve();
          child.once("exit", resolve);
        }))),
        delay(15000),
      ]);
      const registered = processes();
      if (registered?.supervisor === process.pid) fs.rmSync(processFile, { force: true });
      if (composeStarted) {
        try { compose(["stop"], env); }
        catch (error) { console.error(`Utvecklingscontainrarna stoppades inte: ${error.message}`); }
      }
    })();
    return shutdownPromise;
  };
  const onSignal = () => { stopping = true; void shutdown(); };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);
  try {
    const api = spawn(process.execPath, ["--watch", "server/index.js"], { cwd: root, env, stdio: "inherit" });
    const web = spawn(path.join(root, "node_modules/.bin/vite"), ["--host", "127.0.0.1"], { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" });
    children.push(api, web);
    const revision = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
    fs.writeFileSync(processFile, JSON.stringify({ api: api.pid, web: web.pid, supervisor: process.pid, root, schemaFingerprint: schemaFingerprint(), revision, publicHost: env.MATRIK_DEV_PUBLIC_HOST, publicPort: env.MATRIK_DEV_PUBLIC_PORT }), { mode: 0o600 });
    await Promise.all([
      waitForUrl(`http://127.0.0.1:${data.apiPort}/api/status`, children),
      waitForUrl(`http://127.0.0.1:${data.webPort}/`, children),
    ]);
    console.log(`DEV redo: http://127.0.0.1:${data.webPort}/  API: http://127.0.0.1:${data.apiPort}/`);
    if (env.MATRIK_DEV_PUBLIC_HOST)
      console.log(`Privat HTTPS: https://${env.MATRIK_DEV_PUBLIC_HOST}:${env.MATRIK_DEV_PUBLIC_PORT}/`);
    const unexpectedExit = await Promise.race(children.map(child => new Promise(resolve =>
      child.once("exit", (code, signal) => resolve({ code, signal })))));
    if (!stopping) {
      console.error(`En utvecklingsprocess avslutades oväntat (${unexpectedExit.signal || unexpectedExit.code}).`);
      process.exitCode = 1;
    }
  } finally {
    process.removeListener("SIGTERM", onSignal);
    process.removeListener("SIGINT", onSignal);
    await shutdown();
  }
}
async function stop() {
  requireIsolatedWorkspace();
  const current = processes();
  if (current && (alive(current.api) || alive(current.web)) && current.root !== root)
    throw new Error(`Utvecklingsservern kör från ${current.root}; stoppa den från rätt arbetskopia för att skydda dess miljö.`);
  if (current?.supervisor && alive(current.supervisor)) {
    if (home === defaultHome) {
      const directory = spawnSync("systemctl", ["--user", "show", "matrik-dev.service", "-p", "MainPID", "--value"], { encoding: "utf8" });
      if (directory.status !== 0 || Number(directory.stdout.trim()) !== current.supervisor)
        throw new Error("Standardtjänstens process stämmer inte med utvecklingsprofilen.");
      const stopped = spawnSync("systemctl", ["--user", "stop", "matrik-dev.service"], { cwd: root, stdio: "inherit" });
      if (stopped.error) throw stopped.error;
      if (stopped.status !== 0) throw new Error("Kunde inte stoppa matrik-dev.service; använd systemctl --user stop matrik-dev.service.");
    } else {
      process.kill(current.supervisor, "SIGTERM");
    }
    for (let attempt = 0; attempt < 60 && processes()?.supervisor === current.supervisor; attempt++) await delay(250);
    if (processes()?.supervisor === current.supervisor) throw new Error("DEV-tjänsten avslutades inte inom 15 sekunder.");
    console.log("DEV-tjänsten stoppad; data och Docker-volymer bevarade.");
    return;
  }
  if (current) for (const pid of [current.api, current.web]) if (pid && alive(pid)) process.kill(pid, "SIGTERM");
  fs.rmSync(processFile, { force: true });
  if (fs.existsSync(configFile)) compose(["stop"], environment(config()));
  console.log("Lokala processer stoppade; data och Docker-volymer bevarade.");
}
function status() {
  const data = fs.existsSync(configFile) ? config() : null;
  const current = processes();
  const revision = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).stdout.trim();
  console.log(`Kod: ${root} @ ${revision}`);
  console.log(`Privat datakatalog: ${home} (${data ? "konfigurerad" : "saknas"})`);
  if (!data) return;
  console.log(`Databas: 127.0.0.1:${data.dbPort}/matrik_dev; server: ${current && alive(current.api) ? "kör" : "stoppad"}; webb: ${current && alive(current.web) ? "kör" : "stoppad"}`);
  if (current && (alive(current.api) || alive(current.web))) console.log(`Aktiv kod: ${current.root} @ ${current.revision}`);
  console.log(`App: http://127.0.0.1:${data.webPort}/; e-post: http://127.0.0.1:${data.mailPort}/`);
  if (current?.publicHost && current.publicPort)
    console.log(`Privat HTTPS: https://${current.publicHost}:${current.publicPort}/`);
  try { const catalog = JSON.parse(fs.readFileSync(path.join(home, "published/catalog.json"), "utf8")); console.log(`Katalog: ${catalog.publishedAt || "okänd revision"}, ${catalog.catalog?.recipes?.length || 0} recept`); }
  catch { console.log("Katalog: saknas"); }
  compose(["ps"], environment(data));
}
async function fullTest() {
  const data = ensureConfig();
  compose(["up", "-d"], environment(data));
  await waitDatabase(data);
  await assertSafeDatabase(data);
  const id = crypto.randomBytes(6).toString("hex");
  const database = `matrik_test_${id}`;
  const testHome = await fsp.mkdtemp(path.join(os.tmpdir(), "matrik-test-"));
  const admin = new Client({ connectionString: dbUrl("matrik_dev_owner", data.dbPassword, "postgres", data.dbPort) });
  await admin.connect();
  try {
    const role = await admin.query("SELECT 1 FROM pg_roles WHERE rolname='matrik_test_app'");
    if (!role.rowCount) await admin.query("CREATE ROLE matrik_test_app LOGIN");
    await admin.query(`ALTER ROLE matrik_test_app PASSWORD '${data.appPassword}'`);
    await admin.query(`CREATE DATABASE ${database} OWNER matrik_dev_owner`);
    await admin.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE ${database} TO matrik_test_app`);
    const env = environment(data);
    env.MATRIK_DATABASE_URL = dbUrl("matrik_test_app", data.appPassword, database, data.dbPort);
    env.MATRIK_TEST_DATABASE_URL = env.MATRIK_DATABASE_URL;
    env.MATRIK_MIGRATION_DATABASE_URL = dbUrl("matrik_dev_owner", data.dbPassword, database, data.dbPort);
    env.MATRIK_DB_APP_ROLE = "matrik_test_app";
    delete env.MATRIK_PRICES_BASE_FILE;
    delete env.MATRIK_PRICE_MEASURES_BASE_FILE;
    for (const [key, name] of [["MATRIK_PUBLISHED_DIR", "published"], ["MATRIK_IMAGE_CACHE_DIR", "image-cache"]]) env[key] = path.join(testHome, name);
    for (const [key, name] of [["MATRIK_SESSION_FILE", "sessions.json"], ["MATRIK_IMAGE_DISPLAY_FILE", "image-display.json"], ["MATRIK_PRICES_FILE", "prices.json"], ["MATRIK_PRICE_MEASURES_FILE", "price-measures.json"], ["MATRIK_FAMILY_ACCESS_FILE", "family-access.txt"]]) env[key] = path.join(testHome, name);
    if (process.platform === "win32") {
      for (const key of ["MATRIK_DATABASE_URL", "MATRIK_TEST_DATABASE_URL", "MATRIK_MIGRATION_DATABASE_URL"])
        env[key] = env[key].replace("@127.0.0.1:", "@host.docker.internal:");
      for (const key of ["MATRIK_PUBLISHED_DIR", "MATRIK_IMAGE_CACHE_DIR", "MATRIK_SESSION_FILE", "MATRIK_IMAGE_DISPLAY_FILE", "MATRIK_PRICES_FILE", "MATRIK_PRICE_MEASURES_FILE", "MATRIK_FAMILY_ACCESS_FILE"])
        env[key] = path.join("/test-private", path.basename(env[key]));
      env.MATRIK_DEV_HOME = "/test-private";
      const envFile = path.join(testHome, "docker-test.env");
      await fsp.writeFile(envFile, Object.entries(env).filter(([key, value]) => /^(MATRIK_|GOOGLE_|PORT$)/.test(key) && !String(value).includes("\n"))
        .map(([key, value]) => `${key}=${value}`).join("\n"), { mode: 0o600 });
      run("docker", ["run", "--rm", "--add-host", "host.docker.internal:host-gateway", "--env-file", envFile,
        "-v", `${root}:/workspace`, "-v", `${testHome}:/test-private`, "-v", "matrik-test-node-modules:/workspace/node_modules",
        "-w", "/workspace", "node:22-bookworm", "sh", "-lc", "npm ci --no-audit && node scripts/migrate-db.js && node --test"], env);
    } else {
      run("node", ["scripts/migrate-db.js"], env);
      run("node", ["--test"], env);
    }
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`).catch(error => console.error(`Testdatabasen kunde inte tas bort: ${error.message}`));
    await admin.end();
    await fsp.rm(testHome, { recursive: true, force: true });
  }
}
async function resetPlans() {
  if (process.argv[3] !== "--plans") throw new Error("Använd: npm run dev:reset -- --plans");
  const { data, env } = await setup();
  await assertSafeDatabase(data);
  const client = new Client({ connectionString: env.MATRIK_DATABASE_URL });
  await client.connect();
  try {
    const identity = await client.query("SELECT current_database() AS database, current_user AS role");
    if (identity.rows[0].database !== "matrik_dev" || identity.rows[0].role !== "matrik_dev_app")
      throw new Error("Återställning kan bara köras mot matrik_dev med approllen.");
    const { emptyMealPlan } = await import("../shared/meal-plan.js");
    const result = await client.query(`UPDATE household_plans SET document=$1,revision=revision+1,updated_at=now()
      WHERE household_id IN (SELECT h.id FROM households h JOIN accounts a ON a.id=h.created_by
        WHERE a.test_account=true AND h.name IN ('Utvecklingshem','Medlemmens testhem'))`, [JSON.stringify(emptyMealPlan())]);
    console.log(`${result.rowCount} lokala testplaner återställda. Katalog, konton och bilder bevarade.`);
  } finally { await client.end(); }
  run("node", ["scripts/seed-development.js"], env);
}

try {
  if (action === "setup") await setup();
  else if (action === "start") await start();
  else if (action === "run") await runDevelopment();
  else if (action === "stop") await stop();
  else if (action === "status") status();
  else if (action === "test") await fullTest();
  else if (action === "reset") await resetPlans();
  else if (action === "demo") { requireIsolatedWorkspace(); const data = config(); await assertSafeDatabase(data); run("node", ["scripts/seed-demo-presentation.js"], environment(data)); }
  else throw new Error("Använd setup, start, run, stop, status, test eller reset.");
} catch (error) { console.error(error.message); process.exitCode = 1; }
