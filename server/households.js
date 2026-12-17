import crypto from "node:crypto";
import { database, transaction } from "./db.js";
import { createAutomaticPerson, bumpPeopleRevision } from "./membership-person.js";
import { applyMealPlanAction, emptyMealPlan, mealActionNeedsRecipes } from "../shared/meal-plan.js";

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const iso = (value) => value instanceof Date ? value.toISOString() : value;

export async function accountFromGoogle(googleSub, suggestedName = "", email = "", emailVerified = false) {
  const { rows } = await database().query(
    `INSERT INTO accounts(id, google_sub, display_name, email, email_verified_at, google_email)
     VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() ELSE NULL END,$4)
     ON CONFLICT(google_sub) DO UPDATE SET google_sub=EXCLUDED.google_sub,
       google_email=COALESCE(EXCLUDED.google_email,accounts.google_email)
     RETURNING id, google_sub AS "googleSub", display_name AS "displayName",
      registered_at AS "registeredAt", system_admin AS "systemAdmin", language`,
    [crypto.randomUUID(), googleSub, String(suggestedName).slice(0, 80), emailVerified ? email : null, emailVerified],
  );
  return rows[0];
}

export async function refreshGoogleEmail(googleSub, email, emailVerified) {
  if (!emailVerified || !email) return;
  try {
    await database().query(
      `UPDATE accounts SET google_email=$2,
         email=COALESCE(email,$2),
         email_verified_at=CASE WHEN email IS NULL OR lower(email)=$2
           THEN COALESCE(email_verified_at,now()) ELSE email_verified_at END
       WHERE google_sub=$1 AND disabled_at IS NULL`,
      [googleSub, String(email).trim().toLowerCase()],
    );
  } catch (error) {
    if (error.code === "23505") throw bad("E-postadressen tillhör redan ett annat konto.", 409);
    throw error;
  }
}

export async function accountByGoogle(googleSub) {
  const { rows } = await database().query(
    `SELECT id, google_sub AS "googleSub", display_name AS "displayName",
      registered_at AS "registeredAt", system_admin AS "systemAdmin", language, recipe_preferences AS "recipePreferences",
      email, google_email AS "googleEmail", email_verified_at AS "emailVerifiedAt", password_hash AS "passwordHash",
      test_account AS "testAccount", disabled_at AS "disabledAt"
     FROM accounts WHERE google_sub=$1`, [googleSub]);
  return rows[0] || null;
}

export async function accountById(id) {
  const { rows } = await database().query(
    `SELECT id, google_sub AS "googleSub", display_name AS "displayName",
      registered_at AS "registeredAt", system_admin AS "systemAdmin", language, recipe_preferences AS "recipePreferences",
      email, google_email AS "googleEmail", email_verified_at AS "emailVerifiedAt", password_hash AS "passwordHash",
      test_account AS "testAccount", disabled_at AS "disabledAt"
     FROM accounts WHERE id=$1`, [id]);
  return rows[0] || null;
}

export async function registerAccount(accountId, displayName) {
  const name = String(displayName || "").trim();
  if (!name || name.length > 80) throw bad("Ange ett visningsnamn med högst 80 tecken.", 422);
  const { rows } = await database().query(
    `UPDATE accounts SET display_name=$2, registered_at=COALESCE(registered_at,now())
     WHERE id=$1 RETURNING id, display_name AS "displayName"`, [accountId, name]);
  return rows[0];
}

export async function updateAccountName(accountId, displayName) {
  const name = String(displayName || "").trim();
  if (!name || name.length > 80) throw bad("Ange ett visningsnamn med högst 80 tecken.", 422);
  const { rows } = await database().query(
    `UPDATE accounts SET display_name=$2 WHERE id=$1 AND registered_at IS NOT NULL
     RETURNING id, display_name AS "displayName"`, [accountId, name]);
  if (!rows[0]) throw bad("Kontot saknas.", 404);
  return rows[0];
}

export async function membershipsFor(accountId) {
  const { rows } = await database().query(
    `SELECT m.id, m.household_id AS "householdId", h.name, m.role, m.visible,
      m.joined_at AS "joinedAt"
     FROM memberships m JOIN households h ON h.id=m.household_id
     WHERE m.account_id=$1 AND m.left_at IS NULL AND h.closed_at IS NULL
     ORDER BY m.joined_at, h.name`, [accountId]);
  return rows;
}

