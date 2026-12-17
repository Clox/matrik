import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { accountById, accountFromGoogle, createHousehold, membershipsFor } from "../server/households.js";
import { database, transaction } from "../server/db.js";
import { createAutomaticPerson } from "../server/membership-person.js";

test("språkpreferensen tillhör kontot och isoleras mellan konton i PostgreSQL", { skip: !process.env.MATRIK_TEST_DATABASE_URL }, async () => {
  await database().query("SELECT activate_membership_people()");
  const suffix = crypto.randomUUID();
  const first = await accountFromGoogle(`language-first-${suffix}`, "Första");
  const second = await accountFromGoogle(`language-second-${suffix}`, "Andra");
  let householdId;
  try {
    const household = await createHousehold(first.id, `Språktest ${suffix}`);
    householdId = household.id;
    await transaction(async client => {
      await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'member')", [crypto.randomUUID(), second.id, householdId]);
      await createAutomaticPerson(client, second.id, householdId);
    });
    assert.equal((await membershipsFor(first.id))[0].householdId, householdId);
    assert.equal((await membershipsFor(second.id))[0].householdId, householdId);
    await database().query("UPDATE accounts SET language='es' WHERE id=$1", [first.id]);
    assert.equal((await accountById(first.id)).language, "es");
    assert.equal((await accountById(second.id)).language, null);
    await database().query("UPDATE accounts SET language='sv' WHERE id=$1", [second.id]);
    assert.equal((await accountById(first.id)).language, "es");
    assert.equal((await accountById(second.id)).language, "sv");
    await assert.rejects(database().query("UPDATE accounts SET language='de' WHERE id=$1", [first.id]), /language|check/i);
    await database().query("UPDATE accounts SET recipe_preferences=$2::jsonb WHERE id=$1", [
      first.id, JSON.stringify({ recipeLanguage: "sv", quickEnabled: true, quickLanguages: ["sv", "es"], mobileView: "list" }),
    ]);
    assert.equal((await accountById(first.id)).recipePreferences.mobileView, "list");
    assert.deepEqual((await accountById(second.id)).recipePreferences, {});
    await database().query("UPDATE accounts SET recipe_preferences=recipe_preferences || $2::jsonb WHERE id=$1",
      [second.id, JSON.stringify({ desktopView: "list" })]);
    assert.equal((await accountById(second.id)).recipePreferences.desktopView, "list");
    assert.equal((await accountById(first.id)).recipePreferences.desktopView, undefined);

  } finally {
    if (householdId) {
      await database().query("DELETE FROM household_plans WHERE household_id=$1", [householdId]);
      await database().query("DELETE FROM memberships WHERE household_id=$1", [householdId]);
      await database().query("DELETE FROM person_account_links WHERE household_id=$1", [householdId]);
      await database().query("DELETE FROM people WHERE household_id=$1", [householdId]);
      await database().query("DELETE FROM households WHERE id=$1", [householdId]);
    }
    await database().query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [[first.id, second.id]]);
  }
});
