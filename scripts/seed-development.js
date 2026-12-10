import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import argon2 from "argon2";
import { database } from "../server/db.js";
import { emptyMealPlan } from "../shared/meal-plan.js";

if (process.env.MATRIK_ENVIRONMENT !== "development" || !process.env.MATRIK_DEV_HOME)
  throw new Error("Utvecklingsmarkör och privat datakatalog krävs.");
const home = path.resolve(process.env.MATRIK_DEV_HOME);
const credentialsFile = path.join(home, "test-accounts.json");
const accounts = [
  { email: "admin@matrik.test", name: "Testadministratör", admin: true },
  { email: "member@matrik.test", name: "Testmedlem", admin: false },
];
let credentials;
try { credentials = JSON.parse(fs.readFileSync(credentialsFile, "utf8")); }
catch (error) {
  if (error.code !== "ENOENT") throw error;
  credentials = Object.fromEntries(accounts.map(account => [account.email, crypto.randomBytes(24).toString("base64url")]));
  fs.writeFileSync(credentialsFile, JSON.stringify(credentials, null, 2), { flag: "wx", mode: 0o600 });
}
const client = await database().connect();
try {
  const identity = await client.query("SELECT current_database() AS database, current_user AS role");
  if (identity.rows[0].database !== "matrik_dev" || identity.rows[0].role !== "matrik_dev_app")
    throw new Error("Testkonton får bara skapas i utvecklingsdatabasen.");
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(489172043)");
  const ids = {};
  for (const account of accounts) {
    const existing = await client.query("SELECT id,test_account FROM accounts WHERE email=$1", [account.email]);
    if (existing.rowCount && !existing.rows[0].test_account) throw new Error("Adressen finns på ett konto som inte är ett testkonto.");
    const id = existing.rows[0]?.id || crypto.randomUUID();
    if (!existing.rowCount) {
      const hash = await argon2.hash(credentials[account.email], { type: argon2.argon2id });
      await client.query("INSERT INTO accounts(id,email,email_verified_at,password_hash,test_account,system_admin,display_name,registered_at) VALUES($1,$2,now(),$3,true,$4,$5,now())",
        [id, account.email, hash, account.admin, account.name]);
    }
    ids[account.email] = id;
  }
  async function household(name, owner, member, memberRole) {
    let result = await client.query("SELECT id FROM households WHERE name=$1 AND created_by=$2 AND closed_at IS NULL", [name, owner]);
    const id = result.rows[0]?.id || crypto.randomUUID();
    if (!result.rowCount) {
      await client.query("INSERT INTO households(id,name,created_by) VALUES($1,$2,$3)", [id, name, owner]);
      await client.query("INSERT INTO household_plans(household_id,document) VALUES($1,$2)", [id, JSON.stringify(emptyMealPlan())]);
    }
    for (const [accountId, role] of [[owner, "owner"], [member, memberRole]]) {
      result = await client.query("SELECT 1 FROM memberships WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL", [accountId, id]);
      if (!result.rowCount) await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,$4)", [crypto.randomUUID(), accountId, id, role]);
    }
  }
  await household("Utvecklingshem", ids[accounts[0].email], ids[accounts[1].email], "member");
  await household("Medlemmens testhem", ids[accounts[1].email], ids[accounts[0].email], "limited");
  await client.query("COMMIT");
  const demo = await client.query("SELECT id FROM households WHERE name='Utvecklingshem' AND created_by=$1 AND closed_at IS NULL", [ids[accounts[0].email]]);
  const householdId = demo.rows[0].id;
  try {
    const { readPublishedCatalog } = await import("../server/published-catalog.js");
    const { postgresMealPlanStore } = await import("../server/households.js");
    const recipes = (await readPublishedCatalog()).catalog.recipes;
    let plan = await postgresMealPlanStore.read(ids[accounts[0].email], householdId);
    if (!plan.entries.length && recipes.length) {
      const update = async action => {
        plan = await postgresMealPlanStore.update(ids[accounts[0].email], householdId, plan.revision, action, async () => recipes);
      };
      const date = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
      const later = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
      await update({ type: "add", recipeId: recipes[0].id, date });
      await update({ type: "add", recipeId: recipes[1].id, date: later });
      await update({ type: "experience", id: plan.entries[0].id, text: "Syntetisk provanteckning för utveckling." });
      await update({ type: "generate", mealIds: plan.entries.map(entry => entry.id) });
      if (plan.draft?.items?.length) {
        await update({ type: "check", id: plan.draft.id, key: plan.draft.items[0].key, field: "home", value: true });
        await update({ type: "finalizeInventory", id: plan.draft.id });
      }
    }
    const person = await client.query("SELECT id FROM people WHERE household_id=$1 AND name='Testadministratör' AND archived_at IS NULL", [householdId]);
    const personId = person.rows[0]?.id || crypto.randomUUID();
    if (!person.rowCount) {
      await client.query("INSERT INTO people(id,household_id,name,created_at) VALUES($1,$2,'Testadministratör',now())", [personId, householdId]);
    }
    const link = await client.query("SELECT 1 FROM person_account_links WHERE person_id=$1 AND revoked_at IS NULL", [personId]);
    if (!link.rowCount) await client.query("INSERT INTO person_account_links(id,person_id,account_id,household_id) VALUES($1,$2,$3,$4)", [crypto.randomUUID(), personId, ids[accounts[0].email], householdId]);
    if (recipes.length) {
      const rating = await client.query("SELECT 1 FROM ratings WHERE person_id=$1 AND recipe_id=$2", [personId, recipes[0].id]);
      if (!rating.rowCount) {
        await client.query("INSERT INTO ratings(person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,4,'Syntetiskt testomdöme',now())", [personId, recipes[0].id]);
        await client.query("INSERT INTO rating_history(id,person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,$3,4,'Syntetiskt testomdöme',now())", [crypto.randomUUID(), personId, recipes[0].id]);
      }
    }
  } catch (error) {
    if (error.status !== 503) throw error;
  }
  const accessFile = path.join(home, "family-access.txt");
  fs.writeFileSync(accessFile, Object.values(ids).map(id => `sub:${id}`).join("\n") + "\n", { mode: 0o600 });
  console.log(`Två beständiga testkonton och två hushåll klara. Inloggningsuppgifter: ${credentialsFile}`);
} catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
finally { client.release(); await database().end(); }