export async function requireMembership(client, accountId, householdId, roles = null) {
  const { rows } = await client.query(
    `SELECT m.id, m.role, m.visible FROM memberships m
     JOIN households h ON h.id=m.household_id
     WHERE m.account_id=$1 AND m.household_id=$2 AND m.left_at IS NULL AND h.closed_at IS NULL
     FOR SHARE OF m`, [accountId, householdId]);
  const member = rows[0];
  if (!member) throw bad("Du har inte åtkomst till hushållet.", 403);
  if (roles && !roles.includes(member.role)) throw bad("Du saknar behörighet för åtgärden.", 403);
  return member;
}

export async function createHousehold(accountId, inputName) {
  const name = String(inputName || "").trim();
  if (!name || name.length > 80) throw bad("Ange ett hushållsnamn med högst 80 tecken.", 422);
  return transaction(async (client) => {
    const householdId = crypto.randomUUID();
    await client.query("INSERT INTO households(id,name,created_by) VALUES($1,$2,$3)", [householdId, name, accountId]);
    await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'owner')", [crypto.randomUUID(), accountId, householdId]);
    await createAutomaticPerson(client, accountId, householdId);
    const plan = emptyMealPlan();
    await client.query("INSERT INTO household_plans(household_id,revision,document) VALUES($1,0,$2)", [householdId, JSON.stringify(stripPeople(plan))]);
    return { id: householdId, name, role: "owner", visible: true };
  });
}

export async function renameHousehold(accountId, householdId, inputName) {
  const name = String(inputName || "").trim();
  if (!name || name.length > 80) throw bad("Ange ett hushållsnamn med högst 80 tecken.", 422);
  return transaction(async (client) => {
    await requireMembership(client, accountId, householdId, ["owner"]);
    const { rows } = await client.query(
      "UPDATE households SET name=$2 WHERE id=$1 AND closed_at IS NULL RETURNING id,name",
      [householdId, name]);
    if (!rows[0]) throw bad("Hushållet saknas.", 404);
    return rows[0];
  });
}

export async function setMembershipVisibility(accountId, householdId, visible) {
  if (typeof visible !== "boolean") throw bad("Ogiltigt synlighetsval.", 422);
  const { rowCount } = await database().query(
    "UPDATE memberships SET visible=$3 WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL",
    [accountId, householdId, visible]);
  if (!rowCount) throw bad("Hushållet saknas.", 404);
}

export async function householdPeople(accountId, householdId) {
  return transaction(async (client) => {
    const viewer = await requireMembership(client, accountId, householdId);
    const { rows } = await client.query(
      `SELECT p.id, p.name, p.created_at AS "createdAt", p.archived_at AS "archivedAt",
        l.account_id AS "linkedAccountId", a.display_name AS "accountName",
        m.id AS "membershipId", m.role, l.origin AS "linkOrigin",
        CASE WHEN $2 AND m.id IS NOT NULL THEN COALESCE(a.email,a.google_email) END AS email,
        CASE WHEN $2 AND m.id IS NOT NULL THEN a.google_sub IS NOT NULL END AS "googleLogin",
        CASE WHEN $2 AND m.id IS NOT NULL THEN a.password_hash IS NOT NULL END AS "emailLogin",
        CASE WHEN $2 THEN m.joined_at END AS "joinedAt"
       FROM people p
       LEFT JOIN person_account_links l ON l.person_id=p.id AND l.revoked_at IS NULL
       LEFT JOIN accounts a ON a.id=l.account_id
       LEFT JOIN memberships m ON m.account_id=l.account_id AND m.household_id=p.household_id AND m.left_at IS NULL
       WHERE p.household_id=$1 ORDER BY p.created_at,p.id`, [householdId, viewer.role === "owner"]);
    const { rows: unlinked } = await client.query(
      `SELECT m.id AS "membershipId", m.role, a.id AS "accountId", a.display_name AS name
       FROM memberships m JOIN accounts a ON a.id=m.account_id
       WHERE m.household_id=$1 AND m.left_at IS NULL AND NOT EXISTS
       (SELECT 1 FROM people p JOIN person_account_links l ON l.person_id=p.id AND l.revoked_at IS NULL
        WHERE p.household_id=$1 AND l.account_id=m.account_id)
       ORDER BY m.joined_at`, [householdId]);
    return { people: rows, unlinkedMembers: unlinked };
  });
}

