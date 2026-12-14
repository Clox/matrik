import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { database, transaction } from "../server/db.js";
import { createAutomaticPerson } from "../server/membership-person.js";

const sourceArg = process.argv.indexOf("--source-dir");
if (sourceArg < 0 || !process.argv[sourceArg + 1])
  throw new Error("Ange --source-dir med en separat kopia av den gamla .local-katalogen.");
const source = path.resolve(process.argv[sourceArg + 1]);
const planBytes = await fs.readFile(path.join(source, "meal-plan.json"));
const plan = JSON.parse(planBytes);
const legacyTokens = JSON.parse(await fs.readFile(path.join(source, "token.json"), "utf8"));
const googleSub = legacyTokens.matrikAccountId;
if (!googleSub || !Number.isInteger(plan.revision) || !Array.isArray(plan.entries) || !Array.isArray(plan.people || []))
  throw new Error("Källkopian saknar verifierat konto eller giltig plan.");
const name = process.env.MATRIK_LEGACY_HOUSEHOLD_NAME || "Mitt hushåll";
const digest = crypto.createHash("sha256").update(planBytes).digest("hex");
const { people, ratings, ratingHistory, appliedOperations, ...document } = plan;

const result = await transaction(async (client) => {
  const marker = await client.query("SELECT household_id,source_digest FROM migration_imports WHERE source_key='legacy-first-household' FOR UPDATE");
  if (marker.rowCount) {
    if (marker.rows[0].source_digest !== digest)
      throw new Error("Den gamla datan har ändrats efter föregående import. Skapa en ny källkopia och planera om migreringen.");
    return { householdId: marker.rows[0].household_id, alreadyImported: true };
  }
  const accountId = crypto.randomUUID();
  const account = await client.query(
    `INSERT INTO accounts(id,google_sub,display_name,registered_at,system_admin)
     VALUES($1,$2,$3,now(),true)
     ON CONFLICT(google_sub) DO UPDATE SET system_admin=true
     RETURNING id`, [accountId,googleSub,process.env.MATRIK_LEGACY_OWNER_NAME || "Oscar"]);
  const ownerId = account.rows[0].id;
  const householdId = crypto.randomUUID();
  await client.query("INSERT INTO households(id,name,created_by) VALUES($1,$2,$3)", [householdId,name,ownerId]);
  await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'owner')",
    [crypto.randomUUID(),ownerId,householdId]);
  await client.query("INSERT INTO household_plans(household_id,revision,document) VALUES($1,$2,$3)",
    [householdId,plan.revision,JSON.stringify(document)]);
  for (const person of people || []) await client.query(
    "INSERT INTO people(id,household_id,name,created_at,archived_at) VALUES($1,$2,$3,$4,$5)",
    [person.id,householdId,person.name,person.createdAt,person.archivedAt]);
  for (const rating of ratings || []) await client.query(
    "INSERT INTO ratings(person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,$3,$4,$5)",
    [rating.personId,rating.recipeId,rating.stars,rating.comment,rating.updatedAt]);
  for (const rating of ratingHistory || []) await client.query(
    "INSERT INTO rating_history(id,person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,$3,$4,$5,$6)",
    [crypto.randomUUID(),rating.personId,rating.recipeId,rating.stars,rating.comment,rating.updatedAt]);
  for (const operation of appliedOperations || []) await client.query(
    "INSERT INTO applied_operations(household_id,operation_id,digest) VALUES($1,$2,$3)",
    [householdId,operation.id,operation.digest]);
  await createAutomaticPerson(client, ownerId, householdId);
  await client.query("INSERT INTO migration_imports(source_key,household_id,source_digest) VALUES('legacy-first-household',$1,$2)",
    [householdId,digest]);
  return { householdId, alreadyImported: false };
});

const { rows } = await database().query(
  `SELECT p.revision,(SELECT count(*) FROM people WHERE household_id=p.household_id) AS people,
   (SELECT count(*) FROM ratings WHERE person_id IN (SELECT id FROM people WHERE household_id=p.household_id)) AS ratings,
   (SELECT count(*) FROM rating_history WHERE person_id IN (SELECT id FROM people WHERE household_id=p.household_id)) AS rating_history,
   (SELECT count(*) FROM applied_operations WHERE household_id=p.household_id) AS operations,
   jsonb_array_length(p.document->'entries') AS meals,
   jsonb_array_length(p.document->'history') AS shopping_history
   FROM household_plans p WHERE p.household_id=$1`, [result.householdId]);
const actual = rows[0];
for (const [key, count] of Object.entries({ meals:plan.entries.length,
  shopping_history:(plan.history || []).length, people:(people || []).length + 1,
  ratings:(ratings || []).length, rating_history:(ratingHistory || []).length,
  operations:(appliedOperations || []).length }))
  if (Number(actual[key]) !== count) throw new Error(`Importkontrollen misslyckades: ${key}.`);
if (Number(actual.revision) !== plan.revision) throw new Error("Planrevisionen ändrades vid import.");
const importedDocument = await database().query("SELECT document FROM household_plans WHERE household_id=$1", [result.householdId]);
assert.deepStrictEqual(importedDocument.rows[0].document, document, "Planeringsaggregatet ändrades vid import.");
const importedPeople = await database().query(`SELECT id,name,created_at AS "createdAt",archived_at AS "archivedAt" FROM people WHERE household_id=$1 AND id NOT IN
  (SELECT person_id FROM person_account_links WHERE household_id=$1 AND origin='automatic')`, [result.householdId]);
const iso = (value) => value ? new Date(value).toISOString() : null;
assert.deepStrictEqual(
  importedPeople.rows.map((row) => [row.id,row.name,iso(row.createdAt),iso(row.archivedAt)]).sort(),
  (people || []).map((row) => [row.id,row.name,iso(row.createdAt),iso(row.archivedAt)]).sort(),
  "Personernas ID, namn eller tidsstämplar ändrades vid import.",
);
const importedRatings = await database().query(
  "SELECT r.person_id AS \"personId\",r.recipe_id AS \"recipeId\",r.stars,r.comment,r.updated_at AS \"updatedAt\" FROM ratings r JOIN people p ON p.id=r.person_id WHERE p.household_id=$1",
  [result.householdId],
);
const ratingValues = (items, ordered = false) => {
  const values = items.map((row) => [row.personId,row.recipeId,row.stars,row.comment,iso(row.updatedAt)]);
  return ordered ? values : values.sort();
};
assert.deepStrictEqual(ratingValues(importedRatings.rows),ratingValues(ratings || []),
  "Omdömen ändrades vid import.");
const importedRatingHistory = await database().query(
  "SELECT r.person_id AS \"personId\",r.recipe_id AS \"recipeId\",r.stars,r.comment,r.updated_at AS \"updatedAt\" FROM rating_history r JOIN people p ON p.id=r.person_id WHERE p.household_id=$1 ORDER BY r.position",
  [result.householdId],
);
assert.deepStrictEqual(ratingValues(importedRatingHistory.rows, true),ratingValues(ratingHistory || [], true),
  "Omdömeshistoriken ändrades vid import.");
const importedOperations = await database().query("SELECT operation_id,digest FROM applied_operations WHERE household_id=$1", [result.householdId]);
assert.deepStrictEqual(importedOperations.rows.map((row) => [row.operation_id,row.digest]).sort(),
  (appliedOperations || []).map((row) => [row.id,row.digest]).sort(), "Operations-ID eller innehåll ändrades vid import.");
console.log(JSON.stringify({ ...result, verified: true, counts: Object.fromEntries(
  Object.entries(actual).map(([key,value]) => [key,Number(value)])) }));
await database().end();