export async function changeMemberRole(actorId, householdId, membershipId, role) {
  if (!["owner", "member"].includes(role)) throw bad("Ogiltig medlemsroll.", 422);
  return transaction(async (client) => {
    await requireMembership(client, actorId, householdId, ["owner"]);
    const { rows } = await client.query(
      "SELECT id,role FROM memberships WHERE id=$1 AND household_id=$2 AND left_at IS NULL FOR UPDATE",
      [membershipId, householdId]);
    if (!rows[0]) throw bad("Medlemskapet saknas.", 404);
    if (rows[0].role === "owner" && role !== "owner") await assertOtherOwner(client, householdId, membershipId);
    await client.query("UPDATE memberships SET role=$2 WHERE id=$1", [membershipId, role]);
  });
}

async function assertOtherOwner(client, householdId, exceptId) {
  const { rowCount } = await client.query(
    "SELECT 1 FROM memberships WHERE household_id=$1 AND id<>$2 AND role='owner' AND left_at IS NULL FOR UPDATE",
    [householdId, exceptId]);
  if (!rowCount) throw bad("Överlåt ägarrollen innan den sista ägaren lämnar.", 409);
}

export async function leaveHousehold(accountId, householdId) {
  return transaction(async (client) => {
    const member = await requireMembership(client, accountId, householdId);
    if (member.role === "owner") await assertOtherOwner(client, householdId, member.id);
    await client.query("UPDATE memberships SET left_at=now() WHERE id=$1", [member.id]);
  });
}

export async function removeMember(actorId, householdId, membershipId) {
  return transaction(async (client) => {
    await requireMembership(client, actorId, householdId, ["owner"]);
    const { rows } = await client.query(
      "SELECT id,account_id,role FROM memberships WHERE id=$1 AND household_id=$2 AND left_at IS NULL FOR UPDATE",
      [membershipId, householdId]);
    const target = rows[0];
    if (!target) throw bad("Medlemskapet saknas.", 404);
    if (target.account_id === actorId) throw bad("Använd Lämna hushållet för ditt eget medlemskap.", 409);
    if (target.role === "owner") await assertOtherOwner(client, householdId, membershipId);
    await client.query("UPDATE memberships SET left_at=now() WHERE id=$1", [membershipId]);
  });
}

export async function closeHousehold(accountId, householdId, confirmation) {
  return transaction(async (client) => {
    await requireMembership(client, accountId, householdId, ["owner"]);
    const household = await client.query("SELECT name FROM households WHERE id=$1 FOR UPDATE", [householdId]);
    if (!household.rows[0] || confirmation !== household.rows[0].name)
      throw bad("Skriv hushållets exakta namn för att avsluta det.", 422);
    const members = await client.query("SELECT id FROM memberships WHERE household_id=$1 AND left_at IS NULL FOR UPDATE", [householdId]);
    if (members.rowCount !== 1)
      throw bad("Överlåt eller avsluta övriga medlemskap innan hushållet avslutas.", 409);
    await client.query("UPDATE households SET closed_at=now() WHERE id=$1", [householdId]);
    await client.query("UPDATE memberships SET left_at=now() WHERE household_id=$1 AND left_at IS NULL", [householdId]);
  });
}

export async function linkPerson(accountId, householdId, personId) {
  return transaction(async (client) => {
    await requireMembership(client, accountId, householdId);
    // Serialize person changes with plan writes and other link operations.
    await client.query("SELECT 1 FROM household_plans WHERE household_id=$1 FOR UPDATE", [householdId]);
    const { rows } = await client.query("SELECT id FROM people WHERE id=$1 AND household_id=$2 AND archived_at IS NULL FOR UPDATE", [personId, householdId]);
    if (!rows[0]) throw bad("Personen saknas.", 404);
    const occupied = await client.query("SELECT 1 FROM person_account_links WHERE person_id=$1 AND revoked_at IS NULL", [personId]);
    if (occupied.rowCount) throw bad("Personen är redan kopplad till ett konto.", 409);
    const current = await client.query("SELECT id,person_id,origin FROM person_account_links WHERE account_id=$1 AND household_id=$2 AND revoked_at IS NULL FOR UPDATE", [accountId, householdId]);
    if (current.rows[0]?.origin !== "automatic") throw bad("Ångra först den befintliga personkopplingen.", 409);
    await client.query("UPDATE person_account_links SET revoked_at=now() WHERE id=$1", [current.rows[0].id]);
    // Keep the automatically created person's ratings and history, but hide it
    // from the active list after the user explicitly selects another person.
    await client.query("UPDATE people SET archived_at=now() WHERE id=$1", [current.rows[0].person_id]);
    await client.query("INSERT INTO person_account_links(id,person_id,account_id,household_id,origin) VALUES($1,$2,$3,$4,'selected')", [crypto.randomUUID(), personId, accountId, householdId]);
    await bumpPeopleRevision(client, householdId);
  });
}

export async function unlinkPerson(actorId, householdId, personId) {
  return transaction(async (client) => {
    const member = await requireMembership(client, actorId, householdId);
    await client.query("SELECT 1 FROM household_plans WHERE household_id=$1 FOR UPDATE", [householdId]);
    const { rows } = await client.query("SELECT l.id,l.account_id,l.origin FROM person_account_links l JOIN people p ON p.id=l.person_id WHERE p.id=$1 AND p.household_id=$2 AND l.revoked_at IS NULL FOR UPDATE OF l", [personId, householdId]);
    if (!rows[0]) throw bad("Kontokopplingen saknas.", 404);
    if (rows[0].account_id !== actorId && member.role !== "owner") throw bad("Du saknar behörighet för åtgärden.", 403);
    if (rows[0].origin !== "selected") throw bad("Den automatiska kopplingen kan inte ångras.", 409);
    const active = await client.query("SELECT 1 FROM memberships WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL", [rows[0].account_id, householdId]);
    if (!active.rowCount) throw bad("Medlemskapet är inte aktivt.", 409);
    await client.query("UPDATE person_account_links SET revoked_at=now() WHERE id=$1", [rows[0].id]);
    await createAutomaticPerson(client, rows[0].account_id, householdId);
    await bumpPeopleRevision(client, householdId);
  });
}

function stripPeople(plan) {
  const { people, ratings, ratingHistory, appliedOperations, ...document } = plan;
  return document;
}

async function hydrate(client, householdId, document, revision) {
  const peopleResult = await client.query("SELECT id,name,created_at AS \"createdAt\",archived_at AS \"archivedAt\" FROM people WHERE household_id=$1 ORDER BY created_at,id", [householdId]);
  const ratingResult = await client.query("SELECT r.person_id AS \"personId\",r.recipe_id AS \"recipeId\",r.stars,r.comment,r.updated_at AS \"updatedAt\" FROM ratings r JOIN people p ON p.id=r.person_id WHERE p.household_id=$1", [householdId]);
  const historyResult = await client.query("SELECT h.person_id AS \"personId\",h.recipe_id AS \"recipeId\",h.stars,h.comment,h.updated_at AS \"updatedAt\" FROM rating_history h JOIN people p ON p.id=h.person_id WHERE p.household_id=$1 ORDER BY h.position", [householdId]);
  return {
    ...document, revision: Number(revision),
    people: peopleResult.rows.map((p) => ({ id:p.id, name:p.name, createdAt:iso(p.createdAt), archivedAt:p.archivedAt ? iso(p.archivedAt) : null })),
    ratings: ratingResult.rows.map((r) => ({ ...r, updatedAt:iso(r.updatedAt) })),
    ratingHistory: historyResult.rows.map((r) => ({ ...r, updatedAt:iso(r.updatedAt) })),
  };
}

async function savePeopleAndRatings(client, householdId, before, after) {
  for (const person of after.people || []) {
    await client.query(
      `INSERT INTO people(id,household_id,name,created_at,archived_at) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,archived_at=EXCLUDED.archived_at
       WHERE people.household_id=EXCLUDED.household_id`,
      [person.id, householdId, person.name, person.createdAt, person.archivedAt]);
  }
  if (after.ratings !== before.ratings) {
    await client.query("DELETE FROM ratings WHERE person_id IN (SELECT id FROM people WHERE household_id=$1)", [householdId]);
    for (const rating of after.ratings || []) await client.query(
      "INSERT INTO ratings(person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,$3,$4,$5)",
      [rating.personId, rating.recipeId, rating.stars, rating.comment, rating.updatedAt]);
  }
  for (const rating of (after.ratingHistory || []).slice((before.ratingHistory || []).length))
    await client.query("INSERT INTO rating_history(id,person_id,recipe_id,stars,comment,updated_at) VALUES($1,$2,$3,$4,$5,$6)",
      [crypto.randomUUID(), rating.personId, rating.recipeId, rating.stars, rating.comment, rating.updatedAt]);
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const postgresMealPlanStore = {
  async read(accountId, householdId) {
    return transaction(async (client) => {
      await requireMembership(client, accountId, householdId);
      const { rows } = await client.query("SELECT document,revision FROM household_plans WHERE household_id=$1", [householdId]);
      if (!rows[0]) throw bad("Hushållets plan saknas.", 404);
      return hydrate(client, householdId, rows[0].document, rows[0].revision);
    });
  },
  async update(accountId, householdId, revision, action, loadRecipes, operationId = null, generatedIds = []) {
    if (operationId && (!uuid.test(operationId) || !Array.isArray(generatedIds) || generatedIds.length > 16 || generatedIds.some((id) => !uuid.test(id)) || new Set(generatedIds).size !== generatedIds.length))
      throw bad("Ogiltigt operations-ID.");
    return transaction(async (client) => {
      await requireMembership(client, accountId, householdId, ["owner", "member"]);
      const { rows } = await client.query("SELECT document,revision FROM household_plans WHERE household_id=$1 FOR UPDATE", [householdId]);
      if (!rows[0]) throw bad("Hushållets plan saknas.", 404);
      const current = await hydrate(client, householdId, rows[0].document, rows[0].revision);
      const digest = operationId ? crypto.createHash("sha256").update(JSON.stringify(action)).digest("hex") : null;
      if (operationId) {
        const previous = await client.query("SELECT digest FROM applied_operations WHERE household_id=$1 AND operation_id=$2", [householdId,operationId]);
        if (previous.rows[0]) {
          if (previous.rows[0].digest !== digest) throw bad("Operations-ID har redan använts för en annan åtgärd.", 409);
          return current;
        }
      }
      if (revision !== current.revision) throw Object.assign(bad("Planen ändrades på en annan enhet.", 409), { plan: current });
      if (action?.type === "person" && action.operation === "archive") {
        const linked = await client.query(`SELECT 1 FROM person_account_links l
          JOIN memberships m ON m.account_id=l.account_id AND m.household_id=l.household_id AND m.left_at IS NULL
          WHERE l.person_id=$1 AND l.household_id=$2 AND l.revoked_at IS NULL`, [action.id, householdId]);
        if (linked.rowCount) throw bad("En aktiv medlem kan inte tas bort från personlistan.", 409);
      }
      if (action?.type === "rating") {
        const linked = await client.query(
          `SELECT l.account_id FROM person_account_links l JOIN people p ON p.id=l.person_id
           WHERE l.person_id=$1 AND p.household_id=$2 AND l.revoked_at IS NULL`,
          [action.personId,householdId]);
        if (linked.rows[0] && linked.rows[0].account_id !== accountId)
          throw bad("Endast kontoinnehavaren får ändra den kopplade personens omdöme.", 403);
      }
      const recipes = mealActionNeedsRecipes(action?.type) ? await loadRecipes(action?.type, current) : [];
      let nextId = 0;
      const next = applyMealPlanAction(current, action, recipes, () => generatedIds[nextId++] || crypto.randomUUID(), new Date().toISOString());
      await savePeopleAndRatings(client, householdId, current, next);
      await client.query("UPDATE household_plans SET document=$2,revision=revision+1,updated_at=now() WHERE household_id=$1",
        [householdId, JSON.stringify(stripPeople(next))]);
      if (operationId) await client.query("INSERT INTO applied_operations(household_id,operation_id,digest) VALUES($1,$2,$3)", [householdId,operationId,digest]);
      return { ...next, revision: current.revision + 1 };
    });
  },
};
